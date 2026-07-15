# RouteAnyway

Route tasks to the best model, anyway.

## Current Status

RouteAnyway is in the Phase 6 developer experience stage. It can be started as a local Codex MCP server, classifies tasks before routing, can offload low-risk tasks to configured OpenAI-compatible providers, validates executor output before returning it to Codex, records local execution metrics, and includes setup/troubleshooting documentation.

## Codex MCP Usage

Install dependencies and build the server:

```bash
npm install
npm run build
```

RouteAnyway includes a project-scoped Codex configuration at `.codex/config.toml`. Once this repository is trusted by Codex and the project is built, Codex can discover and use the RouteAnyway MCP server automatically when working from this repository.

For another project, copy `examples/codex-config.toml` into that project's `.codex/config.toml` and adjust the `cwd` value for this checkout.

For the complete setup flow, see `doc/CODEX_SETUP.md`.

The server command is:

```bash
node dist/mcp/stdio.js
```

By default, the example Codex configuration uses `routeanyway.config.example.json`.

Create a local `.env` file with provider credentials:

```bash
OPENAI_API_KEY=...
XAI_API_KEY=...
```

## Codex Bootstrap

Run these commands from the repository root before using RouteAnyway from Codex:

```bash
npm install
npm run build
npm run smoke:providers
```

Then restart Codex or start a new Codex task in this repository so it reloads `.codex/config.toml`.

The repository-local Codex config uses `default_tools_approval_mode = "auto"` for RouteAnyway so read-only routing tools can run without a per-call prompt. For another project, use the example config as a starting point and choose the approval mode that fits that project.

Verify that Codex can see the MCP server:

```bash
codex mcp list
```

Try a route estimate from Codex:

```bash
codex exec --sandbox read-only "Use the routeanyway MCP server to call estimate_task for a documentation task and summarize the route decision."
```

The expected decision for a documentation task is `offload` with the configured OpenAI model.

Available MCP tools:

- `estimate_task`: returns a deterministic route recommendation with task classification, risk, scope, and escalation reasons.
- `route_task`: runs the configured offload provider when the policy selects the offload path, then normalizes and validates the executor result.
- `get_routing_policy`: returns the active routing policy summary.
- `get_execution_metrics`: returns local JSONL-backed execution metrics.

The example configuration includes:

- OpenAI: `gpt-5.6-luna`
- xAI: `grok-4.5`

Run provider smoke checks after building:

```bash
npm run smoke:providers
```

Run the offline routing evaluation dataset:

```bash
npm run eval:offline
```

Generate a metrics report:

```bash
npm run report:metrics
```

Run the toy program generated through RouteAnyway offload:

```bash
node examples/toy/offload-demo.ts "Codex to RouteAnyway"
```

Codex remains responsible for final review before applying any generated patch or file change.

Executor output handling:

- Plain text, summaries, documentation, and tests are normalized into structured output.
- Unified diff patch proposals are parsed in memory and are never applied by RouteAnyway.
- Patches touching sensitive paths, absolute paths, parent directories, too many files, or files outside the requested scope are rejected and escalated.

Metrics:

- Runtime metrics are stored as local JSONL events under `metrics/events.jsonl` by default.
- Override the metrics file with `ROUTEANYWAY_METRICS_PATH`.
- Metric events include route target, provider/model, execution status, escalation, duration, token usage, and estimated cost when available.

## More Documentation

- `doc/CODEX_SETUP.md`: Codex MCP setup.
- `doc/PROVIDERS.md`: provider configuration.
- `doc/TROUBLESHOOTING.md`: common MCP, provider, routing, and metrics issues.
- `doc/CODEX_ROADMAP.md`: roadmap and phase decisions.
