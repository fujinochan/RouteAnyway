# Troubleshooting

## Codex Does Not Show the MCP Server

- Confirm the project is trusted by Codex.
- Confirm `.codex/config.toml` contains the `mcp_servers.routeanyway` table.
- Confirm `cwd` points to this repository.
- Run `npm run build` so `dist/mcp/stdio.js` exists.
- Restart Codex after changing MCP configuration.

## Provider Authentication Fails

- Confirm `.env` exists in the repository root.
- Confirm the key names are `OPENAI_API_KEY` and `XAI_API_KEY`.
- Run `npm run smoke:providers`.
- If a model is listed but access is denied, confirm that the API project has access to that exact model ID.

## A Task Stays on the Frontier Path

RouteAnyway keeps these tasks on the frontier path by design:

- Architecture work.
- Security-sensitive work.
- Public API changes.
- Dependency changes.
- Broad-scope work.
- Ambiguous or unknown task types.
- Over-budget tasks.

Use `estimate_task` or `get_routing_policy` to inspect the route decision and reasons.

## Executor Output Is Rejected

RouteAnyway rejects executor output when it looks unsafe or malformed. Common causes:

- Patch touches `.env` or another sensitive path.
- Patch uses an absolute path or parent directory traversal.
- Patch changes more than five files.
- Patch targets files outside the requested `files` scope.
- Output looks like a broken unified diff.

Codex should review rejected output and decide whether to retry, revise the task, or handle the work on the frontier path.

## Metrics Are Empty

- Metrics are written by `route_task`, not `estimate_task`.
- The default metrics path is `metrics/events.jsonl`.
- If `ROUTEANYWAY_METRICS_PATH` is set, inspect that file instead.
- Run `npm run report:metrics` to generate `metrics/report.md`.
