/**
 * Global AI Assistant — shared data contracts.
 * Mirrors the reference prototype's §2.4 data contracts, typed for the app.
 */

/** App roles (Casbin). Write roles = superadmin | admin | editor. */
export type AssistantRole =
  | 'superadmin'
  | 'admin'
  | 'editor'
  | 'viewer'
  | 'auditor'
  | 'beneficiary';

export const WRITE_ROLES: ReadonlySet<AssistantRole> = new Set([
  'superadmin',
  'admin',
  'editor',
]);

export function isWriteRole(role: AssistantRole): boolean {
  return WRITE_ROLES.has(role);
}

/** Capability feature flags toggled in Settings. */
export interface FeaturesEnabled {
  navigation: boolean;
  search: boolean;
  help: boolean;
  prefillBeneficiary: boolean;
  prefillAlert: boolean;
  voice: boolean;
}

/** A single key/value field shown in a prefill card / modal. */
export interface PrefillField {
  k: string;
  v: string;
}

export type NavigateCard = {
  type: 'navigate';
  title: string;
  sub?: string;
  dest: string;
  icon?: string;
  cta?: string;
};

export type RecordCard = {
  type: 'record';
  title: string;
  sub?: string;
  dest: string;
  icon?: string;
  cta?: string;
};

export type ReportCard = {
  type: 'report';
  title: string;
  sub?: string;
  dest: string;
};

export type FormCard = {
  type: 'form';
  entity: 'beneficiary' | 'alert';
  title: string;
  dest: string;
  fields: PrefillField[];
};

export type ActionCard = NavigateCard | RecordCard | ReportCard | FormCard;

export interface Citation {
  title: string;
}

export interface AssistantMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string; // rich: **bold**, `code`, blank-line paragraphs
  ts: number; // epoch ms
  streaming?: boolean;
  citations?: Citation[];
  cards?: ActionCard[];
  vote?: 'up' | 'down';
  error?: boolean;
}

/** Response returned by the engine adapter (or, later, the backend). */
export interface AssistantResponse {
  text: string;
  citations?: Citation[];
  cards?: ActionCard[];
}

export interface AssistantSettings {
  /** Write-only: blank in loaded settings; non-empty only when the user types a new key. */
  apiKey: string;
  baseUrl: string;
  model: string;
  embeddingModel: string;
  featuresEnabled: FeaturesEnabled;
  feedbackOptIn: boolean;
  memoryOptIn: boolean;
  historyOptIn: boolean;
  /** Server reports whether a BYO key is stored (the key itself is never returned). */
  hasApiKey?: boolean;
}

export interface Cost {
  used: number;
  limit: number;
}

export interface Conversation {
  id: string;
  title: string;
  date: string;
}

export type ToastKind = 'success' | 'error' | 'info';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  text: string;
}

export type MicState = 'idle' | 'recording' | 'transcribing';
export type ConnectionState = 'connected' | 'reconnecting' | 'offline';

/** Capability visibility for the launcher (mirrors GET /api/ai/capabilities). */
export type LauncherCapability = 'enabled' | 'disabled-message' | 'hidden';

/**
 * Engine-adapter seam. The simulated engine (slice 1) implements this
 * synchronously from a keyword heuristic; a backend engine will implement it by
 * POSTing to /api/ai/agent and resolving on the `agent:done` WebSocket event.
 * Token-streaming is animated by the consumer regardless of engine.
 */
export interface AssistantEngine {
  respond(input: {
    text: string;
    role: AssistantRole;
    features: FeaturesEnabled;
  }): AssistantResponse | Promise<AssistantResponse>;
}

export const DEFAULT_SETTINGS: AssistantSettings = {
  apiKey: '',
  baseUrl: '',
  model: '',
  embeddingModel: '',
  featuresEnabled: {
    navigation: true,
    search: true,
    help: true,
    prefillBeneficiary: true,
    prefillAlert: true,
    voice: true,
  },
  feedbackOptIn: true,
  memoryOptIn: false,
  historyOptIn: true,
  hasApiKey: false,
};
