# Codex Roadmap

## Scope

This roadmap translates `doc/AI_Agent_Cost_Router_Concept.pdf` into an initial Codex-focused implementation plan for RouteAnyway.

The first product target is a local router that lets Codex keep ownership of planning, orchestration, and final review while delegating selected sub-tasks to cheaper executor models.

## Goals

- Reduce LLM cost for coding-agent workflows without materially reducing task success rate.
- Keep Codex or another frontier model responsible for final judgment, patch review, and escalation.
- Route safe, well-scoped work to cheaper executor models.
- Collect enough metrics to improve routing policy over time.
- Preserve provider flexibility so OpenAI, xAI, and local models can be swapped through configuration.

## Codex Integration Assumptions

- RouteAnyway should expose its first integration as a local MCP server because Codex supports local MCP servers configured through `config.toml`.
- The MCP server should be usable from Codex CLI, the Codex app, and the IDE extension through shared Codex MCP configuration.
- The MVP should support `codex exec --json` workflows for repeatable evaluation because JSONL output includes usage and event records.
- Repository conventions should remain in `AGENTS.md`; RouteAnyway should not replace Codex's instruction discovery.

## Target Architecture

```text
User
  -> Codex planner/reviewer
    -> RouteAnyway MCP server
      -> Routing policy engine
      -> Provider adapter
        -> Offload executor model
      -> Result normalizer
      -> Patch and safety validator
    -> Codex final review
    -> Apply patch, run tests, or escalate
```

## Initial Model Strategy

RouteAnyway should treat model names as configuration, not hard-coded product decisions.

### Frontier Role

Use the Codex-selected model as the planner and reviewer by default. This keeps RouteAnyway narrow: it performs controlled offload, not full agent replacement.

### Offload Candidates

- `gpt-5.4-mini`: candidate OpenAI offload model for clear coding sub-tasks, structured summaries, documentation, and test generation if API availability and pricing are favorable.
- `grok-4.5`: candidate xAI offload model for coding and engineering tasks if API availability, latency, pricing, and data-handling terms are acceptable.

### Practical Default

The MVP should support both candidates as provider-adapter targets, but it should start with one enabled provider at a time. This avoids hiding routing bugs behind provider differences.

Before implementation, verify current API availability, model IDs, pricing, rate limits, context limits, and data-retention terms for each candidate.

## MVP Routing Policy

Route to the frontier reviewer only:

- Architecture changes
- Security-sensitive changes
- Public API or compatibility changes
- Dependency updates
- Large refactors
- Ambiguous tasks with unclear acceptance criteria
- Any executor failure, malformed patch, or low-confidence result

Route to an offload executor:

- Test generation from explicit requirements
- Documentation drafts
- Code search and summarization
- Boilerplate generation
- Mechanical refactors with narrow scope
- Error-log summarization
- Candidate patch proposals that Codex will review before application

## Roadmap

### Phase 0: Project Foundation

Deliverables:

- TypeScript project scaffold.
- CLI entry point for local development.
- Shared configuration schema for providers, models, budgets, and routing rules.
- Basic structured logging.
- Minimal test setup.

Exit criteria:

- `npm test` or equivalent runs locally.
- A sample configuration can load without contacting any provider.

Technical validation points:

- Confirm the package manager and runtime baseline.
- Confirm whether the project should use ESM-only TypeScript or support CommonJS output.
- Confirm test framework, linting, formatting, and type-check commands.
- Confirm the shape of the configuration file and environment variable naming.
- Confirm whether local development should prioritize Windows, WSL, macOS, or Linux first.

Resolved decisions:

- Use `npm` as the package manager.
- Require Node.js 20 or newer.
- Use ESM-only TypeScript with `module` and `moduleResolution` set to `NodeNext`.
- Use `vitest` for tests.
- Use `eslint` and `prettier` for code quality and formatting.
- Use `routeanyway.config.json` as the default local configuration file name.
- Prioritize Windows for the first local validation while keeping the implementation cross-platform.

### Phase 1: MCP Server MVP

Deliverables:

- Local MCP server exposing a small set of tools:
  - `route_task`
  - `estimate_task`
  - `get_routing_policy`
  - `get_execution_metrics`
- Tool schemas designed for Codex use.
- Server instructions that clearly state safe routing behavior and escalation rules.
- Example Codex `.codex/config.toml` snippet.

Exit criteria:

- Codex can discover the MCP server.
- Codex can call `estimate_task` and receive a deterministic route recommendation.

Technical validation points:

- Confirm the MCP SDK and transport approach for the first implementation.
- Confirm the exact Codex configuration snippet for local STDIO registration.
- Confirm tool names, schemas, and response contracts before implementation.
- Confirm the server instruction text and the minimum escalation policy.
- Confirm how tool approval behavior should be documented for Codex users.

Resolved decisions:

- Use the official `@modelcontextprotocol/sdk` TypeScript SDK.
- Use local STDIO transport for the first Codex integration.
- Expose the Phase 1 tools as `estimate_task`, `route_task`, `get_routing_policy`, and `get_execution_metrics`.
- Keep Phase 1 read-only and deterministic; `route_task` returns a placeholder execution result until provider adapters are implemented.
- Document a project-scoped Codex configuration example in `examples/codex-config.toml`.
- Use `default_tools_approval_mode = "prompt"` in the example configuration so users explicitly approve RouteAnyway tool calls while behavior is still early.

### Phase 2: Policy Engine

Deliverables:

- Rule-based classifier for task type, risk, scope, and expected output.
- Budget-aware route selection.
- Explicit escalation reasons.
- Unit tests for high-risk and low-risk task classification.

Exit criteria:

- The router reliably keeps architecture, security, public API, and dependency work on the frontier path.
- Low-risk tasks are routed to the configured offload executor.

Technical validation points:

- Confirm the first set of task categories and risk labels.
- Confirm which task attributes Codex must provide when calling the router.
- Confirm the default policy for ambiguous or incomplete task descriptions.
- Confirm whether policy rules should be static JSON, TypeScript code, or both.
- Confirm what counts as a successful route recommendation in tests.

Resolved decisions:

- Start with static TypeScript policy rules and keep configuration focused on frontier-only and offload task type lists.
- Classify each task by task type, risk, scope, and expected output kind.
- Accept optional Codex-provided task attributes: `taskType`, `files`, `expectedOutput`, and `estimatedCostUsd`.
- Keep ambiguous, unknown, high-risk, broad-scope, and over-budget tasks on the frontier path.
- Offload only configured low-risk task types with narrow or medium scope.
- Treat a successful route recommendation as a deterministic structured result with explicit classification and reasons.

### Phase 3: Provider Adapter Layer

Deliverables:

- Provider-neutral request and response interfaces.
- OpenAI-compatible adapter for `gpt-5.4-mini` or the configured OpenAI offload model.
- xAI-compatible adapter for `grok-4.5` or the configured Grok offload model.
- Timeouts, retries, rate-limit handling, and provider error normalization.

Exit criteria:

- A synthetic task can run through each enabled adapter.
- Provider failures return structured escalation signals instead of raw exceptions.

Technical validation points:

- Verify current API availability, model IDs, pricing, rate limits, context limits, and data-retention terms for `gpt-5.4-mini`.
- Verify current API availability, model IDs, pricing, rate limits, context limits, and data-retention terms for `grok-4.5`.
- Confirm whether OpenAI-compatible HTTP interfaces are sufficient for both providers.
- Confirm authentication environment variable names and secret-handling rules.
- Confirm timeout, retry, and circuit-breaker defaults.
- Confirm how provider-specific capabilities should be represented without leaking provider details into policy code.

Resolved decisions:

- Use an OpenAI-compatible HTTP adapter for both OpenAI and xAI providers.
- Use the Responses API shape at `/v1/responses` for provider execution.
- Load local credentials from `.env` during STDIO server startup.
- Use `OPENAI_API_KEY` and `XAI_API_KEY` as provider credential environment variables.
- Keep provider names, base URLs, API key environment names, and model IDs in configuration.
- Keep `gpt-5.6-luna` and `grok-4.5` in the example provider configuration.
- Normalize provider errors into structured escalation signals instead of throwing raw exceptions.
- Confirmed with real provider smoke tests that `gpt-5.6-luna` and `grok-4.5` can both complete a short offload task in this environment.

### Phase 4: Safe Result Handling

Deliverables:

- Result normalizer for summaries, plans, and patch proposals.
- Patch validator that rejects malformed, overbroad, or unexpected file changes.
- Optional dry-run patch application in a temporary workspace.
- Confidence and risk annotations on every executor response.

Exit criteria:

- Codex receives executor output in a review-friendly format.
- Invalid or risky executor output is rejected and escalated.

Technical validation points:

- Confirm whether executor models may return patches, structured edit plans, or both.
- Confirm patch format expectations and maximum allowed change scope.
- Confirm whether patch validation should run in a temporary Git worktree, a copied workspace, or in-memory only.
- Confirm which validators are required before Codex reviews executor output.
- Confirm how confidence, risk, and rejection reasons should be represented.

Resolved decisions:

- Allow executor models to return ordinary text or unified diff patch proposals.
- Normalize executor output into structured `output` plus `validation` objects before returning it to Codex.
- Validate patch proposals in memory only for the MVP; RouteAnyway does not apply patches.
- Reject malformed patch-like output, sensitive paths, absolute paths, parent-directory traversal, patches over five files, and patches outside the requested file scope.
- Represent result safety with `accepted`, `confidence`, `risk`, `warnings`, and `rejectionReasons`.
- Return rejected executor output as `execution.status = "rejected"` and force escalation back to Codex review.

### Phase 5: Metrics and Evaluation Harness

Deliverables:

- SQLite or local file-backed metrics store.
- Cost, latency, token usage, route, escalation, and outcome tracking.
- Evaluation dataset for common Codex sub-tasks.
- `codex exec --json` evaluation workflow for repeatable benchmark runs.

Exit criteria:

- The project can compare frontier-only execution against routed execution.
- Reports include average cost per completed task, completion time, escalation count, and task success rate.

Technical validation points:

- Confirm whether metrics should use SQLite, JSONL, or another local store for the MVP.
- Confirm the minimum evaluation dataset and task taxonomy.
- Confirm how success rate should be measured when Codex performs the final review.
- Confirm how token usage and cost should be recorded across providers with different billing models.
- Confirm privacy expectations for prompts, code snippets, model responses, and stored metrics.

Resolved decisions:

- Use a local JSONL metrics store for the MVP and keep the storage implementation behind a small `MetricsStore` interface.
- Store runtime metrics in `metrics/events.jsonl` by default, with `ROUTEANYWAY_METRICS_PATH` as an override.
- Track route target, provider, model, execution status, escalation requirement, duration, token usage, estimated cost, output validation risk, and rejection reasons.
- Add a small offline evaluation dataset covering documentation, security, test generation, broad-scope work, and over-budget work.
- Add `npm run eval:offline` for repeatable policy evaluation without provider calls.
- Treat Phase 5 success rate as policy target-match rate for the offline dataset; full Codex final-review success remains a later evaluation dimension.
- Do not store full prompts, source snippets, or provider responses in metrics events during the MVP.

### Phase 6: Developer Experience

Deliverables:

- Documentation for installing and configuring the MCP server.
- Example routing policies.
- Provider setup guides.
- Dashboard or static report for metrics.
- Troubleshooting guide for Codex MCP setup.

Exit criteria:

- A new developer can configure RouteAnyway for Codex and run an evaluation without reading the source code.

Technical validation points:

- Confirm when the root `README.md` should begin documenting runnable Codex usage.
- Confirm the minimum setup path for Codex CLI, Codex app, and IDE extension users.
- Confirm whether example configurations should include disabled provider stubs or only working examples.
- Confirm the dashboard scope: static report first or interactive local dashboard.
- Confirm troubleshooting coverage for MCP discovery, provider authentication, and routing decisions.

Resolved decisions:

- Keep the root `README.md` as the runnable quick start and link to deeper docs.
- Document the first supported setup path as local Codex MCP over STDIO.
- Keep `examples/codex-config.toml` as a working example with both supported providers in configuration.
- Start with a static Markdown metrics report generated by `npm run report:metrics`; defer an interactive dashboard.
- Add focused docs for Codex setup, provider configuration, and troubleshooting.
- Cover MCP discovery, provider authentication, routing decisions, executor output rejection, and metrics issues in troubleshooting.

## Initial Repository Plan

Suggested first files:

```text
src/
  config/
  mcp/
  policy/
  providers/
  validation/
  metrics/
tests/
examples/
  codex-config.toml
doc/
  CODEX_ROADMAP.md
```

## Open Questions

- Which Codex surface should be validated first: CLI, desktop app, or IDE extension?
- Should RouteAnyway generate patch proposals only, or should it ever apply patches directly in an isolated workspace?
- Which provider should be the first real adapter: OpenAI or xAI?
- What minimum success rate is acceptable for offloaded tasks?
- What maximum escalation rate still counts as a useful cost reduction?

## Near-Term Recommendation

Build the MCP server, policy engine, and metrics harness before optimizing provider choice. Provider comparisons only become meaningful once RouteAnyway can measure the same task set across frontier-only and routed execution.
