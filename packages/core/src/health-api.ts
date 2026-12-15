import { z } from 'zod';

export const healthResponseSchema = z.strictObject({
  status: z.literal('ok'),
});

export const errorResponseSchema = z.strictObject({
  code: z.enum(['not_found', 'internal_error']),
  requestId: z.uuid(),
});
