# AGENTS.md — apps/web/src/server/ai

**SERVER-ONLY** — never imported from a `'use client'` file. The AI key
(`AI_KEY`) must never reach the browser.

> The shared LLM substrate. Every server-side AI call flows through `client.ts`;
> domain logic (prompts, surfaces) lives in `../services/*` and calls back into
> here. Provider-agnostic over an OpenAI-compatible endpoint.

## Critical files

- `client.ts` — provider-agnostic client. `llm()` / `agentLlm()` singletons
  speak the OpenAI-compatible API against `AI_BASE_URL` + `AI_KEY` + `AI_MODEL`.
  Surfaces `complete` / `stream` / `agentComplete` (tool-use). Swapping
  model/provider is three env vars, no code change.
- `env.ts` — Zod-validated `aiEnv` (`AI_BASE_URL`, `AI_KEY`, `AI_MODEL`,
  timeouts, token caps) + `hasAiKey()`.
- `embedding.ts` — `embed` / `embedBatch` / `fmtVector` (pgvector literal).
- `semantic-cache.ts` — Redis-backed cosine-similarity response cache
  (`semanticCacheLookup` / `semanticCacheStore`, 0.95 threshold).
- `capabilities.ts` — `getAICapabilities` / `isCapabilityEnabled` — the on/off
  gate per AI feature. Reads via `repositories/office-ai-settings.repository`
  (`listAiSettings`), which joins the `ai_capability` definitions with the
  per-office `office_ai_settings` toggles.
- `reports-ai-cache.ts` — two-layer (exact Redis + semantic) cache for
  idempotent NL→output report-AI calls; on miss runs `llm()` and populates both.
- `user-settings.ts` — per-user BYO settings DTO; the API key is write-only
  (encrypted at rest, never returned — only `hasApiKey`).
- `tool-registry.ts` — `toolRegistry` (search + execute over nav/agent tools;
  irreversible agent tools require confirmation).
- `langfuse.ts` — `getLangfuse()` optional tracing client (null when unset).

## Subdirectories

- `prompts/` — one prompt-builder module per surface (`fe-*`, `databrowser-*`,
  `fb-v3*`, `consent-*`, `forge-extract`, `report-*`, …). Pure string builders;
  no LLM call, no PII.
- `providers/` — `ollama.ts` (`OllamaClient`) + `policy.ts`
  (`PROVIDER_POLICY` / `getClientForTask` per-task routing table).
- `tools/` — `navigation.tools.ts` (`NAVIGATION_TOOLS`) + `agent-tools.ts`
  (re-exports `AGENT_TOOLS` from `@ga10/shared`).
- `eval/` — JSON golden-case fixtures per surface (`fe-analyze`,
  `fe-translate-text`, `report-designer`, …). Data only, no code.

## Talks to

External LLM endpoint (OpenAI-compatible), optional Ollama, optional Langfuse;
Redis (semantic cache); Postgres via the capability repository.

## Read first

- `.claude/rules/ai-service.md`
