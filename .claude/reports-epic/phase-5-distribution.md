<!-- [RPT-EPIC] TAG: reports-module-rebuild | PHASE 5 — Distribución -->

# Fase 5 — Distribución: Hooks, Suscripciones y Broadcasting

> **Riesgo:** 🟡 MEDIO
> **Skill:** `/rpt-5-distribution`
> **Prerequisito:** Fases 2 y 4 completadas (engines + datasources funcionando).
> **Gate de salida:** Un broadcasting de 3 destinatarios completa y actualiza BD. `<ReportButton>` genera PDF desde cualquier página usando slug.

---

## Estado del código al iniciar esta fase

### Ya implementado (NO tocar a menos que se indique)

| Archivo | Estado |
|---------|--------|
| `apps/web/src/hooks/use-report.ts` | ✅ Implementado — recibe `templateId` (UUID). **Ver brecha #1** |
| `apps/web/src/components/reports/viewer/ReportButton.tsx` | ✅ Implementado — misma brecha de `templateId` |
| `apps/worker/src/jobs/report-generate.job.ts` | ✅ Implementado con Puppeteer + hub.emit |
| `apps/worker/src/jobs/report-broadcast.job.ts` | ⚠️ **Placeholder** — `throw new Error('Not implemented')`. Implementar aquí |
| `apps/worker/src/index.ts` | ✅ Ya registra `reportBroadcastWorker`. Agregar `reportSubscriptionWorker` al shutdown |
| `apps/web/instrumentation.ts` | ⚠️ **Existe** con Sentry + OTel. SOLO AGREGAR al final del bloque `nodejs`, nunca reemplazar |
| `apps/web/src/server/reports/scheduler/.gitkeep` | ❌ Carpeta vacía |
| `apps/web/src/server/reports/delivery/.gitkeep` | ❌ Carpeta vacía |
| `apps/web/src/server/queues/report-generate.queue.ts` | ✅ Existe |

### Dependencias (todas ya instaladas en apps/web)

- `date-fns@^4.3.0` ✅
- `date-fns-tz@^3.2.0` ✅
- `papaparse@^5.5.3` + `@types/papaparse@^5.5.2` ✅
- `bullmq`, `ioredis`, `nodemailer`, `rate-limiter-flexible` ✅

---

## Brecha #1 — `reportId` (slug) vs `templateId` (UUID)

El brief §9.1–9.3 expone la API como `reportId: 'ficha-beneficiario'` (slug humano).
El código existente usa `templateId: UUID`.

**Solución elegida:** agregar prop `reportSlug` alternativo en `useReport` + `ReportButton`.
El hook hace un pre-lookup `GET /api/reports/by-slug/[slug]` → `{ templateId }` antes de llamar generate.
- Implementar `apps/web/src/app/api/reports/by-slug/[slug]/route.ts` → devuelve `{ templateId }` (requiere auth, sin CSRF, solo read).
- Actualizar `use-report.ts`: si `reportSlug` está definido, resolver primero y luego proceder con `templateId`.
- Actualizar `ReportButton`: agregar prop `reportSlug?: string` como alternativa a `templateId`.
- **Compatibilidad hacia atrás**: mantener `templateId` funcionando tal cual.

---

## Brecha #2 — Casbin policies nuevas (§14)

Agregar en `apps/web/prisma/seed.ts` (solo si no existen — usar upsert o findFirst guard):

```typescript
// Nuevas tuplas para sub-recursos de distribución
['role:editor', 'report:schedule',    'write'],  // suscripciones
['role:admin',  'report:broadcast',   'write'],  // broadcasting masivo
```

Las demás (`report:marketplace`, `report:publish`, etc.) pertenecen a fases 6/7.

---

## Brecha #3 — WS event types para broadcast progress

Agregar en `packages/shared/src/types/ws-events.ts` (o crear si no existe):

```typescript
export interface BroadcastProgressPayload {
  broadcastId: string;
  recipientId: string;
  sentCount: number;
  failedCount: number;
  totalCount: number;
  status: 'sent' | 'failed';
}
// Event key: `broadcast:${broadcastId}` → evento: 'broadcast:progress'
```

---

## Estructura completa de archivos a crear

```
apps/web/src/
  app/api/reports/
    by-slug/[slug]/route.ts         ← GET: resolver slug → templateId
    subscriptions/
      route.ts                      ← GET (list), POST (create)
      [id]/route.ts                 ← PATCH (pause/resume), DELETE
    broadcasting/
      route.ts                      ← GET (list), POST (create)
      [id]/
        route.ts                    ← GET (detail), PATCH (pause/resume/cancel)
        start/route.ts              ← POST: iniciar broadcasting
        progress/route.ts           ← GET: SSE de progreso (Redis pub/sub)

  app/(dashboard)/reports/
    page.tsx                        ← Hub principal funcional (NO "Próximamente")
    templates/page.tsx              ← Listado de templates (necesario para wizards)
    subscriptions/page.tsx          ← Listado con pause/resume/delete
    broadcasting/
      page.tsx                      ← Listado de broadcastings
      new/page.tsx                  ← BroadcastingWizard

  server/reports/
    scheduler/
      cron.ts                       ← BullMQ repeatable: scheduleSubscription, unschedule, initScheduler
      broadcaster.ts                ← startBroadcast, enqueue jobs por destinatario
      date-params.ts                ← resolveDynamicParam (date-fns-tz)
    delivery/
      email.ts                      ← sendReportEmail (nodemailer, adjunto PDF o link presigned)
      webhook.ts                    ← sendReportWebhook (POST + anti-SSRF)

  server/queues/
    report-subscription.queue.ts    ← Queue BullMQ 'report-subscription'
    report-broadcast.queue.ts       ← Queue BullMQ 'report-broadcast'

  hooks/
    use-report.ts                   ← Actualizar: agregar `reportSlug` + pre-lookup
    useReportCanvas.ts              ← Ya existe (no tocar)
    useReportKeyboard.ts            ← Ya existe (no tocar)

  components/reports/
    viewer/
      ReportButton.tsx              ← Actualizar: agregar prop `reportSlug`
      ReportViewer.tsx              ← NUEVO: modal + panel modes (Dialog/Sidebar PrimeReact)
    broadcasting/
      BroadcastingWizard.tsx        ← Wizard 3 pasos (ver detalle abajo)
      RecipientImport.tsx           ← CSV import con papaparse + preview de filas
      BroadcastProgress.tsx         ← Tabla de progreso en tiempo real vía WS
    subscription/
      SubscriptionWizard.tsx        ← Wizard 5 pasos (ver detalle abajo)
      CronBuilder.tsx               ← Builder visual CRON con preview next-run
      SubscriptionList.tsx          ← Listado con estado, pause/resume, next run

apps/worker/src/
  jobs/
    report-broadcast.job.ts         ← Implementar (hoy es placeholder)
    report-subscription.job.ts      ← Crear nuevo
  index.ts                          ← Agregar import + shutdown de reportSubscriptionWorker
```

---

## Pasos de implementación

### 1. Fundamentos del backend

#### 1a. Queues BullMQ

```typescript
// apps/web/src/server/queues/report-subscription.queue.ts
import { Queue } from 'bullmq';
import { redisConnection } from '@/server/redis';
export const reportSubscriptionQueue = new Queue('report-subscription', {
  connection: redisConnection,
});

// apps/web/src/server/queues/report-broadcast.queue.ts
import { Queue } from 'bullmq';
import { redisConnection } from '@/server/redis';
export const reportBroadcastQueue = new Queue('report-broadcast', {
  connection: redisConnection,
});
```

#### 1b. date-params.ts

```typescript
// apps/web/src/server/reports/scheduler/date-params.ts
import { startOfMonth, endOfMonth, subMonths, subDays, startOfDay } from 'date-fns';
import { toZonedTime } from 'date-fns-tz';

export type DynamicDateExpr =
  | 'inicio_mes_anterior' | 'fin_mes_anterior'
  | 'inicio_mes_actual'   | 'fin_mes_actual'
  | 'hace_7_dias' | 'hace_30_dias'
  | 'hoy' | 'ayer';

export function resolveDynamicParam(expr: string, executionDate: Date, timezone: string): Date {
  const z = toZonedTime(executionDate, timezone);
  switch (expr as DynamicDateExpr) {
    case 'inicio_mes_anterior': return startOfMonth(subMonths(z, 1));
    case 'fin_mes_anterior':    return endOfMonth(subMonths(z, 1));
    case 'inicio_mes_actual':   return startOfMonth(z);
    case 'fin_mes_actual':      return endOfMonth(z);
    case 'hace_7_dias':         return subDays(z, 7);
    case 'hace_30_dias':        return subDays(z, 30);
    case 'hoy':                 return startOfDay(z);
    case 'ayer':                return startOfDay(subDays(z, 1));
    default:                    return new Date(expr); // fecha ISO literal
  }
}

// Resolver todos los params de una suscripción en el momento de ejecución
export function resolveSubscriptionParams(
  params: Record<string, unknown>,
  executionDate: Date,
  timezone: string,
): Record<string, unknown> {
  const resolved: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(params)) {
    if (typeof val === 'string' && Object.values(['inicio_mes_anterior','fin_mes_anterior',
      'inicio_mes_actual','fin_mes_actual','hace_7_dias','hace_30_dias','hoy','ayer']).includes(val)) {
      resolved[key] = resolveDynamicParam(val, executionDate, timezone);
    } else {
      resolved[key] = val;
    }
  }
  return resolved;
}
```

#### 1c. Scheduler cron.ts (BullMQ repeatable — NO node-cron)

```typescript
// apps/web/src/server/reports/scheduler/cron.ts
import { reportSubscriptionQueue } from '@/server/queues/report-subscription.queue';
import { prisma } from '@/server/prisma';

export async function scheduleSubscription(sub: { id: string; cronExpr: string; timezone: string }) {
  await reportSubscriptionQueue.add(
    `sub:${sub.id}`,
    { subscriptionId: sub.id },
    {
      repeat: { pattern: sub.cronExpr, tz: sub.timezone },
      jobId: `sub:${sub.id}`,
    }
  );
}

export async function unscheduleSubscription(subId: string) {
  const repeatableJobs = await reportSubscriptionQueue.getRepeatableJobs();
  const job = repeatableJobs.find((j) => j.id === `sub:${subId}`);
  if (job) {
    await reportSubscriptionQueue.removeRepeatableByKey(job.key);
  }
}

export async function initScheduler() {
  const subs = await prisma.reportSubscription.findMany({ where: { status: 'ACTIVE' } });
  for (const sub of subs) await scheduleSubscription(sub);
}
```

> **instrumentation.ts**: al final del bloque `if (process.env.NEXT_RUNTIME === 'nodejs')`,
> DESPUÉS del bloque OTel, agregar:
> ```typescript
> const { initScheduler } = await import('./server/reports/scheduler/cron');
> await initScheduler().catch((err) => console.error('initScheduler failed:', err));
> ```
> NO modificar nada más del archivo.

#### 1d. broadcaster.ts

```typescript
// apps/web/src/server/reports/scheduler/broadcaster.ts
import { reportBroadcastQueue } from '@/server/queues/report-broadcast.queue';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';

export async function startBroadcast(broadcastId: string) {
  await prisma.broadcasting.update({
    where: { id: broadcastId },
    data: { status: 'running', startedAt: new Date() },
  });

  const broadcasting = await prisma.broadcasting.findUniqueOrThrow({
    where: { id: broadcastId },
    include: { recipients: { where: { status: 'pending' } } },
  });

  for (const recipient of broadcasting.recipients) {
    await reportBroadcastQueue.add('generate-for-recipient', {
      broadcastId,
      recipientId: recipient.id,
      templateId: broadcasting.templateId,
      params: {
        ...(broadcasting.sharedParams as object),
        ...(recipient.extraParams as object ?? {}),
        externalId: recipient.externalId,
      },
      delivery: {
        ...(broadcasting.delivery as object),
        email: recipient.email,
      },
    });
  }
}

// Llamado por el worker tras cada destinatario procesado
export async function updateBroadcastProgress(broadcastId: string, success: boolean) {
  const field = success ? 'sentCount' : 'failedCount';
  const updated = await prisma.broadcasting.update({
    where: { id: broadcastId },
    data: { [field]: { increment: 1 } },
  });

  // Publicar progreso para SSE/WS via Redis pub/sub
  await redis.publish(
    `broadcast:${broadcastId}`,
    JSON.stringify({
      sentCount: updated.sentCount,
      failedCount: updated.failedCount,
      totalCount: updated.totalCount,
      done: (updated.sentCount + updated.failedCount) >= updated.totalCount,
    })
  );

  if ((updated.sentCount + updated.failedCount) >= updated.totalCount) {
    await prisma.broadcasting.update({
      where: { id: broadcastId },
      data: { status: 'done', completedAt: new Date() },
    });
  }
}
```

#### 1e. Delivery: email.ts + webhook.ts

```typescript
// apps/web/src/server/reports/delivery/email.ts
// Usar nodemailer ya cableado (ver apps/worker/src/jobs/email.job.ts para el patrón exacto)
// sendReportEmail({ to, subject, pdfBuffer?, presignedUrl?, templateName })
// Si pdfBuffer: adjuntar como attachment
// Si presignedUrl: incluir link en el body HTML

// apps/web/src/server/reports/delivery/webhook.ts
// sendReportWebhook({ url, payload: { reportId, filePath, params, hash } })
// Anti-SSRF: mismos 6 patrones de datasource-resolver.ts (Fase 4)
// Reject localhost, 127.x, 169.254.x, 10.x, 172.16-31.x, 192.168.x
```

### 2. Worker jobs

#### 2a. report-subscription.job.ts (NUEVO en apps/worker/src/jobs/)

```typescript
// Flujo:
// 1. Cargar subscripción de BD
// 2. Resolver params dinámicos de fecha con date-fns-tz
// 3. Llamar reportGenerateQueue para generar el reporte
// 4. Actualizar SubscriptionExecution con resultado
// 5. Enviar por email/webhook según delivery config
// 6. hub.emit(`user:${sub.userId}`, 'subscription:executed', { subscriptionId, status })
```

#### 2b. report-broadcast.job.ts (IMPLEMENTAR placeholder)

```typescript
// Flujo por destinatario:
// 1. Cargar Broadcasting + BroadcastRecipient de BD
// 2. Generar reporte (reportGenerateQueue.add o generatePdfBuffer si es frontend engine)
// 3. Entregar por email/webhook según delivery config
// 4. Actualizar BroadcastRecipient.status = 'sent' | 'failed'
// 5. updateBroadcastProgress(broadcastId, success)
// 6. hub.emit(`broadcast:${broadcastId}`, 'broadcast:progress', { recipientId, sentCount, failedCount })
```

#### 2c. Registrar en apps/worker/src/index.ts

Agregar al final de la lista de imports:
```typescript
import { reportSubscriptionWorker } from './jobs/report-subscription.job';
```

Agregar en el `Promise.all` del shutdown:
```typescript
reportSubscriptionWorker.close(),
```

El `reportBroadcastWorker` ya está en el `Promise.all`, solo necesita la implementación real.

### 3. API endpoints

#### 3a. by-slug/[slug] — resolver slug → templateId
```typescript
// GET /api/reports/by-slug/[slug]
// withAuth, csrf: false
// prisma.reportTemplate.findFirst({ where: { slug, isPublished: true }, select: { id: true, name: true, parameters: true } })
// → { templateId, name, parameters }
```

#### 3b. /api/reports/subscriptions
```typescript
// GET: listar suscripciones del usuario (claims.sub)
// POST: crear suscripción + scheduleSubscription(newSub)
// Body schema: { name, templateId, cronExpr, timezone, params, delivery: { channel: 'email'|'webhook', ... } }

// /api/reports/subscriptions/[id]
// PATCH { status: 'PAUSED' | 'ACTIVE' } → si ACTIVE: scheduleSubscription; si PAUSED: unscheduleSubscription
// DELETE → unscheduleSubscription + soft delete
```

#### 3c. /api/reports/broadcasting
```typescript
// POST: crear Broadcasting + BroadcastRecipient[] en una transaction
// Body: { name, templateId, sharedParams, delivery, recipients: Array<{ externalId, name, email?, extraParams? }> }
// Validar: recipients.length >= 1; rate limit 5/usuario/hora

// /api/reports/broadcasting/[id]/start
// POST: startBroadcast(id); rate limit 5/usuario/hora
// withAuth, csrf: true, roles: ['role:admin']

// /api/reports/broadcasting/[id]/progress
// GET: SSE endpoint
// ReadableStream que subscribe a Redis pub/sub canal `broadcast:${id}`
// Emite: data: ${JSON.stringify(progressPayload)}\n\n
// Fallback: polling a /api/reports/broadcasting/[id] si no se puede SSE
```

#### Rate limiting broadcasting (§22.3 — obligatorio)
```typescript
// En POST /api/reports/broadcasting y POST .../start:
await consumeRateLimit(redis, { name: 'report-broadcasting-start', points: 5, duration: 3600 }, claims.sub);
```

### 4. Actualizar useReport y ReportButton

```typescript
// Agregar en use-report.ts:
interface UseReportOptions {
  templateId?: string;    // UUID directo (compatibilidad hacia atrás)
  reportSlug?: string;    // Slug humano — se resuelve a templateId vía API
  params?: Record<string, unknown>;
  output?: ReportOutput;
  engine?: ReportEngine;
}

// Al inicio de generate():
// if (reportSlug && !templateId) {
//   const res = await fetch(`/api/reports/by-slug/${reportSlug}`);
//   templateId = (await res.json()).templateId;
// }

// ReportButton: agregar prop reportSlug?: string
```

### 5. Componentes UI

#### ReportViewer.tsx

```typescript
// Props: templateId | reportSlug, params, mode: 'modal' | 'panel', height?
// mode='modal': PrimeReact Dialog con <iframe src={downloadUrl}>
// mode='panel': PrimeReact Sidebar
// Internamente usa useReport para generar, luego muestra el PDF en iframe
```

#### BroadcastingWizard.tsx — 3 pasos

```
Paso 1 — Template + params comunes
  - Selector de template (lista de templates publicados)
  - Configurar sharedParams con el ParamsEditor de data-builder
  - Configurar delivery channel (email | webhook | ambos)

Paso 2 — Destinatarios
  - Tab manual: agregar rows de { externalId, nombre, email, extraParams }
  - Tab CSV: RecipientImport con preview + mapeo de columnas
  - Preview de primeras 5 filas con params resueltos

Paso 3 — Confirmar + nombre
  - Resumen: N destinatarios, template, canal
  - Input: nombre del broadcasting
  - Botón "Crear" → POST /api/reports/broadcasting
  - Redirigir a la página de detalle con botón "Iniciar"
```

#### SubscriptionWizard.tsx — 5 pasos

```
1. Template → selector de template publicado
2. Parámetros → ParamsEditor + soporte DynamicDateExpr
3. CRON → CronBuilder visual con preview "próxima ejecución" (date-fns)
4. Delivery → email / webhook + timezone
5. Review → resumen, nombre, botón "Crear"
```

#### CronBuilder.tsx

- Preset buttons: Diario, Semanal, Mensual, Personalizado
- Input de expresión manual + validación básica
- Preview "Próximas 3 ejecuciones" calculado con `date-fns` (sin librería de CRON en frontend)
  - Para calcular siguiente ejecución: usar `cron-parser` si está instalado, o simplemente mostrar la expresión

#### BroadcastProgress.tsx

```typescript
// Suscripción via WS existente al evento 'broadcast:progress' en canal `broadcast:${id}`
// O polling a GET /api/reports/broadcasting/[id] cada 2s si WS no disponible
// Tabla: nombre | email | estado | hora procesado
// Barra de progreso: sentCount / totalCount
// Acciones: Pausar (si status=running), Cancelar
```

#### SubscriptionList.tsx

```typescript
// DataTable PrimeReact con columnas: nombre | template | CRON | timezone | estado | última ejecución | próxima ejecución
// Acciones por fila: Pausar / Reanudar / Ver historial / Eliminar
// Filtro por status (ACTIVE | PAUSED | EXPIRED)
```

### 6. Páginas funcionales

#### /reports/page.tsx — Hub principal

```tsx
// Server Component
// Mostrar navigation cards a: Templates, Subscriptions, Broadcasting, Generated, Marketplace
// Cards con icon (PrimeIcons), título y descripción
// No "Próximamente" — links reales a cada sub-ruta
```

#### /reports/templates/page.tsx

```tsx
// Server Component + Client table (DataTable PrimeReact)
// Lista: nombre | categoría | slug | versión | estado | último update
// Botones por fila: Editar (→ /reports/designer/[id]), Generar (ReportButton)
// Botón global: "Nueva plantilla" (→ /reports/designer/new)
// Filtros: categoría, estado (published/draft)
```

---

## Delivery channels detalle (§11/§12)

### email.ts — patrón Nodemailer

El worker ya tiene `apps/worker/src/jobs/email.job.ts`. Para delivery de reportes, el flujo es:
- Si el reporte es pequeño (<5MB): adjuntar PDF como `attachment`
- Si es grande: incluir URL presigned de S3 con expiración de 24h
- Template HTML del email configurable por broadcasting

### webhook.ts — anti-SSRF

Mismos 6 patrones de bloqueo de `datasource-resolver.ts` (Fase 4).
Payload: `{ reportId, filePath, params, hash, templateName, recipientExternalId }`.
Incluir `X-Ga10-Signature: HMAC-SHA256` para que el receptor verifique autenticidad.

---

## i18n — claves nuevas a agregar

```json
// reports.subscriptions.*
{
  "title": "Subscriptions",
  "create": "New subscription",
  "empty": "No subscriptions configured.",
  "wizard": { "step1": "Template", "step2": "Parameters", "step3": "Schedule", "step4": "Delivery", "step5": "Review" },
  "status": { "active": "Active", "paused": "Paused", "expired": "Expired" },
  "actions": { "pause": "Pause", "resume": "Resume", "delete": "Delete", "history": "History" },
  "columns": { "name": "Name", "template": "Template", "schedule": "Schedule", "lastRun": "Last run", "nextRun": "Next run" }
}

// reports.broadcasting.*
{
  "title": "Broadcasting",
  "create": "New broadcasting",
  "empty": "No broadcasts yet.",
  "wizard": { "step1": "Template & params", "step2": "Recipients", "step3": "Confirm" },
  "status": { "pending": "Pending", "running": "Running", "done": "Done", "failed": "Failed", "paused": "Paused" },
  "actions": { "start": "Start", "pause": "Pause", "cancel": "Cancel" },
  "columns": { "name": "Name", "template": "Template", "total": "Total", "sent": "Sent", "failed": "Failed", "started": "Started" },
  "progress": { "title": "Progress", "recipients": "Recipients", "processing": "Processing..." }
}
```

Propagar a los 7 idiomas con prefijo `[TODO]` en los no-ingleses.

---

## Reglas críticas

- `worker.md`: jobs en `apps/worker/src/jobs/`, nunca en `apps/web`. Hub usa raw `ws`.
- `security.md`: anti-SSRF en webhook delivery. Rate limit broadcasting: 5/user/hora.
- `server-layer.md`: `broadcaster.ts` y `cron.ts` solo en `src/server/reports/` — nunca importar desde componentes.
- BullMQ repeatable usa `jobId: 'sub:<id>'` único — verificar existencia antes de `add` para no duplicar.
- `date-fns-tz` para TODOS los cálculos de fecha en suscripciones; nunca asumir UTC.
- `instrumentation.ts`: SOLO agregar `initScheduler` al final del bloque `nodejs`, nunca reemplazar el contenido existente (Sentry + OTel).
- Delivery email/webhook: NUNCA enviar `p12Bundle`, `keyHash`, ni datos PKI en los payloads.
- `i18n.md`: todos los textos visibles vía `useTranslations('reports.subscriptions')` / `reports.broadcasting`.
- UI: PrimeReact `Dialog` + `Sidebar` para viewer. PrimeReact `DataTable` para listas. `Button` con `icon="pi pi-..."`.

---

## Gate de salida

```bash
pnpm typecheck

# Test manual:
# 1. GET /api/reports/by-slug/[slug-existente] con auth → devuelve { templateId }
# 2. <ReportButton reportSlug="test-report" params={...} label="Test" /> → genera PDF
# 3. Crear suscripción CRON "0 9 * * MON" → aparece en BullMQ repeatable jobs (bull-board)
# 4. Pausar suscripción → PATCH /api/reports/subscriptions/[id] { status: 'PAUSED' } → desaparece del repeatable
# 5. Crear broadcasting con 3 destinatarios manuales → POST start → BD actualiza sentCount a 3
# 6. GET /api/reports/broadcasting/[id]/progress → SSE emite eventos de progreso
# 7. /reports page → no "Próximamente", muestra navigation cards
# 8. /reports/templates → lista plantillas publicadas
```
