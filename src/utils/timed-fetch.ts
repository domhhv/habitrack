const SLOW_REQUEST_MS = 1000;

const isTimingLogged = () => {
  return (
    typeof process !== 'undefined' && process.env.LOG_SUPABASE_TIMING === '1'
  );
};

const describeRequest = (input: RequestInfo | URL, init?: RequestInit) => {
  const request = input instanceof Request ? input : null;
  const url = new URL(request?.url ?? String(input));
  const method = init?.method ?? request?.method ?? 'GET';

  return `${method} ${url.pathname}`;
};

/**
 * A `fetch` for the server's Supabase clients that logs how long each call took: a warning for
 * calls slower than a second, which shows up in the Vercel logs, and every call when
 * `LOG_SUPABASE_TIMING=1`. Only the method and path are logged, never the query or the body.
 */
export const createTimedFetch = (requestPath: string): typeof fetch => {
  return async (input, init) => {
    const startedAt = performance.now();

    const describe = () => {
      return `[supabase] ${describeRequest(input, init)} for ${requestPath}`;
    };

    try {
      const response = await fetch(input, init);
      const ms = Math.round(performance.now() - startedAt);

      if (ms >= SLOW_REQUEST_MS) {
        console.warn(`${describe()}: ${response.status} in ${ms} ms (slow)`);
      } else if (isTimingLogged()) {
        console.info(`${describe()}: ${response.status} in ${ms} ms`);
      }

      return response;
    } catch (error) {
      const ms = Math.round(performance.now() - startedAt);

      console.warn(`${describe()}: failed after ${ms} ms`);

      throw error;
    }
  };
};
