import { readFile } from "node:fs/promises";

export async function loadDotEnv(path = ".env"): Promise<void> {
  let raw: string;

  try {
    raw = await readFile(path, "utf8");
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") {
      return;
    }

    throw error;
  }

  for (const line of raw.split(/\r?\n/)) {
    const entry = parseDotEnvLine(line);

    if (entry === undefined || process.env[entry.key] !== undefined) {
      continue;
    }

    process.env[entry.key] = entry.value;
  }
}

function parseDotEnvLine(
  line: string
): { readonly key: string; readonly value: string } | undefined {
  const trimmed = line.trim();

  if (trimmed === "" || trimmed.startsWith("#")) {
    return undefined;
  }

  const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(trimmed);

  if (match === null) {
    return undefined;
  }

  const [, key, rawValue] = match;

  if (key === undefined || rawValue === undefined) {
    return undefined;
  }

  return {
    key,
    value: unwrapValue(rawValue)
  };
}

function unwrapValue(value: string): string {
  const trimmed = value.trim();
  const quote = trimmed[0];

  if ((quote === '"' || quote === "'") && trimmed.endsWith(quote)) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}
