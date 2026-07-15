import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import type { RouteDecision, RouteTaskInput } from "../policy/routing-policy.js";
import type { ProviderUsage } from "../providers/provider.js";

export const DEFAULT_METRICS_PATH = "metrics/events.jsonl";

export type MetricExecutionStatus = "completed" | "failed" | "not_executed" | "rejected";

export interface MetricEvent extends Readonly<Record<string, unknown>> {
  readonly timestamp: string;
  readonly taskId: string;
  readonly taskType: string;
  readonly routeTarget: RouteDecision["target"];
  readonly provider?: string;
  readonly model?: string;
  readonly executionStatus: MetricExecutionStatus;
  readonly escalationRequired: boolean;
  readonly durationMs: number;
  readonly usage?: ProviderUsage;
  readonly estimatedCostUsd?: number;
  readonly outputAccepted?: boolean;
  readonly validationRisk?: string;
  readonly rejectionReasons?: readonly string[];
}

export interface MetricsSummary extends Readonly<Record<string, unknown>> {
  readonly status: "empty" | "ready";
  readonly taskCount: number;
  readonly completedCount: number;
  readonly failedCount: number;
  readonly rejectedCount: number;
  readonly notExecutedCount: number;
  readonly escalationCount: number;
  readonly averageDurationMs: number;
  readonly totalTokens: number;
  readonly estimatedCostUsd: number;
  readonly routeCounts: Readonly<Record<string, number>>;
  readonly providerCounts: Readonly<Record<string, number>>;
}

export interface MetricsStore {
  append(event: MetricEvent): Promise<void>;
  readAll(): Promise<readonly MetricEvent[]>;
  summarize(): Promise<MetricsSummary>;
}

export class JsonlMetricsStore implements MetricsStore {
  constructor(private readonly path = DEFAULT_METRICS_PATH) {}

  async append(event: MetricEvent): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true });
    await writeFile(this.path, `${JSON.stringify(event)}\n`, {
      flag: "a",
      encoding: "utf8"
    });
  }

  async readAll(): Promise<readonly MetricEvent[]> {
    if (!(await exists(this.path))) {
      return [];
    }

    const raw = await readFile(this.path, "utf8");

    return raw
      .split(/\r?\n/)
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as MetricEvent);
  }

  async summarize(): Promise<MetricsSummary> {
    return summarizeMetrics(await this.readAll());
  }
}

export function summarizeMetrics(events: readonly MetricEvent[]): MetricsSummary {
  if (events.length === 0) {
    return {
      status: "empty",
      taskCount: 0,
      completedCount: 0,
      failedCount: 0,
      rejectedCount: 0,
      notExecutedCount: 0,
      escalationCount: 0,
      averageDurationMs: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      routeCounts: {},
      providerCounts: {}
    };
  }

  return {
    status: "ready",
    taskCount: events.length,
    completedCount: countByStatus(events, "completed"),
    failedCount: countByStatus(events, "failed"),
    rejectedCount: countByStatus(events, "rejected"),
    notExecutedCount: countByStatus(events, "not_executed"),
    escalationCount: events.filter((event) => event.escalationRequired).length,
    averageDurationMs: average(events.map((event) => event.durationMs)),
    totalTokens: sum(events.map((event) => event.usage?.totalTokens ?? 0)),
    estimatedCostUsd: sum(events.map((event) => event.estimatedCostUsd ?? 0)),
    routeCounts: countBy(events, (event) => event.routeTarget),
    providerCounts: countBy(
      events.filter((event) => event.provider !== undefined),
      (event) => event.provider ?? "unknown"
    )
  };
}

export function createMetricEvent(input: {
  readonly taskId?: string;
  readonly task: RouteTaskInput;
  readonly decision: RouteDecision;
  readonly executionStatus: MetricExecutionStatus;
  readonly durationMs: number;
  readonly usage?: ProviderUsage;
  readonly outputAccepted?: boolean;
  readonly validationRisk?: string;
  readonly rejectionReasons?: readonly string[];
}): MetricEvent {
  return {
    timestamp: new Date().toISOString(),
    taskId: input.taskId ?? createTaskId(),
    taskType: input.decision.classification.taskType,
    routeTarget: input.decision.target,
    ...(input.decision.provider === undefined ? {} : { provider: input.decision.provider }),
    ...(input.decision.model === undefined ? {} : { model: input.decision.model }),
    executionStatus: input.executionStatus,
    escalationRequired: input.decision.escalationRequired,
    durationMs: input.durationMs,
    ...(input.usage === undefined ? {} : { usage: input.usage }),
    ...(input.task.estimatedCostUsd === undefined
      ? {}
      : { estimatedCostUsd: input.task.estimatedCostUsd }),
    ...(input.outputAccepted === undefined ? {} : { outputAccepted: input.outputAccepted }),
    ...(input.validationRisk === undefined ? {} : { validationRisk: input.validationRisk }),
    ...(input.rejectionReasons === undefined ? {} : { rejectionReasons: input.rejectionReasons })
  };
}

function createTaskId(): string {
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function countByStatus(events: readonly MetricEvent[], status: MetricExecutionStatus): number {
  return events.filter((event) => event.executionStatus === status).length;
}

function countBy<T>(
  items: readonly T[],
  getKey: (item: T) => string
): Readonly<Record<string, number>> {
  return items.reduce<Record<string, number>>((counts, item) => {
    const key = getKey(item);
    counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, {});
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function average(values: readonly number[]): number {
  return values.length === 0 ? 0 : Math.round(sum(values) / values.length);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}
