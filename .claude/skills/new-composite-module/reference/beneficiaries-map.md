# beneficiaries → composite-module manifest

What `clone-composite-module.mjs` clones, what it generates, and what stays a
guided step. Token swaps applied to every cloned path + file body (plural before
singular): `Beneficiaries→<Plural>`, `beneficiaries→<plural>`, `Beneficiary→<Name>`,
`beneficiary→<name>`. (Compound names ride along for free: `beneficiary_note` →
`<name>_note`, `findBeneficiaryById` → `find<Name>ById`, `beneficiary:*` →
`<name>:*`.)

## A. Cloned by token-replace (parent module — generator writes these)

| Source (under `apps/web/src/`) | Target |
| --- | --- |
| `app/(dashboard)/beneficiaries/**` | `app/(dashboard)/<plural>/**` (list, `_browser-schema`, `[id]/page.tsx`, `tabs/*`, `notes/*`, `[id]/edit`, `new`) |
| `app/(dashboard)/@modal/(.)beneficiaries/**` | `app/(dashboard)/@modal/(.)<plural>/**` |
| `app/api/beneficiaries/**` | `app/api/<plural>/**` (route, `[id]`, `restore`, `bulk`, `notes/*`, `forms/*`, `alerts`, `history`) |
| `app/api/admin/beneficiaries/**` | `app/api/admin/<plural>/**` (portal account/invitation) |
| `components/beneficiaries/**` | `components/<plural>/**` (`<Name>Avatar`, `StatusBadge`, `TagChip`, `<Name>FormEngine`, `use<Name>Catalogs`, `<name>-form-schema`) |
| `server/repositories/beneficiary.repository.ts` | `server/repositories/<name>.repository.ts` |
| `server/repositories/beneficiary-note.repository.ts` | `server/repositories/<name>-note.repository.ts` |
| `server/services/beneficiary.service.ts` + `-note/-history/-alert/-form/-form-response` | `server/services/<name>.service.ts` + same suffixes |
| `server/http/schemas/beneficiary.ts` + `-note`/`-form` | `server/http/schemas/<name>.ts` + suffixes |
| `server/queues/embed-beneficiary.queue.ts` | `server/queues/embed-<name>.queue.ts` |
| `lib/api/beneficiary.ts`, `lib/api/beneficiary-detail.ts` | `lib/api/<name>.ts`, `lib/api/<name>-detail.ts` |

`--skip-tests` omits the `*.test.ts(x)` files in those trees. Cloned tests
reference beneficiary seed fixtures — expect to update or delete them.

## B. Generated for the CHILD entity (from `_templates/child-*`)

| Template | Target |
| --- | --- |
| `child-schema.template.ts` | `server/http/schemas/<name>-<child>.ts` |
| `child-repository.template.ts` | `server/repositories/<name>-<child>.repository.ts` |
| `child-service.template.ts` | `server/services/<name>-<child>.service.ts` |
| `child-route.template.ts` (split on `@@@FILE`) | `app/api/<plural>/[id]/<kebab>/route.ts` + `.../[<idParam>]/route.ts` |
| `child-detail-tab.template.tsx` | `app/(dashboard)/<plural>/[id]/tabs/<Child>sTab.tsx` |
| `child-model.prisma.template` | hand-applied in Step 2 (NOT auto-written — schema.prisma is shared) |

## C. NOT cloned — guided wiring (skill Steps 2–7)

| Concern | Where |
| --- | --- |
| Parent + child Prisma models | `apps/web/prisma/schema.prisma` + `pnpm db:migrate` |
| Child tab registration | `app/(dashboard)/<plural>/[id]/page.tsx` tab array |
| Navigation (×3) | `components/AppShell/index.tsx`, `components/CommandPalette/navigation-items.ts`, `server/ai/tools/navigation.tools.ts` |
| Translations | `apps/web/messages/en.json` + `pnpm i18n:sync` |
| Casbin policies | casbin seed (`<parent>:*`, `<child>:*`) |
| Audit timeline | add child to `AUDITED_MODELS` (optional) |
| Orchestration registry | `pnpm orchestration:generate` |

## Why this split

Token-replace is safe inside the self-contained beneficiaries files (every
`beneficiary` token there IS the entity; other entities — office, dms, alert,
form_definition, user — keep their names). It is NOT safe in shared files
(`schema.prisma`, nav arrays, message catalogs, seeds) where a blind swap would
corrupt unrelated content — hence those are deliberate manual edits.
