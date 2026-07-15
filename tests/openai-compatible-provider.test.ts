import { describe, expect, it } from "vitest";

import type { ProviderConfig } from "../src/config/routeanyway-config.js";
import { OpenAiCompatibleProvider } from "../src/providers/openai-compatible-provider.js";

const config: ProviderConfig = {
  kind: "openai-compatible",
  baseUrl: "https://api.example.test/v1",
  apiKeyEnv: "ROUTEANYWAY_TEST_API_KEY",
  model: "test-model",
  timeoutMs: 1000,
  maxRetries: 0
};

describe("OpenAiCompatibleProvider", () => {
  it("returns a structured success response", async () => {
    process.env.ROUTEANYWAY_TEST_API_KEY = "test-key";
    const provider = new OpenAiCompatibleProvider({
      name: "test",
      config,
      fetchImpl: (input, init) => {
        expect(input).toBe("https://api.example.test/v1/responses");
        expect(init?.method).toBe("POST");

        return Promise.resolve(
          jsonResponse({
            output_text: "Synthetic executor result.",
            usage: {
              input_tokens: 10,
              output_tokens: 5,
              total_tokens: 15
            }
          })
        );
      }
    });

    const result = await provider.execute({
      task: "Draft docs",
      taskType: "documentation",
      expectedOutput: "summary"
    });

    expect(result).toEqual({
      ok: true,
      provider: "test",
      model: "test-model",
      text: "Synthetic executor result.",
      usage: {
        inputTokens: 10,
        outputTokens: 5,
        totalTokens: 15
      }
    });
  });

  it("normalizes provider errors", async () => {
    process.env.ROUTEANYWAY_TEST_API_KEY = "test-key";
    const provider = new OpenAiCompatibleProvider({
      name: "test",
      config,
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse(
            {
              error: {
                message: "Too many requests"
              }
            },
            429
          )
        )
    });

    await expect(
      provider.execute({
        task: "Draft docs"
      })
    ).resolves.toMatchObject({
      ok: false,
      errorType: "rate_limit",
      retryable: true,
      message: "Too many requests"
    });
  });

  it("fails before network access when the API key is missing", async () => {
    delete process.env.ROUTEANYWAY_TEST_API_KEY;
    const provider = new OpenAiCompatibleProvider({
      name: "test",
      config,
      fetchImpl: () => Promise.reject(new Error("fetch should not be called"))
    });

    await expect(
      provider.execute({
        task: "Draft docs"
      })
    ).resolves.toMatchObject({
      ok: false,
      errorType: "auth",
      retryable: false
    });
  });
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
}
