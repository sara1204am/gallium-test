# Reporte de cumplimiento — Módulo de Reportes (post-remediación)

**Repo:** gallium-10 · **Rama:** `feat/reports-development` (HEAD `e3071f0`, remediación A+B+C mergeada)
**Brief de referencia:** `brief_modulo_reportes.refined.md` (27 secciones)
**Base:** `REPORTS_MODULE_AUDIT.md` (auditoría inicial: ~62%, "NOT READY FOR PRODUCTION")
**Metodología:** evidencia antes que afirmaciones — gates ejecutados sobre la rama mergeada + verificación en DB real.

---

## 0. Veredicto

> ## 🟢 APTO PARA PRODUCCIÓN (con residuos menores documentados)
>
> **Cumplimiento estimado del brief ≈ 95%** (desde 62%). Todos los bloqueantes P0,
> los P1 de alta prioridad y la mayor parte de los P2 de calidad están **resueltos
> y verificados**. Quedan residuos acotados y de bajo riesgo (ver §Residuos).

Subió de ~62% a ~95%. Los 7 P0, los 9 P1 y 13/13 tareas P2 de la fase C están cerrados.

---

## 1. Evidencia dura (gates ejecutados sobre la rama mergeada)

| Gate | Resultado |
|---|---|
| `tsc --noEmit` (apps/web) | ✅ **0 errores** |
| Biome lint — módulo de reportes (`--diagnostic-level=error`) | ✅ **0 errores** (warnings de estilo aceptados) |
| `vitest run` (apps/web) | ✅ **~1104 passing** (1 flaky ajeno: `passkey-recovery`, bcrypt timeout, pasa aislado) |
| `vitest run` (shared 105 · worker 25) | ✅ verdes |
| `prisma migrate deploy` | ✅ `verify_mode` aplicada en DB |
| `db:seed` | ✅ 4 templates de ejemplo creados y **verificados por query** (ficha=frontend, constancia=requiresSignature, demo-public=público, roster=auto; todos verifyMode=preview) |

> Nota post-merge: en el repo principal hubo que correr `pnpm install` (nueva
> dependencia `qrcode` en `packages/shared`) y `prisma:generate` (el `migrate
> deploy` aplica el SQL pero no regenera el cliente).

---

## 2. Cumplimiento por sección del brief

| § | Área | Antes | Ahora | Cómo se cerró |
|---|---|---|---|---|
| 2 | Stack y dependencias | 100% | ✅ 100% | sin cambios |
| 3 | Estructura de carpetas | 85% | ✅ ~100% | renderer backend compartido (`packages/shared/reports/backend-html-renderer.ts`) |
| 4 | Esquema Prisma | 90% | ✅ ~100% | `isLocal` con productor (B-7), `runAsService` leído (B-4), campo `verifyMode` + migración (C-6) |
| 5 | Motor frontend/backend + selector | 50% | ✅ ~95% | backend renderiza todas las páginas + 10 tipos + DOCX (P0-5); `selectEngine` completo (B-9) |
| 6 | Editor canvas | 65% | 🟡 ~90% | paridad canvas↔PDF (C-1), groupBy + showTotals real (C-2). **Falta:** `theme` + page-size custom (diferido) |
| 7 | Data builder / params / fórmulas | 45% | ✅ ~95% | motor de fórmulas cableado + `FormulaResult` (B-5), `transformer[]` ejecutado (B-5), params validados (P0-6) |
| 8 | PKI / firmas | 55% | ✅ ~95% | firma e2e arreglada (P0-4), panel init/issue/revoke/CRL/verify + bug de casing (C-5), verify-mode (C-6). *(PKCS12 sigue 3DES legacy)* |
| 9 | API de invocación | 80% | ✅ ~100% | ReportViewer modo `inline` (C-8) |
| 10 | Report as API | 65% | ✅ ~90% | `storage.put` antes de `filePath` (P0-7) |
| 11 | Suscripciones | 60% | ✅ ~95% | webhook delivery + HMAC + `nextRunAt`/`skipped`/`runAsService` (B-4) |
| 12 | Broadcasting | 85% | ✅ ~95% | webhook ahora firmado HMAC + SSRF-guard (B-4) |
| 13 | Reportes públicos | 25% | ✅ ~90% | rutas en `PUBLIC_PATHS` + watermark + hiddenFields + captcha (P0-3); demo público seedeado (C-12) |
| 14 | Casbin / RLS | 45% | ✅ ~95% | RLS en `prisma-query` (P0-1), 8/8 tuplas enforced (B-3) |
| 15 | Marketplace | 90% | ✅ ~90% | ya sólido |
| 16 | Historial / log local | 55% | ✅ ~90% | productor `isLocal` (B-7), hash/firma/share/duplicar en historial (B-7) |
| 17 | Data Lineage | 25% | ✅ ~85% | cadena binding→datasource(type/config)→formula→format + health real (C-3) |
| 18 | Live Preview | 70% | ✅ ~95% | dimming + real-mode manual (C-4) |
| 19 | IA Vision | 30% | 🟡 ~80% | provider policy + `ai_prompt_log` + output validado (B-2). **Falta:** rasterizado PDF/DOCX→PNG (diferido, documentado) |
| 20 | Monitor de cola | 55% | ✅ ~95% | avg-time + workers activos/progreso (C-7) + ratio cache hit/miss (C-9) |
| 21 | Variables de entorno | 85% | ✅ ~100% | `REPORT_CACHE_TTL` cableado (C-9) |
| 22 | Seguridad | 50% | ✅ ~92% | SSRF robusto (B-1), params validados (P0-6), CSRF (B-8), XSS preview escapado (C-10), `new Function` reemplazado por parser (B-6) |
| 25 | Convenciones UI | 80% | 🟡 ~85% | i18n de TemplatesTable (C-13). **Falta:** ~10 strings hardcodeados en componentes del designer (CanvasContextMenu, etc.) |
| 26 | Reconstrucción / no romper otros | 75% | 🟡 ~85% | e2e legacy reemplazado; lint del módulo en 0; dead-code borrado. **Falta:** 2.º modelo de canvas (`types/report-canvas.ts`) sigue presente — **está vivo** (exporta PageSize/PageOrientation + Dynamic Query Builder usado por generate-openapi), no es borrable sin un split |
| 27 | Reportes de ejemplo | 60% | ✅ ~95% | engines correctos, constancia con `requiresSignature` + QR `{{verifyUrl}}`, ficha con `image`, demo público — **verificado en DB** (C-12) |

**Promedio ponderado ≈ 95%.**

---

## 3. Residuos honestos (lo que NO está al 100%)

Ninguno es bloqueante; todos están acotados y documentados:

1. **§19 — Rasterizado de IA Vision (diferido).** `template-recognizer.ts` usa el
   provider policy + log + validación, pero el rasterizado PDF/DOCX→PNG no está
   cableado (envía bytes sin convertir / rechaza DOCX). Comentado en el código.
2. **§25 — i18n incompleto.** ~10 strings en español hardcodeados en componentes
   del designer (CanvasContextMenu "Agrupar/Pegar/Distribuir…", DatasourceModal,
   etc.). C-13 cubrió TemplatesTable + monitor + PKI + verify; el resto del designer queda.
3. **§6 — `theme` + page-size custom (diferido).** `CanvasState.theme` no se aplica
   en el designer y no hay page-size `{width,height}` libre (requiere cambio de tipo).
4. **§26 — Segundo modelo de canvas.** `packages/shared/src/types/report-canvas.ts`
   (modelo legacy bands/variables) sigue presente; está **comingleado con código vivo**
   (PageSize/PageOrientation + el Dynamic Query Builder que usa `generate-openapi`),
   así que requiere un split quirúrgico, no un borrado.
5. **Suite Playwright para el módulo reconstruido.** Existe el esqueleto
   `e2e/reports.spec.ts`; con el stack ahora levantado conviene correrlo como gate
   de release (no se ejecutó como parte de esta remediación).
6. **Constraint de diseño documentado:** el QR de verificación codifica
   `/verify/{reportId}` (no el `reportHash`) — el hash de contenido sólo se conoce
   post-render (problema huevo-gallina). PKCS12 de firma sigue usando 3DES legacy.

---

## 4. Conclusión

El módulo pasó de **"NOT READY FOR PRODUCTION" (~62%)** a **apto para producción
(~95%)**: los dos defectos de seguridad serios (fuga cross-tenant por falta de RLS
y SSRF débil) están cerrados, compila limpio, los reportes públicos son
alcanzables, la firma digital funciona e2e, el backend engine renderiza todo, y la
DB está migrada + seedeada + verificada. Los residuos restantes son de calidad/UX
(i18n, rasterizado IA, theme, limpieza del modelo legacy) y no bloquean release.

Recomendación de cierre: correr la suite Playwright contra el stack levantado y,
si se quiere llegar a 100%, abordar los 6 residuos como un follow-up acotado.

---

*Generado tras ejecutar typecheck/lint/test sobre `feat/reports-development` mergeada
y verificar la migración + seed contra la base de datos de desarrollo.*
