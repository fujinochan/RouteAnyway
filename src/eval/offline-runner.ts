import { loadConfig } from "../config/routeanyway-config.js";
import { DEFAULT_EVALUATION_CASES } from "./evaluation-dataset.js";
import {
  createMetricEvent,
  JsonlMetricsStore,
  summarizeMetrics
} from "../metrics/metrics-store.js";
import { estimateRoute } from "../policy/routing-policy.js";

async function main(): Promise<void> {
  const configPath = process.env.ROUTEANYWAY_CONFIG ?? "routeanyway.config.example.json";
  const metricsPath = process.env.ROUTEANYWAY_METRICS_PATH ?? "metrics/eval-events.jsonl";
  const config = await loadConfig(configPath);
  const store = new JsonlMetricsStore(metricsPath);
  const results = [];

  for (const testCase of DEFAULT_EVALUATION_CASES) {
    const startedAt = performance.now();
    const decision = estimateRoute(testCase.input, config);
    const durationMs = Math.round(performance.now() - startedAt);
    const passed = decision.target === testCase.expectedTarget;

    await store.append(
      createMetricEvent({
        taskId: testCase.id,
        task: testCase.input,
        decision,
        executionStatus: decision.target === "offload" ? "not_executed" : "not_executed",
        durationMs
      })
    );

    results.push({
      id: testCase.id,
      expectedTarget: testCase.expectedTarget,
      actualTarget: decision.target,
      passed,
      reasons: decision.reasons
    });
  }

  const summary = summarizeMetrics(await store.readAll());

  console.log(
    JSON.stringify(
      {
        passed: results.every((result) => result.passed),
        results,
        summary
      },
      null,
      2
    )
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
