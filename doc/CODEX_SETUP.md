# Codex Setup

This guide configures RouteAnyway as a local Codex MCP server.

## Prerequisites

- Node.js 20 or newer.
- npm.
- A trusted local checkout of this repository.
- Provider API keys in a local `.env` file.

## Install and Build

```bash
npm install
npm run build
```

## Provider Credentials

Create `.env` in the repository root:

```bash
OPENAI_API_KEY=...
XAI_API_KEY=...
```

RouteAnyway loads `.env` during MCP server startup. The file is ignored by git.

## Codex Configuration

This repository includes `.codex/config.toml` for project-scoped Codex MCP discovery. Once the repository is trusted and built, Codex can discover RouteAnyway automatically when working from this checkout.

For another project, copy `examples/codex-config.toml` into that project's `.codex/config.toml`, then update `cwd` to this repository path.

The MCP server command is:

```bash
node dist/mcp/stdio.js
```

The example configuration uses `default_tools_approval_mode = "prompt"` so RouteAnyway calls are explicit while the integration is early.

## Verify

Run local checks:

```bash
npm run check
npm run test
npm run build
```

Verify provider access:

```bash
npm run smoke:providers
```

Run the offline policy evaluation dataset:

```bash
npm run eval:offline
```

Generate a local metrics report:

```bash
npm run report:metrics
```

Verify Codex MCP discovery:

```bash
codex mcp list
```

Try a Codex-side route estimate:

```bash
codex exec --sandbox read-only "Use the routeanyway MCP server to call estimate_task for a documentation task and summarize the route decision."
```
