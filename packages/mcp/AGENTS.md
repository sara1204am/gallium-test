# AGENTS.md — packages/mcp

`@ga10/mcp` — a **developer-facing** MCP server (stdio transport) that exposes this
repo's structure to an MCP client (e.g. an AI coding assistant). It is a build-time /
codebase tool, NOT a runtime platform-management server — it reads the repo on disk
(`schema.prisma`, AGENTS.md files, source) and never touches the live app or its data.
For the runtime, in-app MCP over SSE see `packages/mcp-runtime/`.

## Layout

- `src/tools.ts` — pure tool implementations operating on the repo via `fs`/`path`:
  `ga10Context` (read a file's nearest AGENTS.md + rules), `ga10Validate` / `ga10Doctor`
  (lint AGENTS.md coverage), `ga10GetLegacy`, `ga10Schema` (parse Prisma model → Zod
  sketch), `ga10ApiInventory`, `ga10SearchCodebase`, `ga10RunSkill` (scaffold via skill
  templates).
- `src/server.ts` — `McpServer` from `@modelcontextprotocol/sdk`; registers the tools
  via `server.tool(...)` with Zod input schemas; connects over `StdioServerTransport`.
- `src/cli.ts` — CLI entry (`ga10` bin) that calls the same tool functions directly.
- Built to `dist/` (CommonJS). `bin.ga10 → dist/cli.js`, `main → dist/server.js`.

## Conventions

- Tools are pure repo readers/scaffolders — no DB, no service layer, no network, no
  live-app calls. They resolve paths against the workspace root.
- No `any` types. Validate every tool input with Zod (server side).
- Never print/return file contents that contain secrets; this tool is read-mostly and
  scaffolds files but does not mutate app state.

## Read first

- `.claude/rules/security.md`
- `packages/mcp-runtime/AGENTS.md`
