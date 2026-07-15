import { describe, expect, it } from "vitest";

import { renderMetricsReport } from "../src/metrics/report.js";

describe("renderMetricsReport", () => {
  it("renders a markdown metrics report", () => {
    expect(
      renderMetricsReport({
        status: "ready",
        taskCount: 2,
        completedCount: 1,
        failedCount: 0,
        rejectedCount: 0,
        notExecutedCount: 1,
        escalationCount: 1,
        averageDurationMs: 12,
        totalTokens: 42,
        estimatedCostUsd: 0.25,
        routeCounts: {
          frontier: 1,
          offload: 1
        },
        providerCounts: {
          openai: 1
        }
      })
    ).toContain("- Estimated cost USD: 0.2500");
  });
});
