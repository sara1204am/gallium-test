// BullMQ job data/result types. Add new queues here.

export interface BaseJobData {
  userId: string;
  requestId?: string;
}

export interface OcrJobData extends BaseJobData {
  fileKey: string;
  language?: string;
}
export interface OcrJobResult {
  text: string;
  confidence?: number;
}

export interface ParseDocumentJobData extends BaseJobData {
  fileKey: string;
  mime: string;
}
export interface ParseDocumentJobResult {
  text: string;
  pages?: number;
}

export interface AnonymizeJobData extends BaseJobData {
  entityType: string;
  entityId: string;
  policy: string;
}
export interface AnonymizeJobResult {
  fieldsRedacted: number;
}

export interface AgentJobData extends BaseJobData {
  prompt: string;
  context?: Record<string, unknown>;
}
export interface AgentJobResult {
  output: string;
  toolCalls?: { name: string; args: unknown; result: unknown }[];
}

// TODO(form-redesign): Form Engine job types (FormEngineAnalyze*/FormEngineTranslate*)
// removed in Phase 0 teardown; rebuilt in Phase 7.
