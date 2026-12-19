import type { HistoryEntry, HistoryResponse, HistorySpan, TelemetryState } from "@pryladova/shared";
import { useQuery } from "@tanstack/react-query";
import {
  startTransition,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  clampHistoryDayOffset,
  fetchHistory,
  formatLocalDayLabel,
  HISTORY_DAY_LOOKBACK,
  localDayUtcRange,
  shiftLocalDay,
} from "@/lib/history";
import {
  getHistoryDayOffsetServerSnapshot,
  readHistoryDayOffsetFromUrl,
  subscribeHistoryDayOffset,
  writeHistoryDayOffsetToUrl,
} from "@/lib/history-day-url";
import {
  applyTelemetryUpdate,
  createHistorySession,
  type HistorySession,
  projectLiveHistory,
  projectLiveSpans,
  STALE_INPUT_MS,
  type TelemetryFocus,
} from "@/lib/history-live";
import { queryKeys } from "@/lib/query-keys";
import { getWallClockMs, getWallClockServerMs, subscribeWallClock } from "@/lib/wall-clock";

export type HistoryState =
  | { status: "loading" }
  | { status: "ready"; label: string; entries: HistoryEntry[]; spans: HistorySpan[] }
  | { status: "empty"; label: string }
  | { status: "error"; message: string };

type HistorySnapshot = {
  result: HistoryResponse;
  snapshotAtMs: number;
  focus: TelemetryFocus | null;
};

type HistoryFetchState =
  | { kind: "idle" }
  | { kind: "error"; message: string; label: string }
  | { kind: "ready"; session: HistorySession; label: string };

type TodayLiveSession = {
  from: string;
  to: string;
  dataUpdatedAt: number;
  session: HistorySession;
};

const projectState = (
  session: HistorySession,
  label: string,
  nowMs: number,
  liveCapMs: number | null,
): HistoryState => {
  const entries = projectLiveHistory(session.tracker, nowMs, liveCapMs ?? undefined);
  if (entries.length === 0) {
    return { status: "empty", label };
  }
  return {
    status: "ready",
    label,
    entries,
    spans: projectLiveSpans(session.spans, nowMs, liveCapMs, session.dayEndMs),
  };
};

const noopSubscribe = () => () => {};

const focusFrom = (telemetry: TelemetryState | null): TelemetryFocus | null =>
  telemetry ? { appName: telemetry.appName, capturedAt: telemetry.capturedAt } : null;

const sessionFromSnapshot = (snapshot: HistorySnapshot, dayEndIso: string): HistorySession =>
  createHistorySession(
    snapshot.result.entries,
    snapshot.snapshotAtMs,
    snapshot.focus,
    snapshot.result.spans,
    Date.parse(dayEndIso),
  );

const todayLiveMatches = (
  live: TodayLiveSession | null,
  from: string,
  to: string,
  dataUpdatedAt: number,
): live is TodayLiveSession =>
  live !== null && live.from === from && live.to === to && live.dataUpdatedAt === dataUpdatedAt;

export const useHistory = (
  enabled: boolean,
  telemetry: TelemetryState | null,
  liveCapMs: number | null = null,
  streamConnected = true,
) => {
  const dayOffset = useSyncExternalStore(
    subscribeHistoryDayOffset,
    readHistoryDayOffsetFromUrl,
    getHistoryDayOffsetServerSnapshot,
  );
  const nowMs = useSyncExternalStore(
    enabled ? subscribeWallClock : noopSubscribe,
    getWallClockMs,
    getWallClockServerMs,
  );
  const [fetchState, setFetchState] = useState<HistoryFetchState>({ kind: "idle" });
  const [todayLive, setTodayLive] = useState<TodayLiveSession | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const telemetryRef = useRef(telemetry);
  const wasStreamConnectedRef = useRef(streamConnected);

  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);

  const calendarNow = new Date(nowMs);
  const selectedDay = shiftLocalDay(dayOffset, calendarNow);
  const dayLabel = formatLocalDayLabel(selectedDay);
  const isToday = dayOffset === 0;
  const dayRange = localDayUtcRange(selectedDay);
  const { from, to } = dayRange;

  const historyQuery = useQuery({
    queryKey: queryKeys.history(from, to),
    enabled,
    // Closed days stay cached for the session. Today is fresh for the idle
    // window, so stepping away and back does not refetch; a later return does.
    // gcTime keeps an off-screen day in cache — the default drops it after 5
    // minutes even when the snapshot is still fresh. Manual refresh always
    // hits the network.
    staleTime: isToday ? STALE_INPUT_MS : Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    queryFn: async (): Promise<HistorySnapshot> => {
      const snapshotAtMs = Date.now();
      const focus = dayOffset === 0 ? focusFrom(telemetryRef.current) : null;
      const result = await fetchHistory(from, to);
      return { result, snapshotAtMs, focus };
    },
  });

  useEffect(() => {
    if (!enabled) {
      setHasLoaded(false);
      setFetchState({ kind: "idle" });
      setTodayLive(null);
      return;
    }

    if (historyQuery.isFetching) {
      return;
    }

    if (historyQuery.isError) {
      const message =
        historyQuery.error instanceof Error ? historyQuery.error.message : "Unknown error";
      setFetchState({ kind: "error", message, label: dayLabel });
      return;
    }

    // dataUpdatedAt moves on a manual refetch when the payload is unchanged.
    if (!historyQuery.data || historyQuery.dataUpdatedAt === 0) {
      return;
    }

    setHasLoaded(true);
    if (isToday && todayLiveMatches(todayLive, from, to, historyQuery.dataUpdatedAt)) {
      setFetchState({
        kind: "ready",
        label: dayLabel,
        session: todayLive.session,
      });
      return;
    }

    const session = sessionFromSnapshot(historyQuery.data, to);
    if (isToday) {
      setTodayLive({
        from,
        to,
        dataUpdatedAt: historyQuery.dataUpdatedAt,
        session,
      });
    }
    setFetchState({
      kind: "ready",
      label: dayLabel,
      session,
    });
  }, [
    enabled,
    historyQuery.data,
    historyQuery.dataUpdatedAt,
    historyQuery.isFetching,
    historyQuery.isError,
    historyQuery.error,
    dayLabel,
    from,
    to,
    isToday,
    todayLive,
  ]);

  useEffect(() => {
    if (!enabled || !telemetry) {
      return;
    }

    startTransition(() => {
      setTodayLive((current) =>
        current
          ? {
              ...current,
              session: applyTelemetryUpdate(current.session, {
                appName: telemetry.appName,
                capturedAt: telemetry.capturedAt,
              }),
            }
          : current,
      );
      if (!isToday) {
        return;
      }
      setFetchState((current) =>
        current.kind === "ready" && current.label === dayLabel
          ? {
              ...current,
              session: applyTelemetryUpdate(current.session, {
                appName: telemetry.appName,
                capturedAt: telemetry.capturedAt,
              }),
            }
          : current,
      );
    });
  }, [enabled, isToday, telemetry, dayLabel]);

  const refetchOnReconnect = useEffectEvent(() => {
    if (historyQuery.isError && !historyQuery.isFetching) {
      void historyQuery.refetch();
    }
  });

  useEffect(() => {
    const wasConnected = wasStreamConnectedRef.current;
    wasStreamConnectedRef.current = streamConnected;
    if (enabled && !wasConnected && streamConnected) {
      refetchOnReconnect();
    }
  }, [enabled, streamConnected]);

  const refreshHistory = async (): Promise<void> => {
    setRefreshing(true);
    try {
      await historyQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const stepDay = (direction: -1 | 1) => {
    startTransition(() => {
      writeHistoryDayOffsetToUrl(clampHistoryDayOffset(dayOffset + direction));
    });
  };

  const selectedDayHasData = Boolean(historyQuery.data && historyQuery.dataUpdatedAt !== 0);
  const awaitingSnapshot = enabled && !selectedDayHasData && !historyQuery.isError && !refreshing;
  const cachedSnapshot =
    historyQuery.data && historyQuery.dataUpdatedAt !== 0 && !historyQuery.isError
      ? historyQuery.data
      : null;
  const liveToday =
    isToday && todayLiveMatches(todayLive, from, to, historyQuery.dataUpdatedAt) ? todayLive : null;

  let history: HistoryState;
  if (!enabled) {
    history = { status: "empty", label: dayLabel };
  } else if (awaitingSnapshot) {
    history = { status: "loading" };
  } else if (fetchState.kind === "error" && fetchState.label === dayLabel) {
    history = { status: "error", message: fetchState.message };
  } else if (liveToday) {
    history = projectState(liveToday.session, dayLabel, nowMs, liveCapMs);
  } else if (isToday && cachedSnapshot) {
    history = projectState(sessionFromSnapshot(cachedSnapshot, to), dayLabel, nowMs, liveCapMs);
  } else if (fetchState.kind === "ready" && fetchState.label === dayLabel) {
    history = projectState(fetchState.session, dayLabel, nowMs, liveCapMs);
  } else if (cachedSnapshot) {
    history = projectState(sessionFromSnapshot(cachedSnapshot, to), dayLabel, nowMs, liveCapMs);
  } else {
    history = { status: "loading" };
  }

  return {
    history,
    dayLabel,
    dayRange,
    isToday,
    canStepBack: dayOffset > -HISTORY_DAY_LOOKBACK,
    canStepForward: dayOffset < 0,
    stepDay,
    refreshHistory,
    refreshing,
    hasLoaded,
  };
};
