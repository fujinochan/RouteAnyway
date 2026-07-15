import type { ProviderConfig } from "../config/routeanyway-config.js";
import type {
  ModelProvider,
  ProviderFailure,
  ProviderRequest,
  ProviderResult,
  ProviderUsage
} from "./provider.js";

export interface OpenAiCompatibleProviderOptions {
  readonly name: string;
  readonly config: ProviderConfig;
  readonly fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_MAX_RETRIES = 1;

export class OpenAiCompatibleProvider implements ModelProvider {
  readonly name: string;
  readonly config: ProviderConfig;

  private readonly fetchImpl: typeof fetch;

  constructor(options: OpenAiCompatibleProviderOptions) {
    this.name = options.name;
    this.config = options.config;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async execute(request: ProviderRequest): Promise<ProviderResult> {
    const apiKey = process.env[this.config.apiKeyEnv];

    if (apiKey === undefined || apiKey.trim() === "") {
      return this.failure(
        "auth",
        `Missing API key environment variable ${this.config.apiKeyEnv}.`,
        false
      );
    }

    const maxRetries = Math.max(0, this.config.maxRetries ?? DEFAULT_MAX_RETRIES);
    let lastFailure: ProviderFailure | undefined;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const result = await this.executeOnce(request, apiKey);

      if (result.ok || !result.retryable) {
        return result;
      }

      lastFailure = result;
    }

    return lastFailure ?? this.failure("provider_error", "Provider request failed.", true);
  }

  private async executeOnce(request: ProviderRequest, apiKey: string): Promise<ProviderResult> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      this.config.timeoutMs ?? DEFAULT_TIMEOUT_MS
    );

    try {
      const response = await this.fetchImpl(`${trimTrailingSlash(this.config.baseUrl)}/responses`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: this.config.model,
          input: buildInput(request)
        }),
        signal: controller.signal
      });

      const body: unknown = await response.json().catch(() => undefined);

      if (!response.ok) {
        return this.failure(
          statusToErrorType(response.status),
          extractErrorMessage(body) ?? `Provider returned HTTP ${response.status}.`,
          response.status === 429 || response.status >= 500
        );
      }

      const text = extractText(body);

      if (text === undefined) {
        return this.failure(
          "invalid_response",
          "Provider response did not include text output.",
          false
        );
      }

      return {
        ok: true,
        provider: this.name,
        model: this.config.model,
        text,
        ...parseUsage(body)
      };
    } catch (error) {
      if (isAbortError(error)) {
        return this.failure("timeout", "Provider request timed out.", true);
      }

      return this.failure(
        "provider_error",
        error instanceof Error ? error.message : "Provider request failed.",
        true
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private failure(
    errorType: ProviderFailure["errorType"],
    message: string,
    retryable: boolean
  ): ProviderFailure {
    return {
      ok: false,
      provider: this.name,
      model: this.config.model,
      errorType,
      message,
      retryable
    };
  }
}

function buildInput(
  request: ProviderRequest
): readonly { readonly role: "system" | "user"; readonly content: string }[] {
  return [
    {
      role: "system",
      content:
        "You are an executor model for RouteAnyway. Complete only the requested low-risk coding-agent sub-task. Be concise, deterministic, and avoid applying changes directly."
    },
    {
      role: "user",
      content: [
        `Task: ${request.task}`,
        request.taskType === undefined ? undefined : `Task type: ${request.taskType}`,
        request.expectedOutput === undefined
          ? undefined
          : `Expected output: ${request.expectedOutput}`
      ]
        .filter((line) => line !== undefined)
        .join("\n")
    }
  ];
}

function extractText(body: unknown): string | undefined {
  const record = asRecord(body);
  const outputText = record?.output_text;

  if (typeof outputText === "string" && outputText.trim() !== "") {
    return outputText;
  }

  const output = record?.output;

  if (!Array.isArray(output)) {
    return undefined;
  }

  const parts: string[] = [];

  for (const item of output) {
    const content = asRecord(item)?.content;

    if (!Array.isArray(content)) {
      continue;
    }

    for (const contentItem of content) {
      const contentRecord = asRecord(contentItem);
      const text = contentRecord?.text;

      if (typeof text === "string") {
        parts.push(text);
      }
    }
  }

  return parts.length === 0 ? undefined : parts.join("\n");
}

function parseUsage(body: unknown): { readonly usage?: ProviderUsage } {
  const usage = asRecord(asRecord(body)?.usage);

  if (usage === undefined) {
    return {};
  }

  return {
    usage: {
      ...readNumber(usage, "input_tokens", "inputTokens"),
      ...readNumber(usage, "output_tokens", "outputTokens"),
      ...readNumber(usage, "total_tokens", "totalTokens")
    }
  };
}

function readNumber(
  record: Record<string, unknown>,
  sourceKey: string,
  targetKey: keyof ProviderUsage
): ProviderUsage {
  const value = record[sourceKey];
  return typeof value === "number" ? { [targetKey]: value } : {};
}

function extractErrorMessage(body: unknown): string | undefined {
  const error = asRecord(asRecord(body)?.error);
  const message = error?.message;
  return typeof message === "string" ? message : undefined;
}

function statusToErrorType(status: number): ProviderFailure["errorType"] {
  if (status === 401 || status === 403) {
    return "auth";
  }

  if (status === 429) {
    return "rate_limit";
  }

  return "provider_error";
}

function trimTrailingSlash(value: string): string {
  return value.endsWith("/") ? value.slice(0, -1) : value;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}
