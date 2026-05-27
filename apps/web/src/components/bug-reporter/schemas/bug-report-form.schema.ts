import { z } from 'zod';

export const step1FormSchema = z.object({
  title: z.string().min(1, 'Title is required').max(120, 'Title must be 120 characters or less'),
  description: z
    .string()
    .min(10, 'Description must be at least 10 characters')
    .max(5000, 'Description must be 5000 characters or less'),
  steps: z.string().max(5000, 'Steps must be 5000 characters or less').optional().or(z.literal('')),
  severity: z.enum(['low', 'medium', 'high'], { required_error: 'Please select a severity' }),
});

export type Step1FormData = z.infer<typeof step1FormSchema>;
