// Zod schemas for /api/upload/* (UPL-005).
//
// The wire shape lives in `@ga10/shared` (PresignRequestSchema) so the client
// upload state machine + offline worker and the server validate against one
// definition. This module re-exports it under the route-local name the handler
// uses, matching the `schemas/<feature>.ts` convention.
import { PresignRequestSchema } from '@ga10/shared';

export const presignSchema = PresignRequestSchema;
export type PresignInput = import('@ga10/shared').PresignRequest;
