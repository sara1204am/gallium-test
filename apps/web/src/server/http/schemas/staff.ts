// Zod schemas for /api/staff/* — staff assignment helpers.
import { z } from 'zod';

/** Query for GET /api/staff/assignable */
export const assignableWorkersQuerySchema = z
  .object({
    officeId: z.string().min(1).max(50),
  })
  .strict();
export type AssignableWorkersQuery = z.infer<typeof assignableWorkersQuerySchema>;
