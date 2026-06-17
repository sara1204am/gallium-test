// Raw `ws` event types. Server is `apps/worker`. Client is `apps/web`.
// Wire format on the socket: { event: string, payload: unknown } JSON
// (matches legacy @fastify/websocket — see OPEN_DECISIONS.md §1.5).
// The function-signature style below is a type-level event→payload mapping;
// the runtime never instantiates these functions.

export interface JobDoneEvent {
  jobId: string;
  queue: string;
  result: unknown;
}

export interface JobFailedEvent {
  jobId: string;
  queue: string;
  error: string;
}

export interface JobProgressEvent {
  jobId: string;
  queue: string;
  progress: number; // 0-100
}

export interface NotificationEvent {
  id: string;
  title: string;
  body?: string;
  level: 'info' | 'warning' | 'error' | 'success';
  /** Alert priority 1=low 2=medium 3=high (when the notification came from an alert). */
  priority?: number;
}

// ─── Alert channel ───────────────────────────────────────────────────────────

export interface AlertNewEvent {
  id: string;
  title: string;
  content: string;
  type: number;    // 1=message 2=notification 3=warning 4=error
  priority: number; // 1=low 2=medium 3=high
}

// ─── Auth channel ─────────────────────────────────────────────────────────────

export interface AuthLogoutEvent {
  reason: 'session_expired' | 'admin_revoke' | 'password_changed';
}

// ─── Widget channel ───────────────────────────────────────────────────────────

export interface WidgetUpdateEvent {
  widgetId: string;
  data: unknown;
}

// ─── Transcription channel ────────────────────────────────────────────────────

export interface TranscribeStartEvent {
  jobId: string;
  lang?: string;
}

export interface TranscribeDoneEvent {
  jobId: string;
  text: string;
}

// ─── AI Agent channel ─────────────────────────────────────────────────────────

export interface AgentDoneEvent {
  jobId: string;
  result: string;
  toolCalls?: { name: string; args: Record<string, unknown>; result: string }[];
  /** Structured action cards mapped from the agent's tool-calls. */
  cards?: import('./agent-cards').AgentCard[];
  /** Cited sources for help/RAG answers. */
  citations?: import('./agent-cards').AgentCitation[];
}

export interface AgentHitlRequiredEvent {
  jobId: string;
  toolId: string;
  toolName: string;
  args: Record<string, unknown>;
}

export interface AgentFailedEvent {
  jobId: string;
  error: string;
}

// ─── Reports broadcast channel ───────────────────────────────────────────────
// Channel: `broadcast:<broadcastId>`, event: 'broadcast:progress'

export interface BroadcastProgressPayload {
  broadcastId: string;
  recipientId: string;
  sentCount: number;
  failedCount: number;
  totalCount: number;
  status: 'sent' | 'failed';
}

// Channel: `user:<id>`, event: 'subscription:executed'
export interface SubscriptionExecutedPayload {
  subscriptionId: string;
  status: 'success' | 'failed';
  generatedId?: string;
  error?: string;
}

// Channel: `user:<id>`, event: 'report:signature'
export interface ReportSignaturePayload {
  generatedReportId: string;
  status: 'pending' | 'signed' | 'failed' | 'declined' | 'expired';
  signUrl?: string;
  error?: string;
}

// ─── Form Engine ingest channel ───────────────────────────────────────────────
// Emitted by the `form-engine-analyze` / `form-engine-translate` worker jobs
// (Phase 8b) on channel `user:<id>`. Wire format is the standard
// { event, payload } JSON. The Workbench detail panel advances its
// IngestPipeline + detected-metadata as these arrive.

/** Lifecycle status carried by the ingest progress events. */
export type WorkbenchIngestStatus =
  | 'uploaded'
  | 'analyzing'
  | 'analyzed'
  | 'ready'
  | 'approved';

export interface FormEngineAnalyzeProgressEvent {
  jobId: string;
  /** Workbench form being analyzed (lets the client target the right row). */
  workbenchFormId: string;
  progress: number; // 0-100
  /** Coarse stage label: extracting | calling_ai | validating | persisting. */
  stage: string;
  /** Lifecycle status the row now holds (uploaded→analyzing→analyzed→ready). */
  status: WorkbenchIngestStatus;
}

export interface FormEngineAnalyzeDoneEvent {
  jobId: string;
  workbenchFormId: string;
  fieldCount: number;
  detectedType: string;
  detectedLanguage: string;
  confidence: number;
  /** Always 'ready' on success. */
  status: WorkbenchIngestStatus;
}

export interface FormEngineAnalyzeErrorEvent {
  jobId: string;
  workbenchFormId: string;
  error: string;
}

export interface FormEngineTranslateProgressEvent {
  jobId: string;
  workbenchFormId: string;
  progress: number; // 0-100
  stage: string;
  stringCount?: number;
}

export interface FormEngineTranslateDoneEvent {
  jobId: string;
  workbenchFormId: string;
  translatedLanguages: string[];
  stringCount: number;
  /** lang → (string-key → translated text). */
  translations: Record<string, Record<string, string>>;
}

export interface FormEngineTranslateErrorEvent {
  jobId: string;
  workbenchFormId: string;
  error: string;
}

/**
 * Broadcast to ALL connected clients after a translation version's
 * `messages/*.json` files have been (re)written on disk. Clients compare
 * `versionNumber` against the version they were rendered with and, if newer,
 * prompt the user to reload (next-intl loads messages statically at request
 * time, so a full page reload is required to pick up the new strings).
 */
export interface TranslationsPublishedEvent {
  versionNumber: number;
  langs: string[];
  publishedAt: string;
}

// ─── Catalog channel ───────────────────────────────────────────────────────────
// Broadcast after any catalog/reference-data mutation (create/update/delete/
// reorder/item/clone/bulk/import) so connected clients invalidate their
// persisted catalog cache near-instantly instead of waiting for TTL or reload.
// Channel: 'broadcast' for global catalogs, 'office:<id>' for office-scoped.

export interface CatalogChangedEvent {
  /** Catalog id when a single catalog changed; omitted for bulk/import. */
  catalogId?: string | null;
  /** Catalog code when known (lets targeted consumers match by code). */
  code?: string | null;
  /** Scope of the change: 'global' or an office id. */
  scope?: string;
  /** What triggered the change. */
  reason:
    | 'create'
    | 'update'
    | 'delete'
    | 'reorder'
    | 'item'
    | 'clone'
    | 'bulk'
    | 'import';
}

// ─── Event maps ───────────────────────────────────────────────────────────────

export interface ServerToClientEvents {
  'job:progress': (e: JobProgressEvent) => void;
  'job:done': (e: JobDoneEvent) => void;
  'job:failed': (e: JobFailedEvent) => void;
  'notification:new': (e: NotificationEvent) => void;
  'alert:new': (e: AlertNewEvent) => void;
  'auth:logout': (e: AuthLogoutEvent) => void;
  'auth:pong': (e: { ts: number }) => void;
  'widget:update': (e: WidgetUpdateEvent) => void;
  'transcribe:progress': (e: JobProgressEvent) => void;
  'transcribe:done': (e: TranscribeDoneEvent) => void;
  'agent:done': (e: AgentDoneEvent) => void;
  'agent:hitl_required': (e: AgentHitlRequiredEvent) => void;
  'agent:failed': (e: AgentFailedEvent) => void;
  'broadcast:progress': (e: BroadcastProgressPayload) => void;
  'subscription:executed': (e: SubscriptionExecutedPayload) => void;
  'report:signature': (e: ReportSignaturePayload) => void;
  'form-engine:analyze:progress': (e: FormEngineAnalyzeProgressEvent) => void;
  'form-engine:analyze:done': (e: FormEngineAnalyzeDoneEvent) => void;
  'form-engine:analyze:error': (e: FormEngineAnalyzeErrorEvent) => void;
  'form-engine:translate:progress': (e: FormEngineTranslateProgressEvent) => void;
  'form-engine:translate:done': (e: FormEngineTranslateDoneEvent) => void;
  'form-engine:translate:error': (e: FormEngineTranslateErrorEvent) => void;
  'translations:published': (e: TranslationsPublishedEvent) => void;
  'catalog:changed': (e: CatalogChangedEvent) => void;
}

export interface ClientToServerEvents {
  'subscribe:office': (officeId: string) => void;
  'unsubscribe:office': (officeId: string) => void;
  'auth:ping': (e: Record<string, never>) => void;
  'transcribe:start': (e: TranscribeStartEvent) => void;
}

// Union of all event names for runtime narrowing
export type ServerEvent = keyof ServerToClientEvents;
export type ClientEvent = keyof ClientToServerEvents;

// Wire message shape — both directions
export interface WsMessage {
  event: string;
  payload: unknown;
}
