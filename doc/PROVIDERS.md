# Provider Configuration

RouteAnyway currently supports OpenAI-compatible HTTP providers using the `/v1/responses` API shape.

## Example

```json
{
  "defaultOffloadProvider": "openai",
  "providers": {
    "openai": {
      "kind": "openai-compatible",
      "baseUrl": "https://api.openai.com/v1",
      "apiKeyEnv": "OPENAI_API_KEY",
      "model": "gpt-5.6-luna"
    },
    "xai": {
      "kind": "openai-compatible",
      "baseUrl": "https://api.x.ai/v1",
      "apiKeyEnv": "XAI_API_KEY",
      "model": "grok-4.5"
    }
  }
}
```

## Current Smoke-Tested Models

- OpenAI `gpt-5.6-luna`
- xAI `grok-4.5`

## Runtime Options

Each provider may also set:

- `timeoutMs`: request timeout in milliseconds.
- `maxRetries`: retry count for retryable provider failures.

Provider-specific details are kept inside provider adapters. Routing policy code uses provider names and normalized results only.
