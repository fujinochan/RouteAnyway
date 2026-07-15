import type { RouteTaskInput, TaskClassification } from "../policy/routing-policy.js";

export type NormalizedOutputKind = "documentation" | "patch" | "summary" | "tests" | "text";
export type ValidationRisk = "low" | "medium" | "high";
export type ValidationConfidence = "low" | "medium" | "high";

export interface PatchProposal extends Readonly<Record<string, unknown>> {
  readonly format: "unified-diff";
  readonly changedFiles: readonly string[];
  readonly text: string;
}

export interface NormalizedExecutorOutput extends Readonly<Record<string, unknown>> {
  readonly kind: NormalizedOutputKind;
  readonly text: string;
  readonly patch?: PatchProposal;
}

export interface OutputValidation extends Readonly<Record<string, unknown>> {
  readonly accepted: boolean;
  readonly confidence: ValidationConfidence;
  readonly risk: ValidationRisk;
  readonly rejectionReasons: readonly string[];
  readonly warnings: readonly string[];
}

export interface SafeExecutorResult extends Readonly<Record<string, unknown>> {
  readonly output: NormalizedExecutorOutput;
  readonly validation: OutputValidation;
}

const MAX_OUTPUT_CHARS = 80_000;
const MAX_PATCH_FILES = 5;
const SENSITIVE_PATH_PATTERNS = [
  /^\.env(?:\.|$)/,
  /(^|\/)\.env(?:\.|$)/,
  /(^|\/)secrets?\//,
  /(^|\/)\.ssh\//,
  /(^|\/)id_rsa$/,
  /(^|\/)id_ed25519$/
] as const;

export function normalizeAndValidateExecutorOutput(
  text: string,
  input: RouteTaskInput,
  classification: TaskClassification
): SafeExecutorResult {
  const output = normalizeExecutorOutput(text, classification);
  const validation = validateExecutorOutput(output, input, classification);

  return {
    output,
    validation
  };
}

export function normalizeExecutorOutput(
  text: string,
  classification: TaskClassification
): NormalizedExecutorOutput {
  const trimmed = text.trim();
  const patch = extractPatchProposal(trimmed);

  if (patch !== undefined) {
    return {
      kind: "patch",
      text: trimmed,
      patch
    };
  }

  return {
    kind: normalizeKind(classification.expectedOutputKind),
    text: trimmed
  };
}

export function validateExecutorOutput(
  output: NormalizedExecutorOutput,
  input: RouteTaskInput,
  classification: TaskClassification
): OutputValidation {
  const rejectionReasons: string[] = [];
  const warnings: string[] = [];

  if (output.text.trim() === "") {
    rejectionReasons.push("Executor output is empty.");
  }

  if (output.text.length > MAX_OUTPUT_CHARS) {
    rejectionReasons.push(`Executor output exceeds ${MAX_OUTPUT_CHARS} characters.`);
  }

  if (classification.risk !== "low") {
    warnings.push(`Executor output came from a ${classification.risk}-risk classification.`);
  }

  if (output.patch !== undefined) {
    validatePatch(output.patch, input, rejectionReasons, warnings);
  }

  if (looksLikeMalformedPatch(output.text, output.patch)) {
    rejectionReasons.push("Executor output appears to contain a malformed patch.");
  }

  if (containsSecretLikeContent(output.text)) {
    warnings.push("Executor output contains strings that look like secrets or credentials.");
  }

  const accepted = rejectionReasons.length === 0;

  return {
    accepted,
    confidence: accepted && warnings.length === 0 ? "high" : accepted ? "medium" : "low",
    risk: accepted ? (warnings.length === 0 ? "low" : "medium") : "high",
    rejectionReasons,
    warnings
  };
}

function normalizeKind(kind: TaskClassification["expectedOutputKind"]): NormalizedOutputKind {
  return kind === "unknown" ? "text" : kind;
}

function extractPatchProposal(text: string): PatchProposal | undefined {
  if (!text.includes("--- ") || !text.includes("+++ ")) {
    return undefined;
  }

  const changedFiles = parseUnifiedDiffFiles(text);

  if (changedFiles.length === 0) {
    return undefined;
  }

  return {
    format: "unified-diff",
    changedFiles,
    text
  };
}

function parseUnifiedDiffFiles(text: string): readonly string[] {
  const files = new Set<string>();
  const lines = text.split(/\r?\n/);

  for (let index = 0; index < lines.length - 1; index += 1) {
    const oldLine = lines[index];
    const newLine = lines[index + 1];

    if (oldLine === undefined || newLine === undefined) {
      continue;
    }

    if (!oldLine.startsWith("--- ") || !newLine.startsWith("+++ ")) {
      continue;
    }

    const file = normalizeDiffPath(newLine.slice(4).trim());

    if (file !== undefined) {
      files.add(file);
    }
  }

  return [...files].sort();
}

function normalizeDiffPath(path: string): string | undefined {
  if (path === "/dev/null") {
    return undefined;
  }

  const withoutTimestamp = path.split(/\s+/)[0] ?? "";
  const withoutPrefix = withoutTimestamp.replace(/^b\//, "").replace(/^a\//, "");

  return withoutPrefix === "" ? undefined : withoutPrefix.replaceAll("\\", "/");
}

function validatePatch(
  patch: PatchProposal,
  input: RouteTaskInput,
  rejectionReasons: string[],
  warnings: string[]
): void {
  if (patch.changedFiles.length > MAX_PATCH_FILES) {
    rejectionReasons.push(
      `Patch changes ${patch.changedFiles.length} files; maximum is ${MAX_PATCH_FILES}.`
    );
  }

  for (const file of patch.changedFiles) {
    if (isUnsafePath(file)) {
      rejectionReasons.push(`Patch targets unsafe path "${file}".`);
    }

    if (isSensitivePath(file)) {
      rejectionReasons.push(`Patch targets sensitive path "${file}".`);
    }
  }

  const allowedFiles = input.files?.map((file) => file.replaceAll("\\", "/"));

  if (allowedFiles !== undefined && allowedFiles.length > 0) {
    const unexpectedFiles = patch.changedFiles.filter((file) => !allowedFiles.includes(file));

    if (unexpectedFiles.length > 0) {
      rejectionReasons.push(
        `Patch targets files outside the requested scope: ${unexpectedFiles.join(", ")}.`
      );
    }
  }

  if (!patch.text.includes("@@")) {
    warnings.push("Patch does not include hunk markers.");
  }
}

function isUnsafePath(path: string): boolean {
  return (
    path.startsWith("/") ||
    /^[A-Za-z]:\//.test(path) ||
    path.split("/").some((segment) => segment === "..")
  );
}

function isSensitivePath(path: string): boolean {
  return SENSITIVE_PATH_PATTERNS.some((pattern) => pattern.test(path));
}

function looksLikeMalformedPatch(text: string, patch: PatchProposal | undefined): boolean {
  if (patch !== undefined) {
    return false;
  }

  return text.includes("diff --git") || text.includes("@@ ") || text.includes("+++ ");
}

function containsSecretLikeContent(text: string): boolean {
  return /(api[_-]?key|secret|token)\s*[:=]\s*['"]?[A-Za-z0-9_-]{16,}/i.test(text);
}
