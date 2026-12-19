import type { TelemetryState } from "@pryladova/shared";
import { notifyManager, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { resetHistoryDayOffsetStore } from "@/lib/history-day-url";
import { createQueryClient } from "@/lib/query-client";
import { useHistory } from "./use-history.js";

const telemetry = (appName: string, capturedAt: string): TelemetryState => ({
  appName,
  windowTitle: "window",
  capturedAt,
  receivedAt: capturedAt,
  classification: null,
  classificationStatus: "disabled",
  host: null,
});

const jsonResponse = (entries: { appName: string; durationSec: number }[]) => ({
  ok: true,
  json: async () => ({ entries }),
});

let historyApi: ReturnType<typeof useHistory> | null = null;
let setHistoryTelemetry: (next: TelemetryState) => void = () => {};
let setHistoryStreamConnected: (connected: boolean) => void = () => {};

const HistoryProbe = ({ initialStreamConnected = true }: { initialStreamConnected?: boolean }) => {
  const [current, setCurrent] = useState(telemetry("Edge", "2026-10-19T12:00:00.000Z"));
  const [streamConnected, setStreamConnected] = useState(initialStreamConnected);
  setHistoryTelemetry = setCurrent;
  setHistoryStreamConnected = setStreamConnected;
  historyApi = useHistory(true, current, null, streamConnected);
  return createElement("p", { "data-testid": "entries" }, JSON.stringify(historyApi.history));
};

describe("useHistory", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeAll(() => {
    notifyManager.setScheduler((callback) => {
      act(() => {
        callback();
      });
    });
  });

  afterAll(() => {
    notifyManager.setScheduler((callback) => {
      setTimeout(callback, 0);
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetHistoryDayOffsetStore();
  });

  const renderHistory = (initialStreamConnected = true) => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const client = createQueryClient();

    historyApi = null;

    const probe = () =>
      createElement(
        QueryClientProvider,
        { client },
        createElement(HistoryProbe, { initialStreamConnected }),
      );

    return {
      probe,
      read: () => {
        if (!historyApi) {
          throw new Error("history hook did not render");
        }
        return historyApi;
      },
      setTelemetry: (next: TelemetryState) => {
        setHistoryTelemetry(next);
      },
      setStreamConnected: (connected: boolean) => {
        setHistoryStreamConnected(connected);
      },
    };
  };

  it("does not apply telemetry updates on a past day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 0));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const from = new URL(String(input), "http://localhost").searchParams.get("from");
      const fromDate = from ? new Date(from) : null;
      if (fromDate?.getDate() === 18) {
        return jsonResponse([{ appName: "Notes", durationSec: 40 }]);
      }
      return jsonResponse([{ appName: "Code", durationSec: 100 }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const harness = renderHistory();
    await act(async () => {
      root.render(createElement(harness.probe));
    });

    expect(harness.read().isToday).toBe(true);
    expect(harness.read().canStepForward).toBe(false);

    await act(async () => {
      harness.read().stepDay(-1);
    });

    expect(harness.read().isToday).toBe(false);
    expect(harness.read().canStepForward).toBe(true);
    expect(harness.read().history).toEqual({
      status: "ready",
      label: harness.read().dayLabel,
      entries: [{ appName: "Notes", durationSec: 40 }],
      spans: [],
    });

    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 5));
    await act(async () => {
      harness.setTelemetry(telemetry("Edge", "2026-10-19T12:00:05.000Z"));
    });

    expect(harness.read().history).toEqual({
      status: "ready",
      label: harness.read().dayLabel,
      entries: [{ appName: "Notes", durationSec: 40 }],
      spans: [],
    });
  });

  it("keeps the cached day on screen while a stale today refetch is in flight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 0));

    let todayCalls = 0;
    let releaseToday: (() => void) | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const from = new URL(String(input), "http://localhost").searchParams.get("from");
        const fromDate = from ? new Date(from) : null;
        if (fromDate?.getDate() === 18) {
          return jsonResponse([{ appName: "Notes", durationSec: 40 }]);
        }
        todayCalls += 1;
        if (todayCalls > 1) {
          await new Promise<void>((resolve) => {
            releaseToday = resolve;
          });
          return jsonResponse([{ appName: "Code", durationSec: 150 }]);
        }
        return jsonResponse([{ appName: "Code", durationSec: 100 }]);
      }),
    );

    const harness = renderHistory();
    await act(async () => {
      root.render(createElement(harness.probe));
    });

    await act(async () => {
      harness.read().stepDay(-1);
    });
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Notes", durationSec: 40 }],
    });

    vi.setSystemTime(new Date(2026, 9, 19, 12, 6, 0));
    await act(async () => {
      harness.read().stepDay(1);
    });
    expect(todayCalls).toBe(2);
    expect(releaseToday).toBeTypeOf("function");
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Code", durationSec: 100 }],
    });

    await act(async () => {
      harness.setTelemetry(telemetry("Edge", "2026-10-19T12:00:05.000Z"));
    });
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: expect.arrayContaining([expect.objectContaining({ appName: "Code" })]),
    });

    await act(async () => {
      releaseToday?.();
    });
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Code", durationSec: 150 }],
    });
  });

  it("preserves live telemetry while a manual refresh is in flight", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-19T12:00:00.000Z"));

    let calls = 0;
    let releaseRefresh: (() => void) | null = null;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        calls += 1;
        if (calls === 2) {
          await new Promise<void>((resolve) => {
            releaseRefresh = resolve;
          });
          return jsonResponse([{ appName: "Code", durationSec: 110 }]);
        }
        return jsonResponse([{ appName: "Code", durationSec: 100 }]);
      }),
    );

    const harness = renderHistory();
    await act(async () => {
      root.render(createElement(harness.probe));
    });

    vi.setSystemTime(new Date("2026-10-19T12:00:05.000Z"));
    await act(async () => {
      harness.setTelemetry(telemetry("Notes", "2026-10-19T12:00:05.000Z"));
    });
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: expect.arrayContaining([
        expect.objectContaining({ appName: "Edge", durationSec: 5 }),
      ]),
    });

    let refreshPromise: Promise<void> | undefined;
    await act(async () => {
      refreshPromise = harness.read().refreshHistory();
    });

    expect(harness.read().refreshing).toBe(true);
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: expect.arrayContaining([
        expect.objectContaining({ appName: "Edge", durationSec: 5 }),
      ]),
    });

    await act(async () => {
      releaseRefresh?.();
      await refreshPromise;
    });

    expect(harness.read().refreshing).toBe(false);
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Code", durationSec: 110 }],
    });
  });

  it("keeps today's live session when returning from another day", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 0));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const from = new URL(String(input), "http://localhost").searchParams.get("from");
      const fromDate = from ? new Date(from) : null;
      if (fromDate?.getDate() === 18) {
        return jsonResponse([]);
      }
      return jsonResponse([{ appName: "Code", durationSec: 100 }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const harness = renderHistory();
    await act(async () => {
      root.render(createElement(harness.probe));
    });

    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 5));
    await act(async () => {
      harness.setTelemetry(telemetry("Notes", "2026-10-19T12:00:05.000Z"));
    });
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: expect.arrayContaining([
        expect.objectContaining({ appName: "Edge" }),
        expect.objectContaining({ appName: "Code", durationSec: 100 }),
      ]),
    });

    await act(async () => {
      harness.read().stepDay(-1);
    });
    expect(harness.read().history.status).not.toBe("ready");

    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 12));
    await act(async () => {
      harness.setTelemetry(telemetry("Edge", "2026-10-19T12:00:12.000Z"));
    });

    await act(async () => {
      harness.read().stepDay(1);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(harness.read().history.status).not.toBe("empty");
    expect(harness.read().history.status).not.toBe("loading");
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: expect.arrayContaining([
        expect.objectContaining({ appName: "Code", durationSec: 100 }),
        expect.objectContaining({ appName: "Edge" }),
      ]),
    });
  });

  it("reuses a loaded day and refetches today only after it goes stale", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 0));

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const from = new URL(String(input), "http://localhost").searchParams.get("from");
      const fromDate = from ? new Date(from) : null;
      if (fromDate?.getDate() === 18) {
        return jsonResponse([{ appName: "Notes", durationSec: 40 }]);
      }
      return jsonResponse([{ appName: "Code", durationSec: 100 }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const harness = renderHistory();
    await act(async () => {
      root.render(createElement(harness.probe));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      harness.read().stepDay(-1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Notes", durationSec: 40 }],
    });

    await act(async () => {
      harness.read().stepDay(1);
    });
    await act(async () => {
      harness.read().stepDay(-1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Notes", durationSec: 40 }],
    });

    vi.setSystemTime(new Date(2026, 9, 19, 12, 6, 0));
    await act(async () => {
      harness.read().stepDay(1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Code", durationSec: 100 }],
    });

    await act(async () => {
      harness.read().stepDay(-1);
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("refetches an errored history query when streamConnected recovers and skips when healthy", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 19, 12, 0, 0));

    let shouldFail = true;
    const fetchMock = vi.fn(async () => {
      if (shouldFail) {
        return {
          ok: false,
          status: 500,
          json: async () => ({ message: "API unavailable" }),
        };
      }
      return jsonResponse([{ appName: "Code", durationSec: 120 }]);
    });
    vi.stubGlobal("fetch", fetchMock);

    const harness = renderHistory(false);
    await act(async () => {
      root.render(createElement(harness.probe));
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(harness.read().history).toEqual({
      status: "error",
      message: "API unavailable",
    });

    shouldFail = false;
    await act(async () => {
      harness.setStreamConnected(true);
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(harness.read().history).toMatchObject({
      status: "ready",
      entries: [{ appName: "Code", durationSec: 120 }],
    });

    // A brief disconnect/reconnect while healthy must not refetch again
    await act(async () => {
      harness.setStreamConnected(false);
    });
    await act(async () => {
      harness.setStreamConnected(true);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
