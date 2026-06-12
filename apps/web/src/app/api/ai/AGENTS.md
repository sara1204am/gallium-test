# AGENTS.md — apps/web/src/app/api/ai

Generic AI capabilities (field suggestions, translation, anomaly detection, the agent, DataBrowser AI, office/catalog AI). Every route is wrapped with `withAuth` (staff session). Most are `POST` action endpoints.

## Routes

| Method | Path | Service |
|---|---|---|
| GET, POST | `/api/ai/agent` | `ai-agent.service` |
| POST | `/api/ai/anomaly-detect` | `ai-anomaly.service` |
| POST | `/api/ai/ask-document` | `ai-ask-document.service` |
| GET | `/api/ai/capabilities` | `@/server/ai/capabilities` (`getAICapabilities`) |
| POST | `/api/ai/catalog-sort-items` | `catalog-ai.service` |
| POST | `/api/ai/catalog-suggest-items` | `catalog-ai.service` |
| POST | `/api/ai/catalog-suggest` | `catalog-ai.service` |
| POST | `/api/ai/catalog-translate` | `catalog-ai.service` |
| POST | `/api/ai/contextual-help` | `ai-contextual-help.service` |
| POST | `/api/ai/explain` | `ai.service` |
| POST | `/api/ai/office-gps` | `office-ai.service` |
| POST | `/api/ai/office-standardize-address` | `office-ai.service` |
| GET, PUT | `/api/ai/settings` | `ai-budget.service` |
| POST | `/api/ai/suggest` | `ai.service` |
| POST | `/api/ai/translate` | `ai.service` |
| POST | `/api/ai/voice-fill` | `ai-voice-fill.service` |

### DataBrowser AI (`/api/ai/databrowser/*`)

All `POST`, all `withAuth`. Backed by `ai-databrowser.service` (and `databrowser-stats.service` / `catalog.service` for stats-driven routes).

| Path | Purpose |
|---|---|
| `anomaly` | Flag anomalous rows |
| `columns` | Suggest columns to show |
| `empty-state-suggest` | Suggest actions for empty result sets |
| `explain-row` | Explain a single row |
| `filter-extend` | Extend an existing filter |
| `filter-suggestions` | Suggest filters |
| `nl-filter` | Natural-language → structured filter |
| `presets` | Suggest saved presets |
| `quality` | Data-quality assessment |
| `sort` | Suggest sort order |
| `summary` | Summarize the current result set |

## Notes

- AI rate limiting is enforced via the `aiPerUser` limiter in `@/server/auth/rate-limit.ts`.
- Add new AI capabilities with the `add-ai-capability` skill.
