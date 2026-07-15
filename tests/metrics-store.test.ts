import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";

import type { MetricEvent } from "../src/metrics/metrics-store.js";
import { JsonlMetricsStore, summarizeMetrics } from "../src/metrics/metrics-store.js";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.map((dir) => rm(dir, { recursive: true, force: true })));
  tempDirs.length = 0;
});

describe("summarizeMetrics", () => {
  it("summarizes execution events", () => {
    const summary = summarizeMetrics([
      event({
        executionStatus: "completed",
        routeTarget: "offload",
        provider: "openai",
        usage: { totalTokens: 12 }
      }),
      event({
        executionStatus: "rejected",
        routeTarget: "offload",
        provider: "openai",
        escalationRequired: true
      }),
      event({
        executionStatus: "not_executed",
        routeTarget: "frontier",
        escalationRequired: true
      })
    ]);

    expect(summary).toMatchObject({
      status: "ready",
      taskCount: 3,
      completedCount: 1,
      rejectedCount: 1,
      notExecutedCount: 1,
      escalationCount: 2,
      totalTokens: 12,
      routeCounts: {
        frontier: 1,
        offload: 2
      },
      providerCounts: {
        openai: 2
      }
    });
  });
});

describe("JsonlMetricsStore", () => {
  it("appends and reads events", async () => {
    const dir = await mkdtemp(join(tmpdir(), "routeanyway-metrics-"));
    tempDirs.push(dir);
    const store = new JsonlMetricsStore(join(dir, "events.jsonl"));

    await store.append(event({ taskId: "one" }));
    await store.append(event({ taskId: "two", executionStatus: "failed" }));

    await expect(store.readAll()).resolves.toHaveLength(2);
    await expect(store.summarize()).resolves.toMatchObject({
      taskCount: 2,
      failedCount: 1
    });
  });
});

function event(overrides: Partial<MetricEvent> = {}): MetricEvent {
  return {
    timestamp: "2026-07-15T00:00:00.000Z",
    taskId: "task",
    taskType: "documentation",
    routeTarget: "offload",
    executionStatus: "completed",
    escalationRequired: false,
    durationMs: 10,
    ...overrides
  };
}
