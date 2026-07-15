import type { ProviderConfig } from "../config/routeanyway-config.js";

export interface ProviderRequest {
  readonly task: string;
  readonly taskType?: string;
  readonly expectedOutput?: string;
}

export interface ProviderUsage extends Readonly<Record<string, unknown>> {
  readonly inputTokens?: number;
  readonly outputTokens?: number;
  readonly totalTokens?: number;
}

export interface ProviderSuccess extends Readonly<Record<string, unknown>> {
  readonly ok: true;
  readonly provider: string;
  readonly model: string;
  readonly text: string;
  readonly usage?: ProviderUsage;
}

export interface ProviderFailure extends Readonly<Record<string, unknown>> {
  readonly ok: false;
  readonly provider: string;
  readonly model: string;
  readonly errorType: "auth" | "rate_limit" | "timeout" | "provider_error" | "invalid_response";
  readonly message: string;
  readonly retryable: boolean;
}

export type ProviderResult = ProviderSuccess | ProviderFailure;

export interface ModelProvider {
  readonly name: string;
  readonly config: ProviderConfig;
  execute(request: ProviderRequest): Promise<ProviderResult>;
}
