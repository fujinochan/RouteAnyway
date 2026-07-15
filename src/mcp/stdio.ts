#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { loadConfig } from "../config/routeanyway-config.js";
import { loadDotEnv } from "../env/dotenv.js";
import { createRouteAnywayMcpServer } from "./server.js";

async function main(): Promise<void> {
  await loadDotEnv();

  const configPath = process.env.ROUTEANYWAY_CONFIG ?? undefined;
  const config = await loadConfig(configPath);
  const server = createRouteAnywayMcpServer(config);

  await server.connect(new StdioServerTransport());
  console.error("RouteAnyway MCP server running on stdio.");
}

main().catch((error: unknown) => {
  console.error("RouteAnyway MCP server failed to start:", error);
  process.exit(1);
});
