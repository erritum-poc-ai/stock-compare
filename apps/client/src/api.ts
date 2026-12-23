import {
  type ComparisonRequest,
  type ComparisonResponse,
  comparisonResponseSchema,
  type StatusResponse,
  statusResponseSchema,
} from '@stock-compare/core/comparison-api';
import { type ErrorResponse, errorResponseSchema } from '@stock-compare/core/errors';
import {
  type ExchangeMic,
  type Listing,
  listingResponseSchema,
  type ListingSearchResponse,
  listingSearchResponseSchema,
} from '@stock-compare/core/listings-api';
import { Platform } from 'react-native';

/** The part of a Zod schema this module uses; keeps zod a core-only dependency. */
interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/**
 * API origin. `EXPO_PUBLIC_API_URL` overrides it (it is a public address, not a
 * credential); `same-origin` uses relative URLs for the hosted web app, which
 * proxies the API. The Android emulator reaches the host's loopback at 10.0.2.2.
 */
// Expo inlines only literal `process.env.EXPO_PUBLIC_*` property accesses.
declare const process: { env: { EXPO_PUBLIC_API_URL?: string } };
const configuredUrl = process.env.EXPO_PUBLIC_API_URL;
export const apiBaseUrl =
  configuredUrl === 'same-origin'
    ? ''
    : (configuredUrl ??
      (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://127.0.0.1:3000'));

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorResponse; retryAfterSeconds?: number }
  | { ok: false; error: 'network' | 'invalid_response' };

async function call<T>(
  path: string,
  schema: Schema<T>,
  init?: RequestInit,
  signal?: AbortSignal,
): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, { ...init, signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ok: false, error: 'network' };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { ok: false, error: 'invalid_response' };
  }
  if (response.ok) {
    const parsed = schema.safeParse(body);
    return parsed.success
      ? { ok: true, data: parsed.data }
      : { ok: false, error: 'invalid_response' };
  }
  const error = errorResponseSchema.safeParse(body);
  if (!error.success) return { ok: false, error: 'invalid_response' };
  const retryAfter = Number(response.headers.get('Retry-After'));
  return {
    ok: false,
    error: error.data,
    ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: retryAfter } : {}),
  };
}

export function searchListings(
  query: { q: string; exchange?: ExchangeMic; cursor?: string },
  signal?: AbortSignal,
): Promise<ApiResult<ListingSearchResponse>> {
  const params = new URLSearchParams();
  if (query.q.trim()) params.set('q', query.q.trim());
  if (query.exchange) params.set('exchange', query.exchange);
  if (query.cursor) params.set('cursor', query.cursor);
  const search = params.toString();
  return call(
    `/v1/listings${search ? `?${search}` : ''}`,
    listingSearchResponseSchema,
    undefined,
    signal,
  );
}

export async function getListing(id: string): Promise<ApiResult<Listing>> {
  const result = await call(`/v1/listings/${encodeURIComponent(id)}`, listingResponseSchema);
  return result.ok ? { ok: true, data: result.data.listing } : result;
}

export function getStatus(): Promise<ApiResult<StatusResponse>> {
  return call('/v1/status', statusResponseSchema);
}

export function compare(
  request: ComparisonRequest,
  signal?: AbortSignal,
): Promise<ApiResult<ComparisonResponse>> {
  return call(
    '/v1/comparisons',
    comparisonResponseSchema,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    },
    signal,
  );
}
