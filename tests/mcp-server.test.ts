import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";

import type { RouteAnywayConfig } from "../src/config/routeanyway-config.js";
import { createRouteAnywayMcpServer } from "../src/mcp/server.js";

const config: RouteAnywayConfig = {
  defaultOffloadProvider: "openai",
  providers: {
    openai: {
      kind: "openai-compatible",
      baseUrl: "https://api.openai.com/v1",
      apiKeyEnv: "OPENAI_API_KEY",
      model: "gpt-5.4-mini"
    }
  },
  routing: {
    frontierOnlyTaskTypes: ["architecture", "security", "public-api", "dependency"],
    offloadTaskTypes: ["documentation", "test-generation", "summarization"]
  }
};

const clients: Client[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(clients.map((client) => client.close()));
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  clients.length = 0;
  tempDirs.length = 0;
  delete process.env.ROUTEANYWAY_METRICS_PATH;
});

describe("RouteAnyway MCP server", () => {
  it("exposes the Phase 1 tools", async () => {
    const client = await createConnectedClient();
    const tools = await client.listTools();

    expect(tools.tools.map((tool) => tool.name).sort()).toEqual([
      "estimate_task",
      "get_execution_metrics",
      "get_routing_policy",
      "route_task"
    ]);
  });

  it("returns a deterministic estimate_task result", async () => {
    const client = await createConnectedClient();
    const result = await client.callTool({
      name: "estimate_task",
      arguments: {
        task: "Draft a usage note for the config file.",
        taskType: "documentation"
      }
    });

    expect(result.structuredContent).toMatchObject({
      target: "offload",
      provider: "openai",
      model: "gpt-5.4-mini",
      escalationRequired: false
    });
  });

  it("summarizes route_task metrics", async () => {
    const dir = await mkdtemp(join(tmpdir(), "routeanyway-mcp-metrics-"));
    tempDirs.push(dir);
    process.env.ROUTEANYWAY_METRICS_PATH = join(dir, "events.jsonl");
    const client = await createConnectedClient();

    await client.callTool({
      name: "route_task",
      arguments: {
        task: "Review authentication risk.",
        taskType: "security"
      }
    });

    const metrics = await client.callTool({
      name: "get_execution_metrics",
      arguments: {}
    });

    expect(metrics.structuredContent).toMatchObject({
      status: "ready",
      taskCount: 1,
      notExecutedCount: 1,
      escalationCount: 1,
      routeCounts: {
        frontier: 1
      }
    });
  });
});

async function createConnectedClient(): Promise<Client> {
  const server = createRouteAnywayMcpServer(config);
  const client = new Client({
    name: "routeanyway-test-client",
    version: "0.0.0"
  });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  clients.push(client);

  return client;
}
