import { z } from 'zod';

/** Remaining upstream data requests (D21, API requirement A6). */
export const budgetSchema = z.strictObject({
  hourRemaining: z.number().int().nonnegative(),
  dayRemaining: z.number().int().nonnegative(),
  /** When the next request frees up; `null` when the budget is full. */
  resetsAt: z.iso.datetime().nullable(),
});
export type Budget = z.infer<typeof budgetSchema>;

export const errorCodeSchema = z.enum([
  'not_found',
  'internal_error',
  'invalid_request',
  'listing_not_found',
  'provider_budget_exhausted',
  'provider_not_configured',
  'upstream_unavailable',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/**
 * Error body (A2): a typed code and the request ID, never a stack trace, path
 * echo or upstream message. `fields` names invalid input fields without their
 * values; budget errors carry the budget and the requests the call needs.
 */
export const errorResponseSchema = z.strictObject({
  code: errorCodeSchema,
  requestId: z.uuid(),
  fields: z.array(z.string().max(100)).max(20).optional(),
  budget: budgetSchema.optional(),
  requiredRequests: z.number().int().positive().optional(),
});
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
