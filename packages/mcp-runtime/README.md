# @ga10/mcp-runtime

Runtime MCP (Model Context Protocol) server that exposes Gallium tools to
external AI clients (Claude Desktop, Claude Code, etc.) over SSE.

The package is mounted into the worker process (`apps/worker`) — `GET /mcp`
opens the SSE stream, `POST /mcp/messages?sessionId=…` sends JSON-RPC
requests. Five tools are exposed:

| Tool                  | Casbin              | Description                                                |
| --------------------- | ------------------- | ---------------------------------------------------------- |
| `search_beneficiaries`| `ai:*` read         | Free-text search scoped to caller office(s)                |
| `get_beneficiary`     | `ai:*` read         | Full record + DMS file list for a beneficiary in scope     |
| `create_beneficiary`  | `mcp` write         | Creates a beneficiary in one of the caller office ids      |
| `run_report`          | `report` run        | Queues a report execution; returns the execution id        |
| `ask_library_item`    | `library:*` read    | RAG Q&A grounded in a single library document              |

Every tool call:

1. consumes a token from the per-user rate bucket (`mcp-rt:<userId>`, 60 calls / 60 s);
2. is Casbin-gated when the tool declares an `acl` clause;
3. writes an `ai_prompt_log` row with `surface: "mcp-runtime"` and
   `feature: mcp.<tool>` so admin dashboards can attribute spend per surface.

Rate-limit and Casbin denials return MCP-structured errors (NOT HTTP 429 /
403) so the SSE stream stays open — the spec is explicit about that.

## Connecting Claude Desktop (3 steps)

The MCP runtime is **disabled by default**. Flip `ai.mcp-runtime` to
`enabled: true` in `ai_capability` first.

1. **Get a Gallium staff token.** Sign in to the web app and copy the
   `ga10_token` cookie value. (Staff JWTs are signed with `aud: "staff"`;
   portal JWTs are rejected at the MCP boundary.)

2. **Edit `~/Library/Application Support/Claude/claude_desktop_config.json`**
   (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

   ```json
   {
     "mcpServers": {
       "gallium": {
         "transport": "sse",
         "url": "https://worker.gallium.local/mcp",
         "headers": {
           "Authorization": "Bearer <paste ga10_token>"
         }
       }
     }
   }
   ```

3. **Restart Claude Desktop.** The Gallium tools appear in the new chat
   tool list; ask "How many beneficiaries were added this month?" to
   smoke-test.

## Local development

The runtime expects the worker's standard env: `JWT_SECRET`, `DATABASE_URL`,
`REDIS_URL`, plus `OPENAI_API_KEY` for `ask_library_item`. Start the worker
with `pnpm --filter @ga10/worker dev` and curl the SSE endpoint:

```bash
TOKEN=$(grep ga10_token ~/.cookies)  # however you stored it
curl -N -H "Authorization: Bearer $TOKEN" http://localhost:4400/mcp
```

You should see the SSE `event: endpoint` frame announcing the
`/mcp/messages?sessionId=…` POST URL. From there, follow the MCP JSON-RPC
spec for `initialize` + `tools/list` + `tools/call`.

## Architecture

`mountMcpRuntime(app, opts)` registers the two HTTP routes. `opts` is a
small DI surface so the package stays free of provider SDKs:

| field                  | who provides it       | why                                       |
| ---------------------- | --------------------- | ----------------------------------------- |
| `prisma`, `redis`      | host process          | shared singletons                         |
| `logger`               | host process          | pino, with a `surface: mcp-runtime` child |
| `verifyAccessToken`    | host                  | audience-pinned to `staff` in the worker  |
| `enforce`              | host                  | Casbin enforce — same model as `apps/web` |
| `isCapabilityEnabled`  | host (optional)       | gates the SSE handshake on `ai.mcp-runtime` |
| `askLibrary`           | host (optional)       | wires the worker's embedding + LLM clients |

When `askLibrary` is not provided the `ask_library_item` tool returns a
plain "not configured" message instead of a stack trace — keeps a partial
deployment usable.
