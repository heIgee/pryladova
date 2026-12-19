import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CACHE_TTL_JITTER_RATIO,
  CIRCUIT_BREAKER_FAILURE_THRESHOLD,
  CIRCUIT_BREAKER_OPEN_MS,
  CircuitOpenError,
  createCircuitBreaker,
  fetchUpstream,
  isRetryableHttpStatus,
  jitterTtlMs,
  UPSTREAM_FETCH_RETRIES,
} from "./upstream.logic.js";

describe("jitterTtlMs", () => {
  it("stays within +/- 10% of the base TTL", () => {
    const ttlMs = 10 * 60 * 1000;
    expect(jitterTtlMs(ttlMs, () => 0)).toBe(Math.round(ttlMs * (1 - CACHE_TTL_JITTER_RATIO)));
    expect(jitterTtlMs(ttlMs, () => 1)).toBe(Math.round(ttlMs * (1 + CACHE_TTL_JITTER_RATIO)));
    expect(jitterTtlMs(ttlMs, () => 0.5)).toBe(ttlMs);
  });
});

describe("isRetryableHttpStatus", () => {
  it("retries timeout, rate-limit, and server errors only", () => {
    expect(isRetryableHttpStatus(408)).toBe(true);
    expect(isRetryableHttpStatus(429)).toBe(true);
    expect(isRetryableHttpStatus(503)).toBe(true);
    expect(isRetryableHttpStatus(404)).toBe(false);
    expect(isRetryableHttpStatus(401)).toBe(false);
    expect(isRetryableHttpStatus(400)).toBe(false);
  });
});

describe("createCircuitBreaker", () => {
  it("opens after consecutive failures and half-opens after the cooldown", async () => {
    let nowMs = 0;
    const breaker = createCircuitBreaker({ now: () => nowMs });
    const fail = async (): Promise<never> => {
      throw new Error("upstream down");
    };

    await expect(breaker.execute(fail)).rejects.toThrow("upstream down");
    await expect(breaker.execute(fail)).rejects.toThrow("upstream down");
    await expect(breaker.execute(fail)).rejects.toThrow("upstream down");
    await expect(breaker.execute(fail)).rejects.toThrow("upstream down");
    await expect(breaker.execute(fail)).rejects.toThrow("upstream down");

    await expect(breaker.execute(async () => "ok")).rejects.toBeInstanceOf(CircuitOpenError);

    nowMs = CIRCUIT_BREAKER_OPEN_MS;
    await expect(breaker.execute(async () => "recovered")).resolves.toBe("recovered");
    await expect(breaker.execute(async () => "still-ok")).resolves.toBe("still-ok");
  });

  it("reopens when the half-open probe fails", async () => {
    let nowMs = 0;
    const breaker = createCircuitBreaker({
      now: () => nowMs,
      failureThreshold: 1,
      openMs: 1_000,
    });

    await expect(
      breaker.execute(async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    await expect(breaker.execute(async () => "blocked")).rejects.toBeInstanceOf(CircuitOpenError);

    nowMs = 1_000;
    await expect(
      breaker.execute(async () => {
        throw new Error("still down");
      }),
    ).rejects.toThrow("still down");
    await expect(breaker.execute(async () => "blocked")).rejects.toBeInstanceOf(CircuitOpenError);
  });

  it("resets consecutive failures after a success", async () => {
    const breaker = createCircuitBreaker({ failureThreshold: 2 });
    await expect(
      breaker.execute(async () => {
        throw new Error("once");
      }),
    ).rejects.toThrow("once");
    await expect(breaker.execute(async () => "ok")).resolves.toBe("ok");
    await expect(
      breaker.execute(async () => {
        throw new Error("again");
      }),
    ).rejects.toThrow("again");
    await expect(breaker.execute(async () => "ok")).resolves.toBe("ok");
  });
});

describe("fetchUpstream", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retries retryable HTTP statuses and then returns the last response", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 503, body: null })
      .mockResolvedValueOnce({ ok: false, status: 503, body: null })
      .mockResolvedValueOnce({ ok: true, status: 200, body: null });
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchUpstream("https://example.test/resource", undefined);
    expect(response.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1 + UPSTREAM_FETCH_RETRIES);
  });

  it("does not retry non-retryable HTTP statuses", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404, body: null });
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchUpstream("https://example.test/missing", undefined);
    expect(response.status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("retries network errors", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ ok: true, status: 200, body: null });
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchUpstream("https://example.test/resource", undefined);
    expect(response.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry when retries is 0", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503, body: null });
    vi.stubGlobal("fetch", fetchMock);

    const response = await fetchUpstream("https://example.test/token", undefined, { retries: 0 });
    expect(response.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("aborts the request when the timeout elapses", async () => {
    const fetchMock = vi.fn((_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(init.signal?.reason ?? new Error("aborted"));
        });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      fetchUpstream("https://example.test/slow", undefined, { timeoutMs: 20, retries: 0 }),
    ).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("opens the breaker after consecutive retryable failures", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503, body: null });
    vi.stubGlobal("fetch", fetchMock);
    const breaker = createCircuitBreaker();

    const failOnce = async (): Promise<void> => {
      const response = await fetchUpstream("https://example.test/resource", undefined, {
        breaker,
        retries: 0,
      });
      expect(response.status).toBe(503);
    };
    await failOnce();
    await failOnce();
    await failOnce();
    await failOnce();
    await failOnce();

    await expect(
      fetchUpstream("https://example.test/resource", undefined, { breaker, retries: 0 }),
    ).rejects.toBeInstanceOf(CircuitOpenError);
    expect(fetchMock).toHaveBeenCalledTimes(CIRCUIT_BREAKER_FAILURE_THRESHOLD);
  });
});
