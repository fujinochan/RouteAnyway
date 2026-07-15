import { describe, expect, it } from "vitest";

import type { RouteAnywayConfig } from "../src/config/routeanyway-config.js";
import { classifyTask, estimateRoute } from "../src/policy/routing-policy.js";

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
    offloadTaskTypes: ["documentation", "test-generation", "summarization"],
    maxEstimatedCostUsd: 1
  }
};

describe("estimateRoute", () => {
  it("keeps frontier-only task types on the frontier path", () => {
    const decision = estimateRoute(
      {
        task: "Change the public API for provider adapters.",
        taskType: "public-api"
      },
      config
    );

    expect(decision.target).toBe("frontier");
    expect(decision.escalationRequired).toBe(true);
    expect(decision.classification.risk).toBe("high");
  });

  it("offloads explicitly low-risk task types", () => {
    const decision = estimateRoute(
      {
        task: "Draft README wording for the config file.",
        taskType: "documentation"
      },
      config
    );

    expect(decision.target).toBe("offload");
    expect(decision.provider).toBe("openai");
    expect(decision.model).toBe("gpt-5.4-mini");
    expect(decision.classification).toMatchObject({
      taskType: "documentation",
      inferred: false,
      risk: "low",
      scope: "narrow",
      expectedOutputKind: "documentation"
    });
  });

  it("keeps ambiguous tasks on the frontier path", () => {
    const decision = estimateRoute(
      {
        task: "Make the router better."
      },
      config
    );

    expect(decision.target).toBe("frontier");
    expect(decision.confidence).toBe("medium");
    expect(decision.classification.taskType).toBe("unknown");
  });

  it("infers offloadable task types from task text", () => {
    const decision = estimateRoute(
      {
        task: "Summarize the current test failure logs for the pull request."
      },
      config
    );

    expect(decision.target).toBe("offload");
    expect(decision.confidence).toBe("medium");
    expect(decision.classification).toMatchObject({
      taskType: "test-generation",
      inferred: true,
      risk: "low"
    });
  });

  it("keeps broad tasks on the frontier path", () => {
    const decision = estimateRoute(
      {
        task: "Draft documentation updates across the whole project.",
        taskType: "documentation",
        files: [
          "README.md",
          "doc/CODEX_ROADMAP.md",
          "src/index.ts",
          "src/mcp/server.ts",
          "src/mcp/stdio.ts",
          "src/policy/routing-policy.ts",
          "tests/mcp-server.test.ts",
          "tests/routing-policy.test.ts"
        ]
      },
      config
    );

    expect(decision.target).toBe("frontier");
    expect(decision.classification.scope).toBe("broad");
  });

  it("keeps over-budget tasks on the frontier path", () => {
    const decision = estimateRoute(
      {
        task: "Draft README wording for the config file.",
        taskType: "documentation",
        estimatedCostUsd: 2
      },
      config
    );

    expect(decision.target).toBe("frontier");
    expect(decision.reasons.join(" ")).toContain("exceeds configured maximum");
  });
});

describe("classifyTask", () => {
  it("classifies task type, scope, risk, and expected output", () => {
    const classification = classifyTask({
      task: "Generate tests for the config parser.",
      files: ["src/config/routeanyway-config.ts"],
      expectedOutput: "Vitest tests"
    });

    expect(classification).toEqual({
      taskType: "test-generation",
      inferred: true,
      risk: "low",
      scope: "narrow",
      expectedOutputKind: "tests"
    });
  });
});
