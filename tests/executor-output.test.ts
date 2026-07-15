import { describe, expect, it } from "vitest";

import type { TaskClassification } from "../src/policy/routing-policy.js";
import { normalizeAndValidateExecutorOutput } from "../src/validation/executor-output.js";

const documentationClassification: TaskClassification = {
  taskType: "documentation",
  inferred: false,
  risk: "low",
  scope: "narrow",
  expectedOutputKind: "documentation"
};

describe("normalizeAndValidateExecutorOutput", () => {
  it("accepts ordinary documentation output", () => {
    const result = normalizeAndValidateExecutorOutput(
      "Add a short README section for provider setup.",
      {
        task: "Draft docs",
        taskType: "documentation"
      },
      documentationClassification
    );

    expect(result).toEqual({
      output: {
        kind: "documentation",
        text: "Add a short README section for provider setup."
      },
      validation: {
        accepted: true,
        confidence: "high",
        risk: "low",
        rejectionReasons: [],
        warnings: []
      }
    });
  });

  it("extracts and accepts scoped unified diff patches", () => {
    const result = normalizeAndValidateExecutorOutput(
      ["--- a/README.md", "+++ b/README.md", "@@ -1,1 +1,1 @@", "-Old", "+New"].join("\n"),
      {
        task: "Patch README",
        taskType: "documentation",
        files: ["README.md"]
      },
      {
        ...documentationClassification,
        expectedOutputKind: "patch"
      }
    );

    expect(result.output.patch?.changedFiles).toEqual(["README.md"]);
    expect(result.validation.accepted).toBe(true);
  });

  it("rejects patches outside the requested scope", () => {
    const result = normalizeAndValidateExecutorOutput(
      ["--- a/src/index.ts", "+++ b/src/index.ts", "@@ -1,1 +1,1 @@", "-old", "+new"].join("\n"),
      {
        task: "Patch README",
        taskType: "documentation",
        files: ["README.md"]
      },
      {
        ...documentationClassification,
        expectedOutputKind: "patch"
      }
    );

    expect(result.validation.accepted).toBe(false);
    expect(result.validation.rejectionReasons.join(" ")).toContain("outside the requested scope");
  });

  it("rejects sensitive file patches", () => {
    const result = normalizeAndValidateExecutorOutput(
      [
        "--- a/.env",
        "+++ b/.env",
        "@@ -1,1 +1,1 @@",
        "-OPENAI_API_KEY=old",
        "+OPENAI_API_KEY=new"
      ].join("\n"),
      {
        task: "Patch env",
        taskType: "documentation"
      },
      {
        ...documentationClassification,
        expectedOutputKind: "patch"
      }
    );

    expect(result.validation.accepted).toBe(false);
    expect(result.validation.rejectionReasons.join(" ")).toContain("sensitive path");
  });

  it("rejects malformed patch-like output", () => {
    const result = normalizeAndValidateExecutorOutput(
      "diff --git a/README.md b/README.md\n@@ broken",
      {
        task: "Patch README",
        taskType: "documentation"
      },
      {
        ...documentationClassification,
        expectedOutputKind: "patch"
      }
    );

    expect(result.validation.accepted).toBe(false);
    expect(result.validation.rejectionReasons.join(" ")).toContain("malformed patch");
  });
});
