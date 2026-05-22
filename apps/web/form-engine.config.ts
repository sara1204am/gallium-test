// REQ-16: plugin API entry point. Internal developers register custom field
// types here without touching the form-engine core. Each plugin contributes a
// `FieldDefinition` (`{ component, viewComponent }`) plus an optional Zod
// schema for its config and an XLSForm column mapping (REQ-11).
//
// This module is consumed at runtime by `apps/web/src/components/forms/registry.ts`
// — the built-in 15 field types live in the registry already; plugins added
// here are merged at boot.

import type { z } from 'zod';
import type { FieldDefinition } from '@/components/forms/types';

export interface FormEnginePlugin {
  /** Stable string identifier used as the `FormField.type` discriminator. */
  type: string;
  /** Optional Zod schema validating per-instance config in the field JSON. */
  configSchema?: z.ZodTypeAny;
  /** REQ-14: interactive + read-only renderers. */
  field: FieldDefinition;
  /**
   * Optional XLSForm round-trip (REQ-11). When omitted, the plugin survives
   * import but exports as a generic `text` column.
   */
  xlsform?: {
    fromXls: (row: Record<string, unknown>) => Record<string, unknown> | null;
    toXls: (config: Record<string, unknown>) => Record<string, unknown>;
  };
}

export interface FormEngineConfig {
  plugins: FormEnginePlugin[];
}

export function defineFormEngineConfig(config: FormEngineConfig): FormEngineConfig {
  return config;
}

// The default config is empty — every Tier 1 field is built-in. Internal
// developers fork or extend this file in app-specific deployments.
export default defineFormEngineConfig({
  plugins: [],
});
