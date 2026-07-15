# Agent Guidelines

## Project Context

RouteAnyway is a local LLM router for Claude Code, Codex, and similar coding agents.
The project aims to split coding-agent workflows so that critical reasoning and implementation decisions can use high-performance models, while routine or general-purpose processing can use lower-cost models.
Future development may include routing selected work to local models.

## Implementation Language

Use TypeScript as the default implementation language for source code, tooling, and examples unless there is a clear project-specific reason to do otherwise.

## Language Policy

Write all source code, comments, commit-facing text, and documentation in English.

## README Maintenance

Keep the root `README.md` updated with the current project usage whenever the project reaches a phase where it can be run as a Codex plugin or Codex-integrated tool.
Do not document usage for phases that cannot yet be executed through Codex.

## Development Collaboration

When implementation work reaches a technical decision point, identify the decision clearly and confirm the intended direction with the project owner before proceeding.
Prefer documenting unresolved technical questions in the relevant roadmap or design document so they can be tracked explicitly.
