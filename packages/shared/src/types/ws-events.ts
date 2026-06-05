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
// on channel `user:<id>`. Wire format is the standard { event, payload } JSON.

export interface FormEngineAnalyzeProgressEvent {
  jobId: string;
  progress: number; // 0-100
  stage: string;
}

export interface FormEngineAnalyzeDoneEvent {
  jobId: string;
  workbenchFormId: string;
  fieldCount: number;
  detectedLanguage: string;
  confidence: number;
}

export interface FormEngineAnalyzeErrorEvent {
  jobId: string;
  error: string;
}

export interface FormEngineTranslateProgressEvent {
  jobId: string;
  progress: number; // 0-100
  stage: string;
  stringCount?: number;
}

export interface FormEngineTranslateDoneEvent {
  jobId: string;
  workbenchFormId: string;
  translatedLanguages: string[];
  stringCount: number;
  translations: Record<string, Record<string, string>>;
}

export interface FormEngineTranslateErrorEvent {
  jobId: string;
  error: string;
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
