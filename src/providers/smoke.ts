import { loadConfig } from "../config/routeanyway-config.js";
import { loadDotEnv } from "../env/dotenv.js";
import { createProviderRegistry } from "./provider-registry.js";

async function main(): Promise<void> {
  await loadDotEnv();

  const configPath = process.env.ROUTEANYWAY_CONFIG ?? "routeanyway.config.example.json";
  const config = await loadConfig(configPath);
  const providers = createProviderRegistry(config);
  const results: unknown[] = [];

  for (const provider of providers.values()) {
    const result = await provider.execute({
      task: "Return exactly this text: RouteAnyway provider smoke ok.",
      taskType: "summarization",
      expectedOutput: "plain text"
    });

    results.push(result);
  }

  console.log(JSON.stringify(results, null, 2));
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
