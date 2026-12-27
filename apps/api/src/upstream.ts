/** Raised for any upstream failure. Its message never reaches clients or logs. */
export class UpstreamError extends Error {
  // Plain fields, not parameter properties: `node src/server.ts` only strips types (D32).
  readonly source: 'tiingo' | 'ecb' | 'rba';
  readonly reason: 'status' | 'network' | 'timeout' | 'too_large' | 'invalid';
  readonly status: number | undefined;

  constructor(source: UpstreamError['source'], reason: UpstreamError['reason'], status?: number) {
    super(`${source} upstream ${reason}${status === undefined ? '' : ` ${status}`}`);
    this.name = 'UpstreamError';
    this.source = source;
    this.reason = reason;
    this.status = status;
  }
}

export type Fetch = typeof fetch;

export interface UpstreamRequest {
  source: UpstreamError['source'];
  url: URL;
  headers: Record<string, string>;
  allowedOrigin: string;
  timeoutMs: number;
  maxBytes: number;
  /** Statuses returned as an empty body instead of an error, e.g. 404 for no data. */
  emptyStatuses?: readonly number[];
}

/**
 * GETs a documented upstream URL with a timeout, no redirects and a size cap.
 * Returns the body text, or `undefined` for an allowed empty status.
 */
export async function getText(fetchImpl: Fetch, request: UpstreamRequest) {
  const bytes = await getBytes(fetchImpl, request);
  return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
}

export async function getBytes(fetchImpl: Fetch, request: UpstreamRequest) {
  const { source, url } = request;
  if (url.origin !== request.allowedOrigin) throw new UpstreamError(source, 'invalid');

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: request.headers,
      redirect: 'error',
      signal: AbortSignal.timeout(request.timeoutMs),
    });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    throw new UpstreamError(source, timedOut ? 'timeout' : 'network');
  }

  if (request.emptyStatuses?.includes(response.status)) {
    await response.body?.cancel();
    return undefined;
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new UpstreamError(source, 'status', response.status);
  }
  try {
    return await readCapped(response, request.maxBytes, source);
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    const timedOut = error instanceof DOMException && error.name === 'TimeoutError';
    throw new UpstreamError(source, timedOut ? 'timeout' : 'network');
  }
}

async function readCapped(response: Response, maxBytes: number, source: UpstreamError['source']) {
  const declared = Number(response.headers.get('Content-Length') ?? '0');
  if (declared > maxBytes) {
    await response.body?.cancel();
    throw new UpstreamError(source, 'too_large');
  }
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new UpstreamError(source, 'too_large');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}
