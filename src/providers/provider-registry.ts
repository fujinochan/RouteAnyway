import type { RouteAnywayConfig } from "../config/routeanyway-config.js";
import { OpenAiCompatibleProvider } from "./openai-compatible-provider.js";
import type { ModelProvider } from "./provider.js";

export function createProviderRegistry(
  config: RouteAnywayConfig
): ReadonlyMap<string, ModelProvider> {
  return new Map(
    Object.entries(config.providers).map(([name, providerConfig]) => [
      name,
      new OpenAiCompatibleProvider({
        name,
        config: providerConfig
      })
    ])
  );
}
