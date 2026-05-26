// Zod schemas for the public token-gated standalone-form submit endpoint.
//
// Phase 7a restores only the PUBLIC submit surface. The authoring/management
// schemas (create from description, placements, token issuing) belong to the
// standalone-forms admin module — TODO(Phase 7b).
import { z } from 'zod';

export const submitStandaloneSchema = z
  .object({
    values: z.record(z.string(), z.unknown()),
  })
  .strict();
export type SubmitStandaloneInput = z.infer<typeof submitStandaloneSchema>;
