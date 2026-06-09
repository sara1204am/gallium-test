import type { PrismaClient } from '@prisma/client';
import type { CanvasState, Datasource, ParameterDef } from '@ga10/shared';

/**
 * The effective render inputs for a generation. End users always get the
 * published version snapshot; the template owner may opt into the live draft
 * (`preferDraft`) to test unpublished edits before publishing.
 */
export interface GenerationSource {
  canvasJson: CanvasState;
  datasources: Datasource[];
  parameters: ParameterDef[];
  engine: string;
  requiresSignature: boolean;
  requiresDocusealSignature: boolean;
  signatureReason: string | null;
  verifyMode: string;
  /** The version row this render came from, or null when served from the draft. */
  templateVersionId: string | null;
  version: string | null;
}

/** The subset of a ReportTemplate row this helper reads from (the live draft). */
export interface DraftTemplate {
  canvasJson: unknown;
  datasources: unknown;
  parameters: unknown;
  engine: string;
  requiresSignature: boolean;
  requiresDocusealSignature: boolean;
  signatureReason: string | null;
  verifyMode: string;
  version: string;
  publishedVersionId: string | null;
}

/**
 * Resolve the canvas/datasources/parameters/flags a generation should render.
 *
 * Default (end users): the snapshot at `template.publishedVersionId`. Falls back
 * to the draft when `preferDraft` is set (owner test), the template was never
 * published, or the snapshot predates the full-snapshot columns (older audit rows
 * may only carry canvasJson — each field then falls back to the draft).
 */
export async function loadGenerationSource(
  prisma: PrismaClient,
  template: DraftTemplate,
  preferDraft: boolean,
): Promise<GenerationSource> {
  const draft: GenerationSource = {
    canvasJson: template.canvasJson as CanvasState,
    datasources: (template.datasources as Datasource[] | null) ?? [],
    parameters: (template.parameters as ParameterDef[] | null) ?? [],
    engine: template.engine,
    requiresSignature: template.requiresSignature,
    requiresDocusealSignature: template.requiresDocusealSignature,
    signatureReason: template.signatureReason,
    verifyMode: template.verifyMode,
    templateVersionId: null,
    version: template.version,
  };

  if (preferDraft || !template.publishedVersionId) return draft;

  const v = await prisma.reportTemplateVersion.findUnique({
    where: { id: template.publishedVersionId },
  });
  if (!v || !v.canvasJson) return draft;

  return {
    canvasJson: v.canvasJson as unknown as CanvasState,
    datasources: (v.datasources as unknown as Datasource[] | null) ?? draft.datasources,
    parameters: (v.parameters as unknown as ParameterDef[] | null) ?? draft.parameters,
    engine: v.engine ?? draft.engine,
    requiresSignature: v.requiresSignature ?? draft.requiresSignature,
    requiresDocusealSignature: v.requiresDocusealSignature ?? draft.requiresDocusealSignature,
    signatureReason: v.signatureReason ?? draft.signatureReason,
    verifyMode: v.verifyMode ?? draft.verifyMode,
    templateVersionId: v.id,
    version: v.version,
  };
}
