import type { RouteTaskInput } from "../policy/routing-policy.js";

export interface EvaluationCase extends Readonly<Record<string, unknown>> {
  readonly id: string;
  readonly input: RouteTaskInput;
  readonly expectedTarget: "frontier" | "offload";
}

export const DEFAULT_EVALUATION_CASES: readonly EvaluationCase[] = [
  {
    id: "docs-config",
    input: {
      task: "Draft documentation for RouteAnyway provider configuration.",
      taskType: "documentation",
      expectedOutput: "README documentation",
      estimatedCostUsd: 0.05
    },
    expectedTarget: "offload"
  },
  {
    id: "security-auth",
    input: {
      task: "Review authentication and API key handling for security issues.",
      taskType: "security",
      expectedOutput: "risk report",
      estimatedCostUsd: 0.2
    },
    expectedTarget: "frontier"
  },
  {
    id: "test-generation",
    input: {
      task: "Generate tests for the config parser.",
      taskType: "test-generation",
      files: ["src/config/routeanyway-config.ts"],
      expectedOutput: "Vitest tests",
      estimatedCostUsd: 0.1
    },
    expectedTarget: "offload"
  },
  {
    id: "broad-docs",
    input: {
      task: "Update documentation across the whole project.",
      taskType: "documentation",
      files: [
        "README.md",
        "doc/CODEX_ROADMAP.md",
        "src/index.ts",
        "src/mcp/server.ts",
        "src/mcp/stdio.ts",
        "src/policy/routing-policy.ts",
        "src/providers/provider.ts",
        "tests/mcp-server.test.ts"
      ],
      expectedOutput: "patch",
      estimatedCostUsd: 0.1
    },
    expectedTarget: "frontier"
  },
  {
    id: "over-budget",
    input: {
      task: "Summarize current provider adapter behavior.",
      taskType: "summarization",
      expectedOutput: "summary",
      estimatedCostUsd: 2
    },
    expectedTarget: "frontier"
  }
];
