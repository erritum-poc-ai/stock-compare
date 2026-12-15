import { z } from 'zod';

export { errorResponseSchema } from './errors.ts';

export const healthResponseSchema = z.strictObject({
  status: z.literal('ok'),
});
