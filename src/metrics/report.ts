import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

import { JsonlMetricsStore } from "./metrics-store.js";

const DEFAULT_REPORT_PATH = "metrics/report.md";

async function main(): Promise<void> {
  const metricsPath = process.env.ROUTEANYWAY_METRICS_PATH;
  const reportPath = process.env.ROUTEANYWAY_REPORT_PATH ?? DEFAULT_REPORT_PATH;
  const store = new JsonlMetricsStore(metricsPath);
  const summary = await store.summarize();
  const report = renderMetricsReport(summary);

  await mkdir(dirname(reportPath), { recursive: true });
  await writeFile(reportPath, report, "utf8");
  console.log(report);
}

export function renderMetricsReport(summary: Readonly<Record<string, unknown>>): string {
  const lines = [
    "# RouteAnyway Metrics Report",
    "",
    `Status: ${readString(summary.status)}`,
    "",
    "## Totals",
    "",
    `- Tasks: ${readNumber(summary.taskCount)}`,
    `- Completed: ${readNumber(summary.completedCount)}`,
    `- Failed: ${readNumber(summary.failedCount)}`,
    `- Rejected: ${readNumber(summary.rejectedCount)}`,
    `- Not executed: ${readNumber(summary.notExecutedCount)}`,
    `- Escalations: ${readNumber(summary.escalationCount)}`,
    `- Average duration ms: ${readNumber(summary.averageDurationMs)}`,
    `- Total tokens: ${readNumber(summary.totalTokens)}`,
    `- Estimated cost USD: ${readNumber(summary.estimatedCostUsd).toFixed(4)}`,
    "",
    "## Routes",
    "",
    ...renderCounts(summary.routeCounts),
    "",
    "## Providers",
    "",
    ...renderCounts(summary.providerCounts)
  ];

  return `${lines.join("\n")}\n`;
}

function renderCounts(value: unknown): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return ["- None"];
  }

  const entries = Object.entries(value as Record<string, unknown>);

  if (entries.length === 0) {
    return ["- None"];
  }

  return entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, count]) => `- ${key}: ${readNumber(count)}`);
}

function readNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "unknown";
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
