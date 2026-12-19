import type { HistoryEntry, HistorySpan, HistorySpanCloseReason } from "@pryladova/shared";
import { ChevronLeft, ChevronRight, Clock3, RefreshCw } from "lucide-react";
import { type MouseEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { BentoTileHeader } from "@/components/tiles/bento-tile-header";
import {
  bentoTileBodyClassName,
  bentoTileBodyClipClassName,
  bentoTileCardClassName,
  bentoTileLucideIconClassName,
} from "@/components/tiles/bento-tile-header-layout";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton, skeletonSize } from "@/components/ui/skeleton";
import { useBentoTileSize } from "@/hooks/use-bento-tile-size";
import type { HistoryState } from "@/hooks/use-history";
import { integrationListCap } from "@/lib/bento-tile-variants";
import { headerIconButtonSmClassName } from "@/lib/header-chrome";
import {
  fitHistoryRows,
  formatAppCount,
  formatDurationSec,
  gapForHistoryRowCount,
  partitionHistoryEntries,
  summarizeHistoryEntries,
} from "@/lib/history";
import { cn } from "@/lib/utils";

const NOW_CHIP_CLASS =
  "inline-flex h-5 min-w-9 shrink-0 items-center justify-center rounded-md px-2 text-micro font-medium leading-none";

const APP_SHADE_BAR_CLASS = [
  "bg-primary",
  "bg-muted-foreground",
  "bg-ring",
  "bg-primary/60",
] as const;

const APP_SHADE_VARS = ["--primary", "--muted-foreground", "--ring", "--primary"] as const;

const APP_SHADE_ALPHA = [1, 1, 1, 0.6] as const;

const shadeIndexForRank = (rank: number): number => rank % APP_SHADE_BAR_CLASS.length;

const shadeIndexForApp = (appName: string, rankedNames: readonly string[]): number => {
  const rank = rankedNames.indexOf(appName);
  return shadeIndexForRank(rank < 0 ? rankedNames.length : rank);
};

const NowChipSlot = ({ active }: { active: boolean }) => (
  <span
    className={cn(
      NOW_CHIP_CLASS,
      active ? "bg-muted text-muted-foreground" : "pointer-events-none invisible",
    )}
    aria-hidden={!active}
  >
    Now
  </span>
);

const HistoryBarRow = ({
  appName,
  durationSec,
  switchCount = 0,
  widthPercent,
  shadeIndex,
  active = false,
  muted = false,
}: {
  appName: string;
  durationSec: number;
  switchCount?: number;
  widthPercent: number;
  shadeIndex: number;
  active?: boolean;
  muted?: boolean;
}) => (
  <li className="flex flex-col gap-1">
    <div className="flex items-center justify-between gap-3 text-caption">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium text-foreground">{appName}</span>
        <NowChipSlot active={active} />
      </div>
      <span className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground tabular-nums">
        <span
          className={cn("min-w-6 text-right", switchCount > 0 ? null : "invisible")}
          aria-hidden={switchCount <= 0}
        >
          {switchCount > 0 ? (
            <>
              <span aria-hidden="true">{switchCount}×</span>
              <span className="sr-only">
                {switchCount} {switchCount === 1 ? "focus change" : "focus changes"}
              </span>
            </>
          ) : (
            "0×"
          )}
        </span>
        <span>{formatDurationSec(durationSec)}</span>
      </span>
    </div>
    <div className={cn("h-2 rounded-full bg-muted", active && "ring-1 ring-primary/40")}>
      <div
        className={cn(
          "h-2 rounded-full",
          muted
            ? "bg-muted-foreground/40"
            : (APP_SHADE_BAR_CLASS[shadeIndex] ?? APP_SHADE_BAR_CLASS[0]),
        )}
        style={{ width: `${widthPercent}%` }}
      />
    </div>
  </li>
);

const stopTileDrag = (event: PointerEvent<HTMLSpanElement>) => {
  event.stopPropagation();
};

const DayChevron = ({
  direction,
  enabled,
  label,
  testId,
  onStep,
}: {
  direction: -1 | 1;
  enabled: boolean;
  label: string;
  testId: string;
  onStep: (direction: -1 | 1) => void;
}) => {
  const Icon = direction < 0 ? ChevronLeft : ChevronRight;
  return (
    <span className="inline-flex" onPointerDown={stopTileDrag}>
      <button
        type="button"
        disabled={!enabled}
        className={cn(
          "inline-flex size-11 items-center justify-center text-muted-foreground md:size-3.5",
          enabled ? "cursor-default hover:text-foreground" : "pointer-events-none opacity-30",
        )}
        aria-label={label}
        data-testid={testId}
        onClick={() => {
          onStep(direction);
        }}
      >
        <Icon className="size-3.5" aria-hidden="true" />
      </button>
    </span>
  );
};

const formatLocalClock = (date: Date): string =>
  new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(date);

type HistoryStripSlice = {
  appName: string;
  shadeIndex: number;
  startMs: number;
  endMs: number;
  closeReason?: HistorySpanCloseReason;
};

const CLOSE_REASON_LABELS: Record<HistorySpanCloseReason, string> = {
  stale: "went idle or offline",
  shutdown: "agent stopped",
};

const recordedHistorySpan = (spans: HistorySpan[]): { startMs: number; endMs: number } | null => {
  let startMs = Number.POSITIVE_INFINITY;
  let endMs = Number.NEGATIVE_INFINITY;
  for (const span of spans) {
    const start = Date.parse(span.startedAt);
    const end = Date.parse(span.endedAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      continue;
    }
    startMs = Math.min(startMs, start);
    endMs = Math.max(endMs, end);
  }
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
    return null;
  }
  return { startMs, endMs };
};

const buildHistoryStripSlices = (
  spans: HistorySpan[],
  rankedNames: readonly string[],
): HistoryStripSlice[] => {
  const slices: HistoryStripSlice[] = [];
  for (const span of spans) {
    const startMs = Date.parse(span.startedAt);
    const endMs = Date.parse(span.endedAt);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      continue;
    }
    slices.push({
      appName: span.appName,
      shadeIndex: shadeIndexForApp(span.appName, rankedNames),
      startMs,
      endMs,
      ...(span.closeReason ? { closeReason: span.closeReason } : {}),
    });
  }
  return slices;
};

const findHistoryStripSlice = (
  slices: HistoryStripSlice[],
  timeMs: number,
): HistoryStripSlice | null => {
  let low = 0;
  let high = slices.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const slice = slices[mid];
    if (!slice) {
      return null;
    }
    if (timeMs < slice.startMs) {
      high = mid - 1;
      continue;
    }
    if (timeMs >= slice.endMs) {
      low = mid + 1;
      continue;
    }
    return slice;
  }
  return null;
};

const shadeFillStyle = (canvas: HTMLCanvasElement, shadeIndex: number): string => {
  const token = APP_SHADE_VARS[shadeIndex] ?? APP_SHADE_VARS[0];
  const value = getComputedStyle(canvas).getPropertyValue(token).trim();
  return value.length > 0 ? value : getComputedStyle(canvas).color;
};

const paintHistoryStrip = (
  canvas: HTMLCanvasElement,
  slices: HistoryStripSlice[],
  dayStartMs: number,
  daySpanMs: number,
) => {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) {
    return;
  }
  const pixelRatio = window.devicePixelRatio || 1;
  const width = Math.round(rect.width * pixelRatio);
  const height = Math.round(rect.height * pixelRatio);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const context = canvas.getContext("2d");
  if (!context) {
    return;
  }
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, rect.width, rect.height);
  for (const slice of slices) {
    const x = ((slice.startMs - dayStartMs) / daySpanMs) * rect.width;
    const sliceWidth = ((slice.endMs - slice.startMs) / daySpanMs) * rect.width;
    context.fillStyle = shadeFillStyle(canvas, slice.shadeIndex);
    context.globalAlpha = APP_SHADE_ALPHA[slice.shadeIndex] ?? 1;
    context.fillRect(x, 0, Math.max(sliceWidth, 1), rect.height);
  }
  context.globalAlpha = 1;
};

const HistoryDayStrip = ({
  spans,
  dayRange,
  fitted,
  rankedNames,
}: {
  spans: HistorySpan[];
  dayRange: { from: string; to: string };
  fitted: boolean;
  rankedNames: readonly string[];
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoverTimeRef = useRef<number | null>(null);
  const [active, setActive] = useState<HistoryStripSlice | null>(null);
  const dayStart = new Date(dayRange.from);
  const dayEnd = new Date(dayRange.to);
  const dayStartMs = dayStart.getTime();
  const daySpanMs = Math.max(dayEnd.getTime() - dayStartMs, 1);
  const slices = buildHistoryStripSlices(spans, rankedNames);
  const recordedStartMs = slices[0]?.startMs ?? dayStartMs;
  const recordedEndMs = slices.at(-1)?.endMs ?? dayStartMs + daySpanMs;
  const canFit = slices.length > 0 && recordedEndMs - recordedStartMs < daySpanMs * 0.9;
  const viewStartMs = fitted && canFit ? recordedStartMs : dayStartMs;
  const viewSpanMs = Math.max(
    (fitted && canFit ? recordedEndMs : dayStartMs + daySpanMs) - viewStartMs,
    1,
  );

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const paint = () => {
      paintHistoryStrip(canvas, slices, viewStartMs, viewSpanMs);
    };
    paint();
    const observer = new ResizeObserver(paint);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
    };
  }, [slices, viewSpanMs, viewStartMs]);

  useLayoutEffect(() => {
    const hoverTime = hoverTimeRef.current;
    if (hoverTime === null) {
      return;
    }
    const nextSlices = buildHistoryStripSlices(spans, rankedNames);
    setActive((current) => {
      const next = findHistoryStripSlice(nextSlices, hoverTime);
      return current === next ? current : next;
    });
  }, [rankedNames, spans]);

  const trackClientX = (currentTarget: HTMLDivElement, clientX: number) => {
    const rect = currentTarget.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const timeMs = viewStartMs + ((clientX - rect.left) / rect.width) * viewSpanMs;
    hoverTimeRef.current = timeMs;
    const next = findHistoryStripSlice(slices, timeMs);
    setActive((current) => (current === next ? current : next));
  };

  const onMouseMove = (event: MouseEvent<HTMLDivElement>) => {
    trackClientX(event.currentTarget, event.clientX);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    trackClientX(event.currentTarget, event.clientX);
  };

  const clearTrack = () => {
    hoverTimeRef.current = null;
    setActive(null);
  };

  const center =
    active === null ? 0 : ((active.startMs + active.endMs) / 2 - viewStartMs) / viewSpanMs;
  const centerPercent = center * 100;
  let popupShift = "-50%";
  if (centerPercent < 12) {
    popupShift = "0%";
  } else if (centerPercent > 88) {
    popupShift = "-100%";
  }
  const durationSec = active ? Math.max(1, Math.round((active.endMs - active.startMs) / 1000)) : 0;
  const viewStartLabel = formatLocalClock(new Date(viewStartMs));
  const viewMidLabel = formatLocalClock(new Date(viewStartMs + viewSpanMs / 2));
  const viewEndLabel = formatLocalClock(new Date(viewStartMs + viewSpanMs));

  return (
    <div
      className="shrink-0 px-(--card-spacing) pt-(--card-spacing)"
      data-testid="history-day-strip"
    >
      <div className="relative">
        <div className="relative h-2 overflow-hidden rounded-full bg-muted">
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 size-full text-foreground"
            role="img"
            aria-label="Day timeline"
          />
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: one hit target for the whole day */}
        <div
          className="absolute inset-x-0 -top-3 h-8 touch-none"
          onMouseMove={onMouseMove}
          onMouseLeave={clearTrack}
          onPointerDown={onPointerMove}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => {
            if (event.pointerType !== "mouse") {
              clearTrack();
            }
          }}
          onPointerCancel={clearTrack}
        />
        {active ? (
          <div
            className="pointer-events-none absolute bottom-full z-20 mb-1.5 rounded-md bg-background px-2 py-1 shadow-lg ring-1 ring-border/60"
            style={{ left: `${centerPercent}%`, transform: `translateX(${popupShift})` }}
            data-testid="history-day-strip-popup"
          >
            <p className="truncate text-caption font-medium text-foreground">{active.appName}</p>
            <p className="text-micro whitespace-nowrap text-muted-foreground">
              {formatLocalClock(new Date(active.startMs))}–
              {formatLocalClock(new Date(active.endMs))} · {formatDurationSec(durationSec)}
            </p>
            {active.closeReason ? (
              <p
                className="text-micro whitespace-nowrap text-muted-foreground"
                data-testid="history-day-strip-close-reason"
              >
                Ended: {CLOSE_REASON_LABELS[active.closeReason]}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="mt-1 flex justify-between gap-2 text-micro whitespace-nowrap text-muted-foreground">
        <span>{viewStartLabel}</span>
        <span>{viewMidLabel}</span>
        <span>{viewEndLabel}</span>
      </div>
    </div>
  );
};

const HISTORY_SKELETON_ROWS = ["one", "two", "three", "four"] as const;

const HistoryLoadingSkeleton = () => (
  <ul className="flex flex-col gap-3" aria-hidden="true" data-testid="history-tile-skeleton">
    {HISTORY_SKELETON_ROWS.map((rowKey) => (
      <li key={rowKey} className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Skeleton className={cn(skeletonSize.caption, "max-w-[40%] flex-1")} />
            <NowChipSlot active={false} />
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5">
            <span aria-hidden className="invisible min-w-6">
              0×
            </span>
            <Skeleton className={skeletonSize.duration} />
          </span>
        </div>
        <Skeleton className={skeletonSize.bar} />
      </li>
    ))}
  </ul>
);

const HistoryBars = ({
  entries,
  other,
  activeAppName,
  rankedNames,
  gapPx,
}: {
  entries: HistoryEntry[];
  other: { appCount: number; durationSec: number } | null;
  activeAppName?: string | null;
  rankedNames: readonly string[];
  gapPx?: number;
}) => {
  const barEntries = other
    ? [...entries, { appName: "Other", durationSec: other.durationSec }]
    : entries;
  const maxDuration = Math.max(...barEntries.map((entry) => entry.durationSec), 1);

  return (
    <ul className="flex flex-col gap-3" style={gapPx == null ? undefined : { gap: gapPx }}>
      {entries.map((entry) => {
        const widthPercent = Math.max(4, Math.round((entry.durationSec / maxDuration) * 100));
        return (
          <HistoryBarRow
            key={entry.appName}
            appName={entry.appName}
            durationSec={entry.durationSec}
            switchCount={entry.switchCount}
            widthPercent={widthPercent}
            shadeIndex={shadeIndexForApp(entry.appName, rankedNames)}
            active={activeAppName === entry.appName}
          />
        );
      })}
      {other ? (
        <HistoryBarRow
          appName={`Other · ${formatAppCount(other.appCount)}`}
          durationSec={other.durationSec}
          widthPercent={Math.max(4, Math.round((other.durationSec / maxDuration) * 100))}
          shadeIndex={0}
          muted
        />
      ) : null}
    </ul>
  );
};

const StripScaleToggle = ({
  fitted,
  onFittedChange,
}: {
  fitted: boolean;
  onFittedChange: (fitted: boolean) => void;
}) => (
  <fieldset
    className="m-0 inline-flex min-w-0 shrink-0 rounded-md border-0 bg-muted p-0.5"
    aria-label="Day timeline scale"
    data-testid="history-day-strip-scale"
  >
    <button
      type="button"
      className={cn(
        "inline-flex h-11 items-center rounded-sm px-2 text-caption md:h-7 md:px-1.5 md:text-micro",
        fitted ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground",
      )}
      aria-pressed={fitted}
      onClick={() => {
        onFittedChange(true);
      }}
    >
      Active hours
    </button>
    <button
      type="button"
      className={cn(
        "inline-flex h-11 items-center rounded-sm px-2 text-caption md:h-7 md:px-1.5 md:text-micro",
        fitted ? "text-muted-foreground hover:text-foreground" : "bg-background text-foreground",
      )}
      aria-pressed={!fitted}
      onClick={() => {
        onFittedChange(false);
      }}
    >
      All day
    </button>
  </fieldset>
);

export const HistoryTile = ({
  history,
  dayLabel,
  dayRange,
  activeAppName,
  refreshing = false,
  hasLoaded = false,
  canStepBack = false,
  canStepForward = false,
  onStepDay,
  onRefresh,
  className,
}: {
  history: HistoryState;
  dayLabel: string;
  dayRange: { from: string; to: string };
  activeAppName?: string | null;
  refreshing?: boolean;
  hasLoaded?: boolean;
  canStepBack?: boolean;
  canStepForward?: boolean;
  onStepDay?: (direction: -1 | 1) => void;
  onRefresh?: () => void;
  className?: string;
}) => {
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const [stripFitted, setStripFitted] = useState(true);
  const [listFit, setListFit] = useState<{ count: number; gapPx: number } | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const baseGapRef = useRef<number | null>(null);
  const expanded = expandedDay === dayLabel;
  const { row } = useBentoTileSize();
  const rowBudget = listFit?.count ?? integrationListCap(row);
  const loadedForSelectedDay =
    (history.status === "ready" || history.status === "empty") && history.label === dayLabel;
  const showSkeleton =
    history.status === "loading" ||
    ((history.status === "ready" || history.status === "empty") && !loadedForSelectedDay);
  const isReady = history.status === "ready" && loadedForSelectedDay;
  const showDayStrip = isReady && history.spans.length > 0;
  const isEmpty = history.status === "empty" && loadedForSelectedDay && !showSkeleton;
  const needsOtherBucket = isReady && history.entries.length > rowBudget;
  const visibleLimit = needsOtherBucket ? Math.max(1, rowBudget - 1) : rowBudget;
  const rankedNames = isReady ? history.entries.map((entry) => entry.appName) : [];

  const summary = isReady ? summarizeHistoryEntries(history.entries) : null;
  let headerDetail: string | null | undefined;
  if (showSkeleton) {
    headerDetail = null;
  } else if (summary) {
    headerDetail = `${formatDurationSec(summary.totalDurationSec)} tracked · ${formatAppCount(summary.appCount)}`;
  } else {
    headerDetail = undefined;
  }
  const canPartition = isReady && history.entries.length > visibleLimit;
  const partition = isReady
    ? partitionHistoryEntries(history.entries, {
        activeAppName,
        expanded,
        limit: visibleLimit,
      })
    : null;

  const renderedCount = partition ? partition.visible.length + (partition.other ? 1 : 0) : 0;
  const fillsHeight = !expanded && listFit != null && renderedCount > 1;

  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content || (!showSkeleton && renderedCount === 0)) {
      return;
    }
    const measure = () => {
      const list = content.querySelector("ul");
      const rowEl = list?.querySelector("li");
      if (!list || !rowEl) {
        return;
      }
      if (baseGapRef.current == null) {
        const parsed = Number.parseFloat(getComputedStyle(list).rowGap);
        baseGapRef.current = Number.isFinite(parsed) ? parsed : 0;
      }
      const style = getComputedStyle(content);
      const available =
        content.clientHeight -
        (Number.parseFloat(style.paddingTop) || 0) -
        (Number.parseFloat(style.paddingBottom) || 0);
      const fitted = fitHistoryRows(
        available,
        rowEl.getBoundingClientRect().height,
        baseGapRef.current,
      );
      const countForGap = renderedCount > 1 ? Math.min(fitted.count, renderedCount) : fitted.count;
      const next = {
        count: fitted.count,
        gapPx: gapForHistoryRowCount(
          available,
          rowEl.getBoundingClientRect().height,
          baseGapRef.current,
          countForGap,
        ),
      };
      setListFit((current) =>
        current != null &&
        current.count === next.count &&
        Math.abs(current.gapPx - next.gapPx) < 0.5
          ? current
          : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [showSkeleton, renderedCount]);

  const canRefresh = Boolean(onRefresh) && (hasLoaded || history.status !== "loading");
  const recordedSpan = isReady ? recordedHistorySpan(history.spans) : null;
  const daySpanMs = Date.parse(dayRange.to) - Date.parse(dayRange.from);
  const canFitStrip =
    recordedSpan !== null && recordedSpan.endMs - recordedSpan.startMs < daySpanMs * 0.9;

  const headerAction = (
    <>
      {canFitStrip ? (
        <StripScaleToggle fitted={stripFitted} onFittedChange={setStripFitted} />
      ) : null}
      {canPartition ? (
        <button
          type="button"
          className="inline-flex h-11 shrink-0 items-center rounded-md px-2.5 text-caption text-muted-foreground hover:bg-muted hover:text-foreground md:h-7 md:px-2 md:text-micro"
          aria-label={expanded ? "Show fewer apps" : "Show all apps"}
          data-testid="history-expand-toggle"
          onClick={() => {
            setExpandedDay((current) => (current === dayLabel ? null : dayLabel));
          }}
        >
          {expanded ? "Show less" : "Show all"}
        </button>
      ) : null}
      {onRefresh ? (
        <button
          type="button"
          disabled={!canRefresh || refreshing}
          className={cn(headerIconButtonSmClassName, "max-md:size-11")}
          aria-label="Refresh activity"
          title="Refresh activity"
          onClick={onRefresh}
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
        </button>
      ) : null}
    </>
  );

  return (
    <Card size="sm" className={cn(bentoTileCardClassName, className)} data-testid="history-tile">
      <BentoTileHeader
        testId="history-tile-header"
        icon={<Clock3 className={bentoTileLucideIconClassName} aria-hidden="true" />}
        title={dayLabel}
        dragLabel="Activity"
        titleTestId="history-day-label"
        aroundTitle={{
          leading: (
            <>
              <span className="shrink-0 text-sm font-medium">Activity</span>
              {onStepDay ? (
                <DayChevron
                  direction={-1}
                  enabled={canStepBack}
                  label="Previous day"
                  testId="history-day-previous"
                  onStep={onStepDay}
                />
              ) : null}
            </>
          ),
          trailing: onStepDay ? (
            <DayChevron
              direction={1}
              enabled={canStepForward}
              label="Next day"
              testId="history-day-next"
              onStep={onStepDay}
            />
          ) : null,
        }}
        detail={headerDetail}
        action={headerAction}
        stackAction
      />
      {showSkeleton ? (
        <div
          className="shrink-0 px-(--card-spacing) pt-(--card-spacing)"
          data-testid="history-day-strip-skeleton"
          aria-hidden="true"
        >
          <Skeleton className={skeletonSize.bar} />
        </div>
      ) : null}
      {showDayStrip ? (
        <HistoryDayStrip
          spans={history.spans}
          dayRange={dayRange}
          fitted={stripFitted}
          rankedNames={rankedNames}
        />
      ) : null}
      <CardContent
        ref={contentRef}
        className={cn(
          expanded ? bentoTileBodyClassName : bentoTileBodyClipClassName,
          (showSkeleton || showDayStrip) && "pt-3!",
          isEmpty && "flex items-center justify-center",
        )}
      >
        {showSkeleton ? <HistoryLoadingSkeleton /> : null}
        {isEmpty ? (
          <p className="text-center text-caption text-muted-foreground">
            No recorded app time on {history.label}.
          </p>
        ) : null}
        {history.status === "error" ? (
          <p className="text-caption text-destructive" aria-live="polite">
            {history.message}
          </p>
        ) : null}
        {partition ? (
          <HistoryBars
            entries={partition.visible}
            other={partition.other}
            activeAppName={activeAppName}
            rankedNames={rankedNames}
            gapPx={fillsHeight ? listFit.gapPx : undefined}
          />
        ) : null}
      </CardContent>
    </Card>
  );
};
