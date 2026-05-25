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

// TODO(form-redesign): Form Engine ingest channel events (FormEngineAnalyze*/FormEngineTranslate*)
// removed in Phase 0 teardown; rebuilt in Phase 7.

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
  // TODO(form-redesign): 'form-engine:analyze:*' / 'form-engine:translate:*' events removed in Phase 0 teardown; rebuilt in Phase 7.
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
