# AGENTS.md — packages/mcp

`@ga10/mcp` — the Model Context Protocol server for the Gallium platform. It exposes
platform entities and operations as MCP tools so an MCP client can manage the system
(users, roles, permissions, forms, reports, etc.) from one place.

## Layout

- `src/tools.ts` — MCP tool definitions: the surface of what can be queried and managed.
- `src/server.ts` — wires the tools into an MCP server over the protocol transport.
- `src/cli.ts` — CLI entry point for running the server.
- Built to `dist/`. See also `packages/mcp-runtime/` for the runtime wiring.

## Conventions

- Tools call the app's **service layer** / internal API — never raw SQL — so Casbin,
  office-scoping, validation and audit logging all apply uniformly.
- Every tool call carries an acting principal and is authorization-checked exactly like
  an HTTP request.
- Separate **read** tools from **write** tools; destructive operations require an explicit
  confirmation step before executing.
- Never return secrets; never log credentials.
- No `any` types. Validate every tool input with Zod.

## Read first

- `.claude/rules/security.md`, `.claude/rules/auth-acl.md`
- `packages/mcp-runtime/AGENTS.md`
