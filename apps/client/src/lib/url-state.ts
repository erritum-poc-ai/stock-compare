import {
  type ComparisonRequest,
  comparisonRequestSchema,
} from '@stock-compare/core/comparison-api';

/** Query parameters of the share-state contract (API design, share-state section). */
export interface ShareParams {
  v: string;
  ids: string;
  from: string;
  to: string;
  mode: string;
  ccy: string;
}

export type ParsedShareState =
  | { kind: 'empty' }
  | { kind: 'valid'; request: ComparisonRequest }
  | { kind: 'invalid'; fields: string[] };

const known = new Set(['v', 'ids', 'from', 'to', 'mode', 'ccy']);

/**
 * Parses app URL parameters with the same schema as `POST /v1/comparisons`.
 * Unknown or invalid parameters are reported, never silently dropped.
 */
export function parseShareState(
  params: Readonly<Record<string, string | string[] | undefined>>,
): ParsedShareState {
  const present = Object.keys(params).filter((key) => params[key] !== undefined);
  if (present.length === 0) return { kind: 'empty' };

  const single = (key: string) => {
    const value = params[key];
    return Array.isArray(value) ? undefined : value;
  };
  const unknown = present.filter((key) => !known.has(key));
  const fields = [...unknown];
  if (single('v') !== '1') fields.push('v');

  const parsed = comparisonRequestSchema.safeParse({
    listingIds: single('ids')?.split(',') ?? [],
    from: single('from'),
    to: single('to'),
    mode: single('mode'),
    currency: single('ccy'),
  });
  if (!parsed.success) {
    const names: Record<string, string> = { listingIds: 'ids', currency: 'ccy' };
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? 'ids');
      fields.push(names[key] ?? key);
    }
  }
  if (fields.length > 0 || !parsed.success) {
    return { kind: 'invalid', fields: [...new Set(fields)] };
  }
  return { kind: 'valid', request: parsed.data };
}

/** Serializes a comparison request into share-state parameters. */
export function toShareParams(request: ComparisonRequest): ShareParams {
  return {
    v: '1',
    ids: request.listingIds.join(','),
    from: request.from,
    to: request.to,
    mode: request.mode,
    ccy: request.currency,
  };
}
