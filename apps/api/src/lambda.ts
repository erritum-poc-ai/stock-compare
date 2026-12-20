import { createApp } from './app.ts';
import { RequestBudget } from './budget.ts';
import { createSyntheticFxSource, createSyntheticPriceSource } from './synthetic.ts';

export interface ApiGatewayHttpV2Event {
  rawPath: string;
  rawQueryString?: string;
  headers?: Record<string, string | undefined>;
  cookies?: string[];
  body?: string;
  isBase64Encoded?: boolean;
  requestContext: {
    domainName?: string;
    http: {
      method: string;
      path?: string;
    };
  };
}

export interface ApiGatewayHttpV2Response {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
  isBase64Encoded: boolean;
}

function parseCorsOrigins(raw: string | undefined): string[] {
  const value = raw?.trim();
  if (!value) return [];
  const origins = value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  for (const origin of origins) {
    const parsed = URL.parse(origin);
    if (!parsed || parsed.origin !== origin) {
      throw new Error('CORS_ALLOWED_ORIGINS must contain valid comma-separated origins.');
    }
  }
  return origins;
}

/**
 * AWS Lambda Event Function app for the public dev environment.
 * Hard-wired to zero-network synthetic fixtures so dev cannot redistribute
 * live market data or require external provider credentials.
 */
export function createDevLambdaApp(env: NodeJS.ProcessEnv = process.env) {
  return createApp({
    logRequest: (entry) => console.info(JSON.stringify({ ...entry, mode: 'synthetic-dev' })),
    prices: createSyntheticPriceSource(),
    fx: createSyntheticFxSource(),
    budget: new RequestBudget({ perHour: 500, perDay: 5_000 }),
    corsOrigins: parseCorsOrigins(env.CORS_ALLOWED_ORIGINS),
  });
}

/** Adapts an API Gateway HTTP API v2 event to the standard Web Fetch Hono app. */
export function createHttpV2Handler(app: {
  fetch: (req: Request) => Response | Promise<Response>;
}) {
  return async (event: ApiGatewayHttpV2Event): Promise<ApiGatewayHttpV2Response> => {
    const host = event.requestContext.domainName ?? 'localhost';
    const query = event.rawQueryString ? `?${event.rawQueryString}` : '';
    const url = `https://${host}${event.rawPath}${query}`;

    const headers = new Headers();
    for (const [key, value] of Object.entries(event.headers ?? {})) {
      if (value !== undefined) headers.set(key, value);
    }
    if (event.cookies?.length) headers.set('cookie', event.cookies.join('; '));

    const method = event.requestContext.http.method.toUpperCase();
    const hasBody = event.body !== undefined && method !== 'GET' && method !== 'HEAD';
    const body = hasBody
      ? event.isBase64Encoded
        ? Buffer.from(event.body!, 'base64')
        : event.body
      : undefined;

    const response = await app.fetch(new Request(url, { method, headers, body }));
    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });

    return {
      statusCode: response.status,
      headers: responseHeaders,
      body: await response.text(),
      isBase64Encoded: false,
    };
  };
}

export const handler = createHttpV2Handler(createDevLambdaApp());
