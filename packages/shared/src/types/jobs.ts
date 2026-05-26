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

// ─── Form Engine jobs (Phase 8b — async AI ingest pipeline) ─────────────────────

export interface FormEngineAnalyzeJobData extends BaseJobData {
  /** MinIO object key for the uploaded source document. */
  fileKey: string;
  /** Original filename (e.g. "registration-form.pdf"). */
  fileName: string;
  /** MIME type of the uploaded file. */
  fileMime: string;
  /** ID of the workbench form row to update with the AI result. */
  workbenchFormId: string;
  /** Project language codes, e.g. ["en","fr","es","bg"]. */
  projectLanguages: string[];
  /** Default/primary language code. */
  defaultLanguage: string;
}

export interface FormEngineAnalyzeJobResult {
  workbenchFormId: string;
  fieldCount: number;
  detectedLanguage: string;
  confidence: number;
}

export interface FormEngineTranslateJobData extends BaseJobData {
  /** ID of the workbench form whose schema should be translated. */
  workbenchFormId: string;
  /** Language codes to translate INTO, e.g. ["fr","es","bg"]. */
  targetLanguages: string[];
  /** Source language code of the existing labels, e.g. "en". */
  sourceLanguage: string;
  /** Optional short context hint for the translator. */
  formContext?: string;
}

export interface FormEngineTranslateJobResult {
  workbenchFormId: string;
  translatedLanguages: string[];
  stringCount: number;
}
