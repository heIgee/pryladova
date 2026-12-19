const UPSTREAM_FETCH_TIMEOUT_MS = 8_000;
export const UPSTREAM_LLM_TIMEOUT_MS = 20_000;
export const UPSTREAM_FETCH_RETRIES = 2;
export const CIRCUIT_BREAKER_FAILURE_THRESHOLD = 5;
export const CIRCUIT_BREAKER_OPEN_MS = 30_000;
export const CACHE_TTL_JITTER_RATIO = 0.1;

export class CircuitOpenError extends Error {
  constructor() {
    super("Circuit breaker is open");
    this.name = "CircuitOpenError";
  }
}

export type CircuitBreaker = {
  execute: <T>(operation: () => Promise<T>, isFailure?: (result: T) => boolean) => Promise<T>;
};

export type CircuitBreakerOptions = {
  failureThreshold?: number;
  openMs?: number;
  now?: () => number;
};

export type FetchUpstreamOptions = {
  timeoutMs?: number;
  retries?: number;
  breaker?: CircuitBreaker;
};

type BreakerStatus = "closed" | "open" | "half_open";

export const isRetryableHttpStatus = (status: number): boolean =>
  status === 408 || status === 429 || status >= 500;

export const jitterTtlMs = (ttlMs: number, random: () => number = Math.random): number => {
  const spread = ttlMs * CACHE_TTL_JITTER_RATIO;
  return Math.round(ttlMs + (random() * 2 - 1) * spread);
};

export const createCircuitBreaker = (options: CircuitBreakerOptions = {}): CircuitBreaker => {
  const failureThreshold = options.failureThreshold ?? CIRCUIT_BREAKER_FAILURE_THRESHOLD;
  const openMs = options.openMs ?? CIRCUIT_BREAKER_OPEN_MS;
  const now = options.now ?? Date.now;

  let status: BreakerStatus = "closed";
  let consecutiveFailures = 0;
  let openedAtMs = 0;
  let probeInFlight = false;

  const guard = (): void => {
    if (status === "open") {
      if (now() - openedAtMs >= openMs) {
        status = "half_open";
        probeInFlight = false;
      } else {
        throw new CircuitOpenError();
      }
    }

    if (status === "half_open") {
      if (probeInFlight) {
        throw new CircuitOpenError();
      }
      probeInFlight = true;
    }
  };

  const recordSuccess = (): void => {
    consecutiveFailures = 0;
    status = "closed";
    probeInFlight = false;
  };

  const recordFailure = (): void => {
    consecutiveFailures += 1;
    probeInFlight = false;
    if (status === "half_open" || consecutiveFailures >= failureThreshold) {
      status = "open";
      openedAtMs = now();
    }
  };

  return {
    execute: async <T>(
      operation: () => Promise<T>,
      isFailure?: (result: T) => boolean,
    ): Promise<T> => {
      guard();
      try {
        const result = await operation();
        if (isFailure?.(result)) {
          recordFailure();
        } else {
          recordSuccess();
        }
        return result;
      } catch (error: unknown) {
        recordFailure();
        throw error;
      }
    },
  };
};

const mergeAbortSignals = (
  timeoutSignal: AbortSignal,
  existing: AbortSignal | null | undefined,
): AbortSignal => {
  if (existing == null) {
    return timeoutSignal;
  }
  return AbortSignal.any([existing, timeoutSignal]);
};

const cancelResponseBody = async (response: Response): Promise<void> => {
  const body = response.body;
  if (body == null) {
    return;
  }
  await body.cancel();
};

const fetchWithTimeout = async (
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  timeoutMs: number,
): Promise<Response> => {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  return fetch(input, {
    ...init,
    signal: mergeAbortSignals(timeoutSignal, init?.signal),
  });
};

const fetchWithRetry = async (
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  timeoutMs: number,
  retriesRemaining: number,
): Promise<Response> => {
  try {
    const response = await fetchWithTimeout(input, init, timeoutMs);
    if (retriesRemaining > 0 && isRetryableHttpStatus(response.status)) {
      await cancelResponseBody(response);
      return fetchWithRetry(input, init, timeoutMs, retriesRemaining - 1);
    }
    return response;
  } catch (error: unknown) {
    if (retriesRemaining > 0) {
      return fetchWithRetry(input, init, timeoutMs, retriesRemaining - 1);
    }
    throw error;
  }
};

export const fetchUpstream = async (
  input: Parameters<typeof fetch>[0],
  init: RequestInit | undefined,
  options: FetchUpstreamOptions = {},
): Promise<Response> => {
  const timeoutMs = options.timeoutMs ?? UPSTREAM_FETCH_TIMEOUT_MS;
  const retries = options.retries ?? UPSTREAM_FETCH_RETRIES;
  const run = (): Promise<Response> => fetchWithRetry(input, init, timeoutMs, retries);

  if (options.breaker === undefined) {
    return run();
  }

  return options.breaker.execute(run, (response) => isRetryableHttpStatus(response.status));
};
