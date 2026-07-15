import { readFile } from "node:fs/promises";

export const DEFAULT_CONFIG_PATH = "routeanyway.config.json";

export type ProviderKind = "openai-compatible";

export interface ProviderConfig {
  readonly kind: ProviderKind;
  readonly baseUrl: string;
  readonly apiKeyEnv: string;
  readonly model: string;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
}

export interface RoutingConfig {
  readonly frontierOnlyTaskTypes: readonly string[];
  readonly offloadTaskTypes: readonly string[];
  readonly maxEstimatedCostUsd?: number;
}

export interface RouteAnywayConfig {
  readonly defaultOffloadProvider: string;
  readonly providers: Readonly<Record<string, ProviderConfig>>;
  readonly routing: RoutingConfig;
}

export async function loadConfig(path = DEFAULT_CONFIG_PATH): Promise<RouteAnywayConfig> {
  const raw = await readFile(path, "utf8");
  return parseConfig(JSON.parse(raw));
}

export function parseConfig(value: unknown): RouteAnywayConfig {
  const config = expectRecord(value, "config");
  const defaultOffloadProvider = expectString(
    config.defaultOffloadProvider,
    "config.defaultOffloadProvider"
  );
  const providers = parseProviders(config.providers);
  const routing = parseRouting(config.routing);

  if (!(defaultOffloadProvider in providers)) {
    throw new Error(
      `config.defaultOffloadProvider must reference a configured provider: ${defaultOffloadProvider}`
    );
  }

  return {
    defaultOffloadProvider,
    providers,
    routing
  };
}

function parseProviders(value: unknown): Readonly<Record<string, ProviderConfig>> {
  const providers = expectRecord(value, "config.providers");
  const entries = Object.entries(providers).map(([name, providerValue]) => {
    const provider = expectRecord(providerValue, `config.providers.${name}`);
    const kind = expectProviderKind(provider.kind, `config.providers.${name}.kind`);

    return [
      name,
      {
        kind,
        baseUrl: expectString(provider.baseUrl, `config.providers.${name}.baseUrl`),
        apiKeyEnv: expectString(provider.apiKeyEnv, `config.providers.${name}.apiKeyEnv`),
        model: expectString(provider.model, `config.providers.${name}.model`),
        ...parseOptionalProviderRuntime(provider, name)
      }
    ] as const;
  });

  if (entries.length === 0) {
    throw new Error("config.providers must define at least one provider");
  }

  return Object.fromEntries(entries);
}

function parseOptionalProviderRuntime(
  provider: Record<string, unknown>,
  name: string
): Pick<ProviderConfig, "timeoutMs" | "maxRetries"> {
  const timeoutMs =
    provider.timeoutMs === undefined
      ? undefined
      : expectNumber(provider.timeoutMs, `config.providers.${name}.timeoutMs`);
  const maxRetries =
    provider.maxRetries === undefined
      ? undefined
      : expectNumber(provider.maxRetries, `config.providers.${name}.maxRetries`);

  return {
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
    ...(maxRetries === undefined ? {} : { maxRetries })
  };
}

function parseRouting(value: unknown): RoutingConfig {
  const routing = expectRecord(value, "config.routing");
  const maxEstimatedCostUsd =
    routing.maxEstimatedCostUsd === undefined
      ? undefined
      : expectNumber(routing.maxEstimatedCostUsd, "config.routing.maxEstimatedCostUsd");

  return {
    frontierOnlyTaskTypes: expectStringArray(
      routing.frontierOnlyTaskTypes,
      "config.routing.frontierOnlyTaskTypes"
    ),
    offloadTaskTypes: expectStringArray(
      routing.offloadTaskTypes,
      "config.routing.offloadTaskTypes"
    ),
    ...(maxEstimatedCostUsd === undefined ? {} : { maxEstimatedCostUsd })
  };
}

function expectRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${label} must be an object`);
  }

  return value as Record<string, unknown>;
}

function expectString(value: unknown, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${label} must be a non-empty string`);
  }

  return value;
}

function expectNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${label} must be a finite number`);
  }

  return value;
}

function expectStringArray(value: unknown, label: string): readonly string[] {
  if (!isStringArray(value)) {
    throw new Error(`${label} must be an array of non-empty strings`);
  }

  return value;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string" && item !== "");
}

function expectProviderKind(value: unknown, label: string): ProviderKind {
  if (value !== "openai-compatible") {
    throw new Error(`${label} must be "openai-compatible"`);
  }

  return value;
}
