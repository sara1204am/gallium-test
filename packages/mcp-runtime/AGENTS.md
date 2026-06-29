# AGENTS.md — packages/mcp-runtime

Runtime MCP (Model Context Protocol) server exposed at `GET /mcp` + `POST /mcp/messages` over SSE. Mounted by `apps/worker/src/mcp-runtime.ts`.

## Layout

- `src/index.ts` — `mountMcpRuntime(app, opts)` entrypoint. Wires SSE + the tool registry into Express.
- `src/tools/` — One file per tool (`get-beneficiary`, `search-beneficiaries`, `create-beneficiary`, `ask-library-item`), plus `office-scope.ts` helper. `index.ts` exports `ALL_TOOLS`.
- `src/rate-limit.ts` — Redis token-bucket; throws `McpRateLimitError`. The SSE handler translates that to an MCP-structured error so the stream stays open (NOT HTTP 429).
- `src/audit.ts` — Fire-and-forget `ai_prompt_log` writer with `surface: "mcp-runtime"`.
- `src/types.ts` — `McpContext`, `McpRuntimeOptions`, and the two structured-error classes.

## DI surface

The package stays free of provider SDKs (OpenAI, Anthropic). The host passes adapters in `McpRuntimeOptions`:

- `verifyAccessToken` — audience-pinned to `staff` by the worker bootstrap.
- `enforce(roles, resource, action)` — Casbin gate.
- `isCapabilityEnabled('ai.mcp-runtime')` — gates the SSE handshake.
- `askLibrary` — optional RAG callback (worker provides one that uses its own embedding + LLM clients).

## Adding a tool

1. New file in `src/tools/<name>.ts` exporting `McpToolDef`.
2. Add to `ALL_TOOLS` in `src/tools/index.ts`.
3. If the tool writes data, set `acl: { resource, action }` so the runtime calls `enforce` before dispatch.
4. Tools that need office scope: import `officeWhere` from `tools/office-scope.ts`.

## NEVER

- Never import from `apps/web` or `apps/worker` directly — the package must stay portable. Use the DI surface.
- Never call `console.log` — pino logger is part of `McpContext`.
- Never return HTTP errors from a tool. Throw `McpForbiddenError` / `McpRateLimitError` and the SSE handler does the right thing.
