# Reports module — reference & history

Long-form reference and historical reports for the **reports module**, moved here from the repo root to keep the root clean. These are *reference/archival* documents — the living, strategic docs live in [`../project-intelligence/`](../project-intelligence/) and the operational detail lives in the module `AGENTS.md` files.

| File | What it is |
|---|---|
| [`brief.md`](./brief.md) | The refined product brief / long-form spec for the reports module (the source-of-truth requirements, incl. §19 on AI document recognition). Reference, not a substitute for the code. |
| [`audit-2026-06.md`](./audit-2026-06.md) | Point-in-time audit of the module (2026-06). Historical. |
| [`remediation-2026-06.md`](./remediation-2026-06.md) | Remediation report for the P0/P1/P2 findings from the audit (2026-06). Historical. |

## Where the *current* reports docs live

- **Bounded context & vocabulary** → [`../project-intelligence/business-domain.md`](../project-intelligence/business-domain.md) § 9 Reports
- **Model → code mapping** → [`../project-intelligence/business-tech-bridge.md`](../project-intelligence/business-tech-bridge.md) (Report rows)
- **Stack rationale** (designer canvas, rasterize→vision, Claude/OpenAI vision chain) → [`../project-intelligence/technical-domain.md`](../project-intelligence/technical-domain.md)
- **Decisions** → [`../project-intelligence/decisions-log.md`](../project-intelligence/decisions-log.md) ADR-014/015/016
- **Operational detail** → `apps/web/src/server/reports/AGENTS.md` (server) and the designer components.
- **Implementation specs/plans** → [`../superpowers/specs/`](../superpowers/specs/) and [`../superpowers/plans/`](../superpowers/plans/) (document-import F0–F4).
