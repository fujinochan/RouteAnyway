import { describe, expect, it } from "vitest";

import { parseConfig } from "../src/config/routeanyway-config.js";

describe("parseConfig", () => {
  it("parses a valid minimal config", () => {
    const config = parseConfig({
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
        frontierOnlyTaskTypes: ["architecture", "security"],
        offloadTaskTypes: ["documentation"],
        maxEstimatedCostUsd: 1
      }
    });

    expect(config.defaultOffloadProvider).toBe("openai");
    expect(config.providers.openai?.model).toBe("gpt-5.4-mini");
    expect(config.routing.offloadTaskTypes).toEqual(["documentation"]);
  });

  it("rejects a default provider that is not configured", () => {
    expect(() =>
      parseConfig({
        defaultOffloadProvider: "missing",
        providers: {
          openai: {
            kind: "openai-compatible",
            baseUrl: "https://api.openai.com/v1",
            apiKeyEnv: "OPENAI_API_KEY",
            model: "gpt-5.4-mini"
          }
        },
        routing: {
          frontierOnlyTaskTypes: ["architecture"],
          offloadTaskTypes: ["documentation"]
        }
      })
    ).toThrow(/defaultOffloadProvider/);
  });
});
