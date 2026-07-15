import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod/v4";

import type { RouteAnywayConfig } from "../config/routeanyway-config.js";
import { createMetricEvent, JsonlMetricsStore } from "../metrics/metrics-store.js";
import { createProviderRegistry } from "../providers/provider-registry.js";
import { normalizeAndValidateExecutorOutput } from "../validation/executor-output.js";
import {
  estimateRoute,
  getRoutingPolicySummary,
  type RouteTaskInput
} from "../policy/routing-policy.js";

const SERVER_INSTRUCTIONS = [
  "RouteAnyway helps Codex decide whether a coding-agent sub-task should stay with the frontier planner/reviewer or be offloaded to a cheaper executor model.",
  "Use estimate_task before delegating work.",
  "Keep architecture, security, public API, dependency, ambiguous, and high-risk work on the frontier path.",
  "route_task may call the configured offload provider only after the policy engine selects the offload path.",
  "Codex must perform final review before applying any patch or file change."
].join(" ");

const routeTaskInputSchema = {
  task: z.string().min(1).describe("The coding-agent sub-task to classify or route."),
  taskType: z.string().optional().describe("Optional normalized task type, such as documentation."),
  files: z.array(z.string()).optional().describe("Optional repository files related to the task."),
  expectedOutput: z
    .string()
    .optional()
    .describe("Optional expected output, such as summary or patch."),
  estimatedCostUsd: z
    .number()
    .optional()
    .describe("Optional estimated execution cost in USD for budget-aware routing.")
};

const routeDecisionOutputSchema = {
  target: z.enum(["frontier", "offload"]),
  provider: z.string().optional(),
  model: z.string().optional(),
  confidence: z.enum(["low", "medium", "high"]),
  classification: z.object({
    taskType: z.string(),
    inferred: z.boolean(),
    risk: z.enum(["low", "medium", "high"]),
    scope: z.enum(["narrow", "medium", "broad"]),
    expectedOutputKind: z.enum(["documentation", "patch", "summary", "tests", "unknown"])
  }),
  reasons: z.array(z.string()),
  escalationRequired: z.boolean()
};

export function createRouteAnywayMcpServer(config: RouteAnywayConfig): McpServer {
  const providers = createProviderRegistry(config);
  const metrics = new JsonlMetricsStore(process.env.ROUTEANYWAY_METRICS_PATH);
  const server = new McpServer(
    {
      name: "routeanyway",
      version: "0.0.0"
    },
    {
      instructions: SERVER_INSTRUCTIONS
    }
  );

  server.registerTool(
    "estimate_task",
    {
      title: "Estimate Task Route",
      description: "Return a deterministic route recommendation for a Codex sub-task.",
      inputSchema: routeTaskInputSchema,
      outputSchema: routeDecisionOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true
      }
    },
    (input) => {
      const structuredContent = estimateRoute(toRouteTaskInput(input), config);
      return asStructuredText(structuredContent);
    }
  );

  server.registerTool(
    "route_task",
    {
      title: "Route Task",
      description:
        "Route a task through the current MVP. This returns a route decision and placeholder execution result.",
      inputSchema: routeTaskInputSchema,
      outputSchema: {
        decision: z.object(routeDecisionOutputSchema),
        execution: z.object({
          status: z.enum(["completed", "failed", "not_executed", "rejected"]),
          message: z.string(),
          provider: z.string().optional(),
          model: z.string().optional(),
          text: z.string().optional(),
          output: z
            .object({
              kind: z.enum(["documentation", "patch", "summary", "tests", "text"]),
              text: z.string(),
              patch: z
                .object({
                  format: z.enum(["unified-diff"]),
                  changedFiles: z.array(z.string()),
                  text: z.string()
                })
                .optional()
            })
            .optional(),
          validation: z
            .object({
              accepted: z.boolean(),
              confidence: z.enum(["low", "medium", "high"]),
              risk: z.enum(["low", "medium", "high"]),
              rejectionReasons: z.array(z.string()),
              warnings: z.array(z.string())
            })
            .optional(),
          errorType: z.string().optional(),
          retryable: z.boolean().optional(),
          usage: z.record(z.string(), z.unknown()).optional()
        })
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true
      }
    },
    async (input) => {
      const startedAt = performance.now();
      const routeTaskInput = toRouteTaskInput(input);
      const decision = estimateRoute(routeTaskInput, config);

      if (decision.target !== "offload" || decision.provider === undefined) {
        await metrics.append(
          createMetricEvent({
            task: routeTaskInput,
            decision,
            executionStatus: "not_executed",
            durationMs: elapsedMs(startedAt)
          })
        );

        return asStructuredText({
          decision,
          execution: {
            status: "not_executed",
            message: "Task stayed on the frontier path; no provider execution was attempted."
          }
        });
      }

      const provider = providers.get(decision.provider);

      if (provider === undefined) {
        const escalatedDecision = {
          ...decision,
          escalationRequired: true
        };

        await metrics.append(
          createMetricEvent({
            task: routeTaskInput,
            decision: escalatedDecision,
            executionStatus: "failed",
            durationMs: elapsedMs(startedAt)
          })
        );

        return asStructuredText({
          decision: escalatedDecision,
          execution: {
            status: "failed",
            message: `Provider "${decision.provider}" is not configured.`,
            provider: decision.provider,
            retryable: false
          }
        });
      }

      const result = await provider.execute(routeTaskInput);

      if (!result.ok) {
        const escalatedDecision = {
          ...decision,
          escalationRequired: true
        };

        await metrics.append(
          createMetricEvent({
            task: routeTaskInput,
            decision: escalatedDecision,
            executionStatus: "failed",
            durationMs: elapsedMs(startedAt)
          })
        );

        return asStructuredText({
          decision: escalatedDecision,
          execution: {
            status: "failed",
            message: result.message,
            provider: result.provider,
            model: result.model,
            errorType: result.errorType,
            retryable: result.retryable
          }
        });
      }

      const safeResult = normalizeAndValidateExecutorOutput(
        result.text,
        routeTaskInput,
        decision.classification
      );

      if (!safeResult.validation.accepted) {
        const escalatedDecision = {
          ...decision,
          escalationRequired: true
        };

        await metrics.append(
          createMetricEvent({
            task: routeTaskInput,
            decision: escalatedDecision,
            executionStatus: "rejected",
            durationMs: elapsedMs(startedAt),
            outputAccepted: safeResult.validation.accepted,
            validationRisk: safeResult.validation.risk,
            rejectionReasons: safeResult.validation.rejectionReasons,
            ...(result.usage === undefined ? {} : { usage: result.usage })
          })
        );

        return asStructuredText({
          decision: escalatedDecision,
          execution: {
            status: "rejected",
            message: "Provider execution completed, but output validation rejected the result.",
            provider: result.provider,
            model: result.model,
            output: safeResult.output,
            validation: safeResult.validation,
            ...(result.usage === undefined ? {} : { usage: result.usage })
          }
        });
      }

      await metrics.append(
        createMetricEvent({
          task: routeTaskInput,
          decision,
          executionStatus: "completed",
          durationMs: elapsedMs(startedAt),
          outputAccepted: safeResult.validation.accepted,
          validationRisk: safeResult.validation.risk,
          rejectionReasons: safeResult.validation.rejectionReasons,
          ...(result.usage === undefined ? {} : { usage: result.usage })
        })
      );

      return asStructuredText({
        decision,
        execution: {
          status: "completed",
          message: "Provider execution completed.",
          provider: result.provider,
          model: result.model,
          text: result.text,
          output: safeResult.output,
          validation: safeResult.validation,
          ...(result.usage === undefined ? {} : { usage: result.usage })
        }
      });
    }
  );

  server.registerTool(
    "get_routing_policy",
    {
      title: "Get Routing Policy",
      description: "Return the active routing policy summary.",
      outputSchema: {
        defaultOffloadProvider: z.string(),
        frontierOnlyTaskTypes: z.array(z.string()),
        offloadTaskTypes: z.array(z.string()),
        maxEstimatedCostUsd: z.number().nullable(),
        classificationRules: z.object({
          taskTypes: z.array(z.string()),
          risks: z.array(z.string()),
          scopes: z.array(z.string()),
          expectedOutputKinds: z.array(z.string())
        }),
        safetyRules: z.array(z.string())
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true
      }
    },
    () => asStructuredText(getRoutingPolicySummary(config))
  );

  server.registerTool(
    "get_execution_metrics",
    {
      title: "Get Execution Metrics",
      description: "Return execution metrics collected by RouteAnyway.",
      outputSchema: {
        status: z.enum(["empty", "ready"]),
        taskCount: z.number(),
        completedCount: z.number(),
        failedCount: z.number(),
        rejectedCount: z.number(),
        notExecutedCount: z.number(),
        escalationCount: z.number(),
        averageDurationMs: z.number(),
        totalTokens: z.number(),
        estimatedCostUsd: z.number(),
        routeCounts: z.record(z.string(), z.number()),
        providerCounts: z.record(z.string(), z.number())
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true
      }
    },
    async () => asStructuredText(await metrics.summarize())
  );

  return server;
}

function elapsedMs(startedAt: number): number {
  return Math.max(0, Math.round(performance.now() - startedAt));
}

function asStructuredText<T extends Readonly<Record<string, unknown>>>(structuredContent: T) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(structuredContent, null, 2)
      }
    ],
    structuredContent
  };
}

function toRouteTaskInput(input: {
  task: string;
  taskType?: string | undefined;
  files?: string[] | undefined;
  expectedOutput?: string | undefined;
  estimatedCostUsd?: number | undefined;
}): RouteTaskInput {
  return {
    task: input.task,
    ...(input.taskType === undefined ? {} : { taskType: input.taskType }),
    ...(input.files === undefined ? {} : { files: input.files }),
    ...(input.expectedOutput === undefined ? {} : { expectedOutput: input.expectedOutput }),
    ...(input.estimatedCostUsd === undefined ? {} : { estimatedCostUsd: input.estimatedCostUsd })
  };
}

export type { RouteTaskInput };
