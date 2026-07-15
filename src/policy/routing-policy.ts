import type { RouteAnywayConfig } from "../config/routeanyway-config.js";

export type RouteTarget = "frontier" | "offload";
export type TaskRisk = "low" | "medium" | "high";
export type TaskScope = "narrow" | "medium" | "broad";
export type ExpectedOutputKind = "documentation" | "patch" | "summary" | "tests" | "unknown";

export interface TaskClassification extends Readonly<Record<string, unknown>> {
  readonly taskType: string;
  readonly inferred: boolean;
  readonly risk: TaskRisk;
  readonly scope: TaskScope;
  readonly expectedOutputKind: ExpectedOutputKind;
}

export interface RouteTaskInput {
  readonly task: string;
  readonly taskType?: string;
  readonly files?: readonly string[];
  readonly expectedOutput?: string;
  readonly estimatedCostUsd?: number;
}

export interface RouteDecision extends Readonly<Record<string, unknown>> {
  readonly target: RouteTarget;
  readonly provider?: string;
  readonly model?: string;
  readonly confidence: "low" | "medium" | "high";
  readonly classification: TaskClassification;
  readonly reasons: readonly string[];
  readonly escalationRequired: boolean;
}

const FRONTIER_TASK_TYPES = new Set(["architecture", "security", "public-api", "dependency"]);

const TASK_TYPE_KEYWORDS = [
  ["architecture", ["architecture", "design", "system boundary", "orchestration"]],
  ["security", ["auth", "authorization", "authentication", "crypto", "permission", "security"]],
  ["public-api", ["api contract", "breaking change", "compatibility", "public api"]],
  ["dependency", ["dependency", "package upgrade", "version bump"]],
  ["test-generation", ["test", "spec", "coverage"]],
  ["documentation", ["doc", "documentation", "readme"]],
  ["summarization", ["summarize", "summary", "explain", "triage"]],
  ["boilerplate", ["boilerplate", "scaffold", "template"]],
  ["mechanical-refactor", ["rename", "format", "mechanical refactor"]]
] as const;

const HIGH_RISK_KEYWORDS = new Set([
  "architecture",
  "auth",
  "authorization",
  "authentication",
  "breaking change",
  "crypto",
  "dependency",
  "migration",
  "permission",
  "public api",
  "secret",
  "security"
]);

const BROAD_SCOPE_KEYWORDS = [
  "large refactor",
  "entire repo",
  "all files",
  "whole project"
] as const;

export function estimateRoute(input: RouteTaskInput, config: RouteAnywayConfig): RouteDecision {
  const normalizedTask = input.task.toLowerCase();
  const classification = classifyTask(input);

  if (normalizedTask.trim() === "") {
    return frontierDecision(
      classification,
      ["Empty task descriptions require frontier review."],
      "low"
    );
  }

  if (exceedsBudget(input, config)) {
    return frontierDecision(
      classification,
      [
        `Estimated cost ${input.estimatedCostUsd?.toFixed(2)} exceeds configured maximum ${config.routing.maxEstimatedCostUsd?.toFixed(2)}.`
      ],
      "high"
    );
  }

  if (config.routing.frontierOnlyTaskTypes.includes(classification.taskType)) {
    return frontierDecision(
      classification,
      [`Task type "${classification.taskType}" is configured as frontier-only.`],
      "high"
    );
  }

  if (classification.risk === "high") {
    return frontierDecision(
      classification,
      [`Task risk is high for inferred type "${classification.taskType}".`],
      "medium"
    );
  }

  if (classification.scope === "broad") {
    return frontierDecision(
      classification,
      ["Broad-scope work requires frontier review."],
      "medium"
    );
  }

  if (config.routing.offloadTaskTypes.includes(classification.taskType)) {
    return offloadDecision(
      config,
      classification,
      [`Task type "${classification.taskType}" is configured for offload.`],
      classification.inferred ? "medium" : "high"
    );
  }

  return frontierDecision(
    classification,
    ["Task type is missing or not explicitly configured for offload."],
    "medium"
  );
}

export function classifyTask(input: RouteTaskInput): TaskClassification {
  const normalizedTask = input.task.toLowerCase();
  const explicitTaskType = normalizeOptional(input.taskType);
  const inferredTaskType = explicitTaskType ?? inferTaskType(normalizedTask);
  const expectedOutputKind = inferExpectedOutputKind(input.expectedOutput ?? input.task);
  const scope = inferScope(input, normalizedTask);
  const risk = inferRisk(inferredTaskType, normalizedTask, scope);

  return {
    taskType: inferredTaskType,
    inferred: explicitTaskType === undefined,
    risk,
    scope,
    expectedOutputKind
  };
}

export function getRoutingPolicySummary(
  config: RouteAnywayConfig
): Readonly<Record<string, unknown>> {
  return {
    defaultOffloadProvider: config.defaultOffloadProvider,
    frontierOnlyTaskTypes: config.routing.frontierOnlyTaskTypes,
    offloadTaskTypes: config.routing.offloadTaskTypes,
    maxEstimatedCostUsd: config.routing.maxEstimatedCostUsd ?? null,
    classificationRules: {
      taskTypes: TASK_TYPE_KEYWORDS.map(([taskType]) => taskType),
      risks: ["low", "medium", "high"],
      scopes: ["narrow", "medium", "broad"],
      expectedOutputKinds: ["documentation", "patch", "summary", "tests", "unknown"]
    },
    safetyRules: [
      "Architecture, security, public API, dependency, and large refactor work stays on the frontier path.",
      "Ambiguous tasks stay on the frontier path.",
      "Broad-scope tasks stay on the frontier path.",
      "Tasks over the configured estimated cost limit stay on the frontier path.",
      "Executor failures, malformed patches, and low-confidence results escalate to the frontier reviewer.",
      "Codex remains responsible for final review before applying changes."
    ]
  };
}

function frontierDecision(
  classification: TaskClassification,
  reasons: readonly string[],
  confidence: RouteDecision["confidence"]
): RouteDecision {
  return {
    target: "frontier",
    confidence,
    classification,
    reasons,
    escalationRequired: true
  };
}

function offloadDecision(
  config: RouteAnywayConfig,
  classification: TaskClassification,
  reasons: readonly string[],
  confidence: RouteDecision["confidence"]
): RouteDecision {
  const provider = config.providers[config.defaultOffloadProvider];

  if (provider === undefined) {
    return frontierDecision(classification, ["Default offload provider is not configured."], "low");
  }

  return {
    target: "offload",
    provider: config.defaultOffloadProvider,
    model: provider.model,
    confidence,
    classification,
    reasons,
    escalationRequired: false
  };
}

function normalizeOptional(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  return normalized === undefined || normalized === "" ? undefined : normalized;
}

function inferTaskType(normalizedTask: string): string {
  for (const [taskType, keywords] of TASK_TYPE_KEYWORDS) {
    if (keywords.some((keyword) => normalizedTask.includes(keyword))) {
      return taskType;
    }
  }

  return "unknown";
}

function inferExpectedOutputKind(value: string): ExpectedOutputKind {
  const normalized = value.toLowerCase();

  if (normalized.includes("test") || normalized.includes("spec")) {
    return "tests";
  }

  if (
    normalized.includes("patch") ||
    normalized.includes("diff") ||
    normalized.includes("change")
  ) {
    return "patch";
  }

  if (normalized.includes("doc") || normalized.includes("readme")) {
    return "documentation";
  }

  if (normalized.includes("summary") || normalized.includes("summarize")) {
    return "summary";
  }

  return "unknown";
}

function inferScope(input: RouteTaskInput, normalizedTask: string): TaskScope {
  if (BROAD_SCOPE_KEYWORDS.some((keyword) => normalizedTask.includes(keyword))) {
    return "broad";
  }

  const fileCount = input.files?.length ?? 0;

  if (fileCount >= 8) {
    return "broad";
  }

  if (fileCount >= 3) {
    return "medium";
  }

  return "narrow";
}

function inferRisk(taskType: string, normalizedTask: string, scope: TaskScope): TaskRisk {
  if (FRONTIER_TASK_TYPES.has(taskType) || containsHighRiskKeyword(normalizedTask)) {
    return "high";
  }

  if (scope === "broad" || taskType === "unknown") {
    return "medium";
  }

  return "low";
}

function containsHighRiskKeyword(normalizedTask: string): boolean {
  return Array.from(HIGH_RISK_KEYWORDS).some((keyword) => normalizedTask.includes(keyword));
}

function exceedsBudget(input: RouteTaskInput, config: RouteAnywayConfig): boolean {
  return (
    input.estimatedCostUsd !== undefined &&
    config.routing.maxEstimatedCostUsd !== undefined &&
    input.estimatedCostUsd > config.routing.maxEstimatedCostUsd
  );
}
