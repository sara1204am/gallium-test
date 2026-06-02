# Auditoría profunda — Módulo de Reportes Inteligente

**Repo:** gallium-10 · **Rama:** `feat/reports-development` · **Fecha:** 2026-06-01
**Brief de referencia:** `brief_modulo_reportes.refined.md` (27 secciones)
**Metodología:** Skill `superpowers:verification-before-completion` (evidencia antes que afirmaciones). 7 agentes de auditoría en paralelo por capa + segunda pasada de verificación directa de los hallazgos críticos + ejecución real de `typecheck`, `lint`, `test`.

---

## 0. Veredicto final

> # 🔴 NOT READY FOR PRODUCTION

**Cumplimiento del brief estimado: ~62%** (ponderado por sección funcional; muchas piezas están *presentes en código pero rotas o sin cablear end-to-end*).

El módulo es **grande y genuinamente sustancial** — editor canvas con dnd/resize/undo-redo, PKI con jerarquía de certificados correcta, suscripciones BullMQ repeatable, marketplace con máquina de estados, 951 tests unitarios verdes. Pero **no es apto para producción** por una combinación de bloqueantes que no son cosméticos:

- **No compila** (`tsc --noEmit` falla con 9 errores, 5 en el módulo de reportes) → `next build` no es confiable.
- **Fuga de datos cross-tenant** (PII de beneficiarios de todas las oficinas) vía datasources `prisma-query` sin row-level security.
- **Reportes públicos completamente inalcanzables** (el middleware no exime las rutas; redirige a `/login`).
- **Firma digital rota end-to-end** (el worker nunca persiste `signedAt`/`signerUserId`; el verificador siempre reporta "no firmado"; además el endpoint interno de firma queda bloqueado por el middleware).
- **El backend engine** —el que se selecciona precisamente para reportes largos/complejos— **renderiza solo la página 1 y 5 tipos de elemento**, y la generación DOCX en el worker lanza excepción.

---

## 1. Evidencia dura de verificación (comandos ejecutados)

| Comando | Resultado | Evidencia |
|---|---|---|
| `pnpm test` (vitest) | ✅ **951/951 pass** (104 files) | `_audit_test.txt` — `Tests 951 passed (951)`, EXIT=0 |
| `pnpm typecheck` (`tsc --noEmit`) | 🔴 **FALLA — 9 errores** | EXIT=1 (ver abajo) |
| `pnpm lint` (`biome check .`) | 🔴 **FALLA — 44 errores, 550 warnings** | EXIT=1, `Found 44 errors` |

### 1.1 Errores de TypeScript (bloquean build)
5 de 9 son del módulo de reportes:
```
src/app/api/reports/wizard/ai-suggest-columns/route.ts(43,7): TS2353 'temperature' no existe en LlmCompletionRequest
src/app/api/reports/wizard/ai-suggest-columns/route.ts(46,35): TS2345 LlmCompletionResult no asignable a string
src/components/reports/subscription/CronBuilder.tsx(335-336): TS2532 Object is possibly 'undefined' (×3)
src/components/reports/wizard/shared/CalcColumnDialog.tsx(181,17): TS2345 string|undefined no asignable a string
src/components/reports/wizard/shared/CalcColumnDialog.tsx(420,22): TS2345 ColumnInfo|undefined no asignable a ColumnInfo
```
(Los otros 4: `DeleteConfirmDialog.tsx`, `library-scan.queue.ts`, `library.service.ts` — fuera del módulo pero rompen el build igual.)

### 1.2 Lint (Biome) — 44 errores
Relevantes al módulo: `instrumentation.ts:35` `noConsole` (arranque del scheduler), `e2e/report-designer.spec.ts:504` variable `publishCalled` sin uso, múltiples `noNonNullAssertion` en `prisma/seed.ts` (incluye los datos de ejemplo). El resto, mayormente `seed.ts` y servicios ajenos.

### 1.3 Playwright (E2E) — test obsoleto del módulo legacy
`apps/web/e2e/report-designer.spec.ts` mockea rutas que **ya no existen** en el módulo reconstruido:
```
:92  '**/api/reports/definitions**'
:148 '**/api/reports/definitions/e2e-report-id/publish'
:195 '**/api/reports/definitions/e2e-report-id/pdf'
```
El módulo nuevo usa `/api/reports/templates`, `/api/reports/generate`, `/api/reports/v1/...`. **No hay ninguna suite Playwright para el módulo reconstruido.** Este spec es un residuo del borrado §26 que prueba un módulo eliminado (regresión de cobertura).

---

## 2. Cumplimiento por sección del brief

| § | Área | Veredicto | % |
|---|---|---|---|
| 2 | Stack y dependencias | ✅ Todas instaladas | 100% |
| 3 | Estructura de carpetas | ⚠️ falta `backend-engine.ts`; resto OK | 85% |
| 4 | Esquema Prisma | ⚠️ modelos OK; `isLocal`/`runAsService` muertos; sin campo verify-mode | 90% |
| 5 | Motor frontend/backend + selector | 🔴 selector incompleto; backend solo pág.1/5 tipos; docx worker lanza | 50% |
| 6 | Editor canvas | ⚠️ sólido pero fidelidad canvas↔PDF rota; groupBy/showTotals/theme faltan | 65% |
| 7 | Data builder / params / fórmulas | 🔴 whitelist OK; formula engine código muerto; transformer muerto; params no validados | 45% |
| 8 | PKI / firmas | 🔴 cripto correcta pero firma rota e2e; panel stub | 55% |
| 9 | API de invocación (hook/button/viewer) | ⚠️ ReportViewer sin modo `inline` | 80% |
| 10 | Report as API | ⚠️ endpoints presentes; storage roto; rate-limit parcial | 65% |
| 11 | Suscripciones | ⚠️ cron OK; webhook no entrega; `nextRunAt`/`runAsService` faltan | 60% |
| 12 | Broadcasting | ✅ sólido; SSE real | 85% |
| 13 | Reportes públicos | 🔴 **inalcanzables** (middleware); watermark falso; captcha/hiddenFields sin efecto | 25% |
| 14 | Casbin / RLS | 🔴 tuplas sembradas pero 6/8 sin enforcement; **RLS bypass** | 45% |
| 15 | Marketplace | ✅ máquina de estados + sync reales | 90% |
| 16 | Historial / log local | 🔴 online parcial (sin hash/firma/share/dup); local sin productor | 55% |
| 17 | Data Lineage | 🔴 ~25% de §17 (sólo binding) | 25% |
| 18 | Live Preview | ⚠️ falta dimming; real mode auto-fetch | 70% |
| 19 | IA Vision | 🔴 OpenAI directo + modelo hardcodeado; sin policy/log; sin rasterizado | 30% |
| 20 | Monitor de cola | ⚠️ jobs/throughput/error reales; faltan avg-time/workers/cache | 55% |
| 21 | Variables de entorno | ⚠️ casi todo cableado; `REPORT_CACHE_TTL` muerto | 85% |
| 22 | Seguridad | 🔴 sin eval server; SSRF débil; params no validados; CSRF off; XSS worker | 50% |
| 25 | Convenciones UI | ⚠️ mayormente OK; strings hardcodeados | 80% |
| 26 | Reconstrucción / no romper otros | ⚠️ legacy borrado; e2e obsoleto; 2 modelos de tipo | 75% |
| 27 | Reportes de ejemplo | ⚠️ existen pero `engine:auto`; constancia sin firma; ficha sin imagen; no públicos | 60% |

**Promedio ponderado de secciones funcionales ≈ 62%.**

---

## 3. Hallazgos priorizados

### 🔴 P0 — Bloqueantes de producción (corregir antes de cualquier release)

**P0-1 · Fuga de datos cross-tenant vía `prisma-query` (sin row-level security)**
`apps/web/src/server/reports/prisma-query.ts:83-114` — `executePrismaQuery(config, params)` **no recibe `userId` ni aplica filtro de oficina**. `datasource-resolver.ts:71-82` lo invoca sin contexto de usuario. Cualquier usuario que pueda crear/editar una plantilla puede añadir un datasource `prisma-query` sobre `beneficiary` (modelo permitido) con `where:{ softDelete:false }` y leer **PII de beneficiarios de todas las oficinas** — direcciones, comms, notificaciones. El módulo **no usa** `resolveOfficeScope`/`narrowOfficeScope` (0 referencias en `server/reports`). Viola §14.2 y §22. *Es el hallazgo más grave.*

**P0-2 · No compila** (`tsc --noEmit` EXIT=1). 5 errores en reportes (ver §1.1). `next build` falla o es no determinístico. Brief §26 exige `pnpm typecheck` limpio.

**P0-3 · Reportes públicos completamente inalcanzables**
`apps/web/middleware.ts:16-41` — `PUBLIC_PATHS` incluye `/verify` pero **no** `/public-reports`, `/api/reports/generate/public`, ni `/api/reports/download/public`. El matcher (`:133`) cubre esas rutas → visitante anónimo es redirigido a `/login` (`:128`) y el POST público devuelve 401. Toda la feature §13 está muerta. Además: watermark falso (`PublicReportViewer.tsx:83-87` solo muestra un banner; el PDF nunca se marca), `requireCaptcha` y `hiddenFields` declarados pero sin efecto, y usa el **frontend engine** (no backend + cuenta de servicio como exige §13.2).

**P0-4 · Firma digital rota end-to-end**
- El worker nunca escribe `signedAt`/`signerUserId` tras firmar (`apps/worker/src/jobs/report-generate.job.ts:249-257` solo escribe `status/filePath/fileSize/hash`).
- El verificador exige `signedAt` (`apps/web/src/server/reports/pki/verifier.ts:31`: si `!report.signedAt` → "Document is not digitally signed"). **Todo documento firmado se reporta como no firmado.**
- El endpoint interno de firma **no está en `PUBLIC_PATHS`**; el worker lo llama server-to-server solo con `x-internal-secret` y sin cookie (`report-generate.job.ts:223-233`) → el middleware devuelve 401 antes de que corra el route. La firma falla en cualquier deploy normal. Viola §8.4.

**P0-5 · Backend engine renderiza solo la página 1 y 5 tipos de elemento**
`apps/worker/src/jobs/report-generate.job.ts` — `canvasToHtml` renderiza solo `canvas.pages[0]` (:126) y cubre solo text/page-number/image/shape/table (:97-122); chart/qr/barcode/signature/conditional/subreport → `''`. El backend engine se selecciona justo para `pageCount>5` / charts complejos → **descarta todas las páginas salvo la primera y deja los charts en blanco**. `output==='docx'` lanza `'DOCX generation in worker not yet implemented'` (:189). No existe `backend-engine.ts`; la lógica está duplicada/divergente en el worker con un `CanvasState` "simplificado" (:22-51).

**P0-6 · `buildParamsValidator` no se aplica en los endpoints de generación reales**
`apps/web/src/server/reports/params-validator.ts` está bien implementado pero **solo se invoca en `v1/[slug]/preview/route.ts:40`** (un preview cosmético). `generate/route.ts` y `generate/public` aceptan `params: z.record(z.unknown())` sin validar contra los `ParameterDef` de la plantilla. Viola §22.2 (validación obligatoria en todos los endpoints) y la regla `security.md` (Zod `.strict()` en todo input).

**P0-7 · Persistencia de archivo rota en Report-as-API y generación pública**
`v1/[slug]/route.ts:88` y `generate/public/route.ts:112` llaman `storage.presign(s3Key,'put',...)` y **descartan el resultado — nunca suben el buffer** con `storage.put()`, pero escriben `filePath: s3Key` en la BD. El stream inline funciona, pero cualquier `/download` posterior apunta a un objeto S3 inexistente → 404. (Contraste: `generate/route.ts:112` sí llama `storage.put`.)

### 🟠 P1 — Alta prioridad

**P1-1 · SSRF débil y bypassable** (`datasource-resolver.ts:7-14`): validación por regex sobre el string crudo, no sobre host parseado. No cubre `[::1]`, `0.0.0.0`, IP decimal/octal/hex, ni DNS rebinding; `fetch` sigue redirects (sin `redirect:'manual'`). El endpoint del wizard `rest-fetch/route.ts:18-41` **desactiva la validación fuera de producción**. Viola §22.1.

**P1-2 · IA Vision viola el mandato del brief** (`apps/web/src/server/reports/ai/template-recognizer.ts`): importa `OpenAI` directo y llama `model:'gpt-4o'` hardcodeado (:21). No usa `provider policy` (§19 lo exige explícitamente), no registra en `ai_prompt_log`, y no rasteriza PDF/DOCX (envía bytes de PDF con MIME `image/png` falso; DOCX ni siquiera está en `ALLOWED_MIME`).

**P1-3 · Casbin: 6 de 8 tuplas sembradas no se aplican**. Las 8 tuplas existen verbatim en `seed.ts:89-96` ✅, pero solo `report:marketplace` y `report:publish` se enforce en la capa de servicio. `report:schedule` (subscriptions sin ACL), `report:apikey`/`datasource:*` (usan `withAuth({roles:['role:admin']})` coarse en vez de `enforce`), `report:broadcast`/`report:public`/`report:pki` (solo aparecen en docs). Además checks ad-hoc en route (`templates/[id]/route.ts:30`, `publish/route.ts:28`) que el brief §14.1 prohíbe. **Inconsistencia de claim:** `download/[jobId]/route.ts:28` usa `role:admin` (prefijado) y `templates/[id]/route.ts:30` usa `admin` (sin prefijo) — bug de autorización latente.

**P1-4 · Suscripciones por webhook no entregan nada**. `report-subscription.job.ts:154-170` solo tiene rama de email; lee `webhookUrl` pero no hay rama webhook. El wizard ofrece "Webhook" (`SubscriptionWizard.tsx:39`) y el schema lo acepta → seleccionarlo genera el reporte y **no envía nada, sin error**. Además `runAsService` (§4.3) **nunca se lee** (columna muerta), `nextRunAt` **nunca se escribe** (el `AGENTS.md` anuncia un calculador que no existe), y el estado `skipped` nunca se produce. Los módulos `delivery/email.ts` y `delivery/webhook.ts` son **código muerto** (0 importadores); los workers reimplementan delivery inline y el webhook del broadcast va **sin firmar HMAC** (la versión firmada es la muerta).

**P1-5 · Motor de fórmulas es código muerto + `transformer[]` desconectado**. `formula/engine.ts` no tiene importadores fuera de sí mismo; el render PDF no lo llama. Falta el tipo `FormulaResult{value,error?}` (lanza en vez de devolver error). El `TransformEditor.tsx` captura pasos que no existen en el tipo `Datasource` guardado ni se ejecutan. Las variables de sistema (`currentUser`, `reportId`, `reportHash`, `verifyUrl`) se inyectan como **defaults vacíos** en la ruta `generate` real (`generate/route.ts:69` no pasa `sys`). Viola §7.2/§7.3.

**P1-6 · `new Function` sobre expresión de usuario en cliente**. `CalcColumnDialog.tsx:202` — `new Function('"use strict"; return (${sanitized});')` con guarda regex permisiva y bypassable (`\w`, `constructor`, métodos). Self-XSS en la pestaña del autor; existe un parser AST en `packages/shared/src/dsl/parser.ts` que debería usarse. Viola §22.1.

**P1-7 · `isLocal` (historial local) sin productor**. La UI maneja el flag (`GeneratedReportList.tsx:127,143`) pero **ningún `create` setea `isLocal:true`** en todo `apps/`. Feature §16.2 muerta. En historial online faltan: mostrar hash sha256, estado de firma (`signedAt` se selecciona pero nunca se renderiza), y acciones share / duplicar-parámetros / ver (§16.1).

**P1-8 · CSRF desactivado en mutaciones autenticadas**. `wizard/finish/route.ts:54` (crea registro en BD), `datasources/preview/route.ts:62`, `queries/route.ts:13` usan `csrf:false`. Viola `auth-acl.md` (CSRF obligatorio en POST/PUT/PATCH/DELETE).

**P1-9 · `selectEngine` ignora 2 de 5 reglas del brief**. `engine-selector.ts:14-27` no usa `hasComplexCharts` (declarado pero ausente del `if`) y ningún caller calcula/pasa `dataRowCount` (la regla `>500` está muerta). Viola §5.

### 🟡 P2 — Media prioridad (calidad / completitud)

- **XSS en render backend/preview**: el worker interpola bindings/URLs crudos en HTML antes de Puppeteer (`report-generate.job.ts:100,103,115`); `v1/[slug]/preview/route.ts:55,72-73` interpola params crudos (XSS reflejado). Sin `dompurify` (regla `security.md`).
- **Fidelidad canvas ↔ PDF** (§5.1/§6): barcode PDF es texto en caja (`frontend-engine.ts:488-494`), signature PDF hardcodea "Firma digital" (:206-216), page-number ignora prefix/suffix (:197-204), conditional PDF **ignora la condición** y siempre renderiza hijos (:229-234), qr/image/text con `{{tokens}}` dinámicos no se resuelven en PDF.
- **Tabla** (§6.2): `groupBy` ausente, `showTotals` es un stub sin suma real (`TableElement.tsx:113-121`), `theme` declarado pero 0 referencias en `designer/`, page-size custom ausente.
- **Data Lineage** (§17): solo agrupa por `binding.split('.')[0]`; no traza datasource config, ni `formula→transform`, ni `format→display`; `health:'ok'` hardcodeado. ~25%.
- **Live Preview** (§18): falta el "dimming" (opacidad reducida en no-seleccionados); el borde amarillo sí está. Real mode auto-fetchea prisma-query al cambiar de modo (debería ser manual).
- **PKI panel** (§8): `init` es stub (`admin/pki/init/route.ts` solo lee env y dice "corré el CLI"); issue/revoke de certs **no cableados en UI**; sin endpoint/descarga de CRL; bug de casing `c.type === 'ROOT_CA'` vs `'root-ca'` (`page.tsx:20`) → el panel **siempre** muestra "no inicializado". `/api/reports/verify/[hash]/route.ts` devuelve **501** (stub). Falta config por-plantilla "preview vs solo confirmar" (§8.5). PKCS12 usa 3DES (legacy).
- **Monitor de cola** (§20): faltan tiempo promedio por tipo, workers activos + progreso del job actual, y ratio cache hit/miss (no hay cache → métrica imposible). Las métricas presentes (jobs por estado, throughput 24h, error rate) son **reales**, no falseadas.
- **Caché de reportes** (§21/§23): `REPORT_CACHE_TTL` solo en `.env.example`; 0 lecturas en código. No hay caching de outputs.
- **ReportViewer** sin modo `inline` (`ReportViewer.tsx:17` solo `modal|panel`) — §9.3.
- **Reportes de ejemplo** (§27): los 3 existen (`seed.ts:1076-1110`) pero todos `engine:'auto'`; **constancia sin `requiresSignature`** (nunca aparece en `seed.ts`) → nunca va al backend/PKI, su QR apunta a un `verify` estático sin hash; ficha usa `shape` de color en vez de un elemento `image`; ninguno tiene `publicConfig`/`isPublic`. Las queries office-scoped (`beneficiary-detail.ts`/`beneficiary-list.ts`) sí son correctas. `<ReportButton>` **sí** está en las páginas de beneficiario (detalle y listado) ✅.
- **Undo/Redo contaminado**: `SET_SELECTION`/`SET_BOUNDING_BOX_SELECTION` hacen `pushHistory` (`useReportCanvas.ts:408-423`) → un Ctrl+Z suele revertir selección, no la edición. `LayersPanel` sin drag-to-reorder. Context-menu "Seleccionar todo" **deselecciona** (`CanvasContextMenu.tsx:200`). `ImageElement` drop-upload no persiste (`:30-31` "for now, update local state visually"). Acciones de grupo/align/z-order no operan sobre header/footer (no-op silencioso).
- **i18n**: strings hardcodeados en `TemplatesTable.tsx` (`alert("No se pudo…")` :69, confirm `"¿Eliminár…"` :135 con typo, `"Eliminar"/"Cancelar"`). Viola CLAUDE.md.
- **Dos modelos de canvas en `@ga10/shared`**: `report-canvas.ts` (bands/variables, huérfano) vs `reports.ts` (el real). Footgun.
- **Rate limit público bypassable**: `getClientIp` confía en el primer hop de `x-forwarded-for` (`generate/public/route.ts:42-48`) → spoofable (el límite global mitiga parcialmente).

### Inventario de stubs / TODO / código muerto
| Archivo:línea | Tipo | Detalle |
|---|---|---|
| `report-generate.job.ts:189` | stub | "DOCX generation in worker not yet implemented" |
| `report-generate.job.ts:126` | stub | solo renderiza `pages[0]` |
| `report-generate.job.ts:132` | dead | `bodyBg = ... ? '' : ''` ambas ramas vacías |
| `api/reports/verify/[hash]/route.ts` | stub | GET/POST → 501 |
| `admin/pki/init/route.ts` | stub | no inicializa; solo lee env |
| `formula/engine.ts` | dead | 0 importadores externos |
| `delivery/email.ts`, `delivery/webhook.ts` | dead | 0 importadores |
| `scheduler/date-params.ts` | dead | duplicado del worker, no se ejecuta |
| `scheduler/broadcaster.ts:51-82` | dead | `updateBroadcastProgress` nunca llamado |
| `shared/types/report-canvas.ts` | dead | modelo huérfano |
| `e2e/report-designer.spec.ts` | obsoleto | mockea rutas legacy borradas |
| `isLocal` / `runAsService` / `nextRunAt` | dead | columnas nunca escritas |
| `REPORT_CACHE_TTL` | dead | env nunca leída |
| `ChartElement.tsx:22-24` | mock | `MOCK_LABELS/MOCK_DATA` fallback |
| `DataLineagePanel.tsx:37` | hardcoded | `health:'ok'` siempre |

---

## 4. Lo que SÍ está bien (para balancear)

- **951/951 tests unitarios pasan.** Hay tests reales para resolve-recipients, param-controls, preview-request, entity-sources, recipient-binding, publish route.
- **PKI cripto correcta**: jerarquía Root 4096/10y → Intermediate 2048/5y → User 2048/1y; **el workaround crítico de node-forge** (`crypto.createPrivateKey()` nativo en vez de `forge.pki.decryptRsaPrivateKey()`) está bien implementado (`root-ca.ts:17-24`, `intermediate-ca.ts:14-19`); claves cifradas AES-256; **sin fugas** de clave/passphrase en logs ni respuestas.
- **Suscripciones**: BullMQ repeatable cron correcto (no node-cron); ambos workers registrados (`apps/worker/src/index.ts:35-36`); scheduler arranca en `instrumentation.ts:34-35`; 8 expresiones de fecha dinámica con `date-fns-tz`.
- **Broadcasting**: merge de params por destinatario, conteo atómico, SSE **real** vía Redis pub/sub (`broadcasting/[id]/progress/route.ts` ↔ `report-broadcast.job.ts:164`), CSV import.
- **Marketplace**: máquina de estados borrador→en_revisión→publicada→deprecada **enforced** con `ConflictError`; import = copia independiente; sync/ignore reales; flujo de reconfiguración de datasources.
- **Queries internas whitelisted** office-scoped correctas y no bypassables por params.
- **Rate limiting** coincide exacto con §22.3 (generate 60/h, broadcast 5/h, público 10/IP/h+global, IA 10/h).
- **API Keys**: bcrypt cost 12, solo hash+prefix, full key una vez, rate-limit por key.
- **Editor canvas**: dnd-kit, 8 handles de resize, multi-selección + marquee, zoom, reglas, smart guides, atajos de teclado, undo/redo con `MAX_HISTORY=50`.
- **Casbin**: las 8 tuplas nuevas sembradas verbatim.
- **ENV PKI** y la mayoría de variables cableadas.

---

## 5. Plan de remediación

### Fase A — Bloqueantes P0 (obligatorio antes de producción)
1. **RLS en `prisma-query`** (P0-1): pasar contexto de usuario a `executePrismaQuery` y aplicar `officeId IN resolveOfficeScope(...)` para modelos office-scoped, con bypass solo admin. Tests de aislamiento cross-tenant.
2. **Arreglar `tsc`** (P0-2): los 5 errores de reportes (+ los 4 ajenos que rompen build). Añadir `pnpm typecheck` a CI como gate.
3. **Reportes públicos** (P0-3): añadir `/public-reports`, `/api/reports/generate/public`, `/api/reports/download/public` a `PUBLIC_PATHS`; implementar watermark real en el engine, captcha y `hiddenFields`; usar backend engine + cuenta de servicio.
4. **Firma e2e** (P0-4): el worker debe persistir `signedAt`/`signerUserId`; exponer `/api/reports/internal/sign` al worker (whitelist o bypass de middleware server-to-server); unificar el hash.
5. **Backend engine** (P0-5): renderizar **todas** las páginas y los 10 tipos; implementar DOCX en worker o enrutar correctamente; idealmente extraer un `backend-engine.ts` compartido en vez de duplicar tipos.
6. **Validación de params** (P0-6): cablear `buildParamsValidator` en `generate` y `generate/public`.
7. **Storage** (P0-7): `storage.put(buffer)` antes de escribir `filePath` en `v1/[slug]` y `generate/public`.

### Fase B — Alta prioridad P1
8. SSRF: validar por host/IP resuelta, bloquear IPv6/`0.0.0.0`/IP numérica, `redirect:'manual'`; no condicionar a `NODE_ENV`.
9. IA Vision: enrutar por `provider policy`, log a `ai_prompt_log`, rasterizar PDF/DOCX a PNG.
10. Casbin: aplicar las 6 tuplas faltantes en la capa de servicio; eliminar checks ad-hoc en route; unificar formato de claim de rol.
11. Delivery webhook en suscripciones; firmar HMAC; eliminar/cablear `delivery/*` y `date-params.ts`; implementar `runAsService`, `nextRunAt`, estado `skipped`.
12. Cablear el motor de fórmulas y el pipeline `transformer[]` al render real; inyectar variables de sistema reales; tipo `FormulaResult`.
13. Reemplazar `new Function` en `CalcColumnDialog` por el parser AST DSL.
14. Productor de `isLocal=true`; mostrar hash/firma/acciones en historial.
15. CSRF en mutaciones autenticadas.
16. `selectEngine`: incluir `hasComplexCharts` y proveer `dataRowCount`.

### Fase C — P2 (calidad y paridad con el brief)
17. Sanitizar HTML (worker + preview) con dompurify.
18. Paridad canvas↔PDF (barcode/signature/page-number/conditional/qr/image/tokens); `groupBy`, `showTotals` real, `theme`, page-size custom.
19. Completar Data Lineage (§17), dimming en Live Preview (§18), PKI panel (init/issue/revoke/CRL + bug de casing), monitor (avg-time/workers/cache), caché de reportes, ReportViewer `inline`.
20. Corregir reportes de ejemplo (engines correctos, `requiresSignature` en constancia, `image` en ficha).
21. **Tests Playwright para el módulo reconstruido** (no existen); borrar el spec legacy.
22. i18n de strings hardcodeados; consolidar los dos modelos de canvas; limpiar lint (44 errores).

---

## 6. Conclusión

El módulo está en un estado de **"andamiaje muy avanzado con cableado incompleto"**: la superficie (páginas, componentes, endpoints, modelos, tests unitarios) está construida y es de buena calidad en varias áreas (PKI cripto, suscripciones, broadcasting, marketplace), pero **los flujos críticos no están cerrados end-to-end** y hay **dos defectos de seguridad serios** (fuga cross-tenant por falta de RLS en `prisma-query`, y SSRF débil). Sumado a que **no compila**, **reportes públicos están inalcanzables** y **la firma digital está rota e2e**, el veredicto es inequívoco.

> ## 🔴 NOT READY FOR PRODUCTION
>
> Cumplimiento del brief ≈ **62%**. Recomendación: completar la **Fase A (P0)** y al menos P1-1/P1-3/P1-4 de la Fase B, re-auditar, y exigir `typecheck` + `lint` + una suite Playwright nueva en verde como gate de release.

---

*Auditoría generada con el skill `superpowers:verification-before-completion`. Evidencia: 7 agentes de auditoría por capa + segunda pasada de verificación directa + ejecución real de `pnpm typecheck` / `pnpm lint` / `pnpm test`. Archivos de salida: `_audit_typecheck.txt`, `_audit_lint.txt`, `_audit_test.txt`.*
