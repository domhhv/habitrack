import {
  parseCookieHeader,
  type CookieOptions,
  createServerClient,
  serializeCookieHeader,
} from '@supabase/ssr';
import type { MiddlewareFunction } from 'react-router';

import type { Database } from '@db-types';

import { supabaseContext } from './route-context';
import { createTimedFetch } from './timed-fetch';

const PREFETCH_MAX_AGE_SECONDS = 10;
const SLOW_RESPONSE_MS = 2000;

const isPrefetchRequest = (request: Request) => {
  return [
    request.headers.get('Sec-Purpose'),
    request.headers.get('Purpose'),
  ].some((purpose) => {
    return purpose?.includes('prefetch');
  });
};

type CookieToSet = {
  name: string;
  options: CookieOptions;
  value: string;
};

/**
 * Gives every server request its own Supabase client that reads the session from the request
 * cookies. Nothing reads the session up front, so a token refresh only happens once server code
 * asks for the user, and the cookies it writes are sent back with the response.
 *
 * App responses depend on the visitor's session, so a response without its own Cache-Control is
 * marked `private, no-store`, which keeps shared and browser caches from serving it again. A link
 * prefetch (`Sec-Purpose: prefetch`) is kept privately for a few seconds instead, so the navigation
 * that follows it can reuse the response.
 */
export const supabaseMiddleware: MiddlewareFunction<Response> = async (
  { context, request },
  next
) => {
  const cookiesToSet: CookieToSet[] = [];
  const headersToSet = new Map<string, string>();
  const startedAt = performance.now();
  const requestPath = `${request.method} ${new URL(request.url).pathname}`;

  context.set(
    supabaseContext,
    createServerClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { fetch: createTimedFetch(requestPath) },
      cookies: {
        getAll: () => {
          return parseCookieHeader(request.headers.get('Cookie') ?? '');
        },
        setAll: (cookies, headers) => {
          cookiesToSet.push(...cookies);
          Object.entries(headers).forEach(([name, value]) => {
            headersToSet.set(name, value);
          });
        },
      },
    })
  );

  const response = await next();
  const ms = Math.round(performance.now() - startedAt);

  if (ms >= SLOW_RESPONSE_MS) {
    console.warn(
      `[request] ${requestPath}: ${response.status} in ${ms} ms (slow)`
    );
  } else if (process.env.LOG_SUPABASE_TIMING === '1') {
    console.info(`[request] ${requestPath}: ${response.status} in ${ms} ms`);
  }

  cookiesToSet.forEach(({ name, options, value }) => {
    response.headers.append(
      'Set-Cookie',
      serializeCookieHeader(name, value, options)
    );
  });
  headersToSet.forEach((value, name) => {
    response.headers.set(name, value);
  });

  if (!response.headers.has('Cache-Control')) {
    response.headers.set(
      'Cache-Control',
      isPrefetchRequest(request)
        ? `private, max-age=${PREFETCH_MAX_AGE_SECONDS}`
        : 'private, no-store'
    );
  }

  return response;
};
