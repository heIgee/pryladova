import { DashboardGrid } from "@/components/layout/dashboard-grid";
import { DashboardTileShell } from "@/components/layout/dashboard-tile-shell";
import {
  LayoutResetButton,
  PageHeader,
  Shell,
  SignOutButton,
  ThemeToggle,
} from "@/components/layout/shell";
import { LoginForm } from "@/components/login-form";
import { WeatherHeader } from "@/components/weather-header";
import { useAuth } from "@/hooks/use-auth";
import { useClassificationSettings } from "@/hooks/use-classification-settings";
import { useDashboardLayout } from "@/hooks/use-dashboard-layout";
import { useHistory } from "@/hooks/use-history";
import { useIntegrations } from "@/hooks/use-integrations";
import { usePanelTelemetry } from "@/hooks/use-panel-telemetry";
import {
  anchorsForFreeDrop,
  anchorsFromPlacements,
  buildTilePlacements,
  canApplyRowSpanOverrides,
  canStepTileRowSpan,
  type DashboardTileId,
  filterVisibleTileOrder,
  findBottomGapNeighbor,
  findLeftGapNeighbor,
  findRightGapNeighbor,
  findTopGapNeighbor,
  listRowBands,
  type RowBand,
  resolveEffectiveRowSpan,
  resolveEffectiveSpan,
  resolveResizeHandleEdges,
  resolveSavedRowSpan,
  resolveSavedSpan,
  stepRowBandSpans,
  swapTileOrder,
  type TileAnchor,
  tryColGrowWithPush,
} from "@/lib/dashboard-layout";
import { resolveHistoryLiveCapMs } from "@/lib/history-live";
import { getAgentLastSeenMs, isHostMetricsStale } from "@/lib/panel";
import { isDashboardTileVisible, renderDashboardTile } from "@/lib/render-dashboard-tile";

const Dashboard = ({
  onSignOut,
  signOutPending,
  signOutError,
}: {
  onSignOut: () => void;
  signOutPending: boolean;
  signOutError: string | null;
}) => {
  const { panel, panelSubtitle, showAgentHint, agentLive, streamConnected, connectFailed, nowMs } =
    usePanelTelemetry();
  const {
    classificationEnabled,
    settingsError,
    settingsSyncing,
    settingsReady,
    handleClassificationToggle,
  } = useClassificationSettings();
  const { githubStatus, steamStatus, googleCalendarStatus, googleTasksStatus } = useIntegrations();
  const {
    layout,
    isDesktop,
    commitTileSwap,
    commitTilePlace,
    resolveSpan,
    resolveRowSpan,
    draftColSpans,
    draftRowSpans,
    commitColSpans,
    commitRowSpans,
    clearDraftSpans,
    resetLayout,
    previewAnchors,
  } = useDashboardLayout();

  const readyPanel = panel.status === "ready" ? panel : null;
  const liveTelemetry = agentLive && readyPanel ? readyPanel.telemetry : null;
  const host = readyPanel?.telemetry.host ?? null;
  const hostMetricsStale =
    readyPanel !== null ? isHostMetricsStale(readyPanel.telemetry, nowMs) : false;
  const agentLastSeenMs = readyPanel ? getAgentLastSeenMs(readyPanel) : null;
  const historyLiveCapMs = resolveHistoryLiveCapMs(
    host,
    agentLastSeenMs,
    showAgentHint || panelSubtitle === "api-unavailable",
  );
  const {
    history,
    dayLabel: historyDayLabel,
    dayRange: historyDayRange,
    isToday: historyIsToday,
    canStepBack: historyCanStepBack,
    canStepForward: historyCanStepForward,
    stepDay: stepHistoryDay,
    refreshHistory,
    refreshing,
    hasLoaded,
  } = useHistory(true, liveTelemetry, historyLiveCapMs, streamConnected);

  const tileContext = {
    panel,
    agentLive,
    streamConnected,
    connectFailed,
    showAgentHint,
    readyTelemetry: liveTelemetry,
    host,
    hostMetricsStale,
    classificationEnabled,
    settingsError,
    settingsSyncing,
    settingsReady,
    onClassificationChange: handleClassificationToggle,
    history,
    historyDayLabel,
    historyDayRange,
    historyActiveAppName: historyIsToday ? (liveTelemetry?.appName ?? null) : null,
    historyRefreshing: refreshing,
    historyHasLoaded: hasLoaded,
    historyCanStepBack,
    historyCanStepForward,
    onHistoryStepDay: stepHistoryDay,
    onHistoryRefresh: () => {
      void refreshHistory();
    },
    githubStatus,
    steamStatus,
    googleCalendarStatus,
    googleTasksStatus,
    nowMs,
  };

  const visibleTileIds = filterVisibleTileOrder(layout.order, (id) => isDashboardTileVisible(id));

  const spanContext = { isDesktop, mediaVisible: true };

  const resolveTileColSpan = (id: DashboardTileId) => resolveSpan(id, spanContext);
  const resolveTileRowSpan = (id: DashboardTileId) => resolveRowSpan(id);

  const resolveLayoutColSpan = (tileId: DashboardTileId) =>
    resolveEffectiveSpan(tileId, resolveSavedSpan(layout, tileId), spanContext);

  const resolveLayoutRowSpan = (tileId: DashboardTileId) =>
    resolveEffectiveRowSpan(tileId, resolveSavedRowSpan(layout, tileId));

  const layoutAnchors = (() => {
    if (Object.keys(previewAnchors).length > 0) {
      return previewAnchors;
    }
    if (layout.pinned) {
      return layout.anchor;
    }
    return {};
  })();

  const tilePlacements = buildTilePlacements(
    visibleTileIds,
    resolveTileColSpan,
    resolveTileRowSpan,
    layoutAnchors,
  );

  const rowBands = listRowBands(tilePlacements);
  const cellAnchors = anchorsFromPlacements(tilePlacements);

  const stepRowBand = (band: RowBand, direction: 1 | -1) => {
    const overrides = stepRowBandSpans(band, direction, resolveTileRowSpan);
    if (!overrides) {
      return null;
    }
    if (
      !canApplyRowSpanOverrides(
        visibleTileIds,
        resolveTileColSpan,
        resolveTileRowSpan,
        overrides,
        layoutAnchors,
      )
    ) {
      return null;
    }
    return overrides;
  };

  const canStepRowSpanForTile = (id: DashboardTileId, direction: 1 | -1) =>
    canStepTileRowSpan(
      id,
      direction,
      visibleTileIds,
      resolveTileColSpan,
      resolveTileRowSpan,
      layoutAnchors,
    );

  const handleSwapTiles = (activeId: DashboardTileId, overId: DashboardTileId) => {
    const nextOrder = swapTileOrder(layout.order, activeId, overId);
    if (nextOrder) {
      commitTileSwap(nextOrder);
    }
  };

  const handlePlaceTile = (activeId: DashboardTileId, anchor: TileAnchor) => {
    const nextAnchors = anchorsForFreeDrop(
      visibleTileIds,
      resolveTileColSpan,
      resolveTileRowSpan,
      tilePlacements,
      activeId,
      anchor,
    );
    if (nextAnchors) {
      commitTilePlace(nextAnchors);
    }
  };

  const placementFor = (id: DashboardTileId) => {
    const placement = tilePlacements.find((entry) => entry.id === id);
    if (!placement) {
      return { id, startRow: 1, endRow: 1, startCol: 1, endCol: 12 };
    }
    return placement;
  };

  const resizeHandlesFor = (id: DashboardTileId) => {
    const edges = resolveResizeHandleEdges(
      visibleTileIds,
      resolveLayoutColSpan,
      resolveLayoutRowSpan,
      id,
      layoutAnchors,
    );
    if (!isDesktop) {
      return { right: false, left: false, bottom: edges.bottom, top: edges.top };
    }
    return edges;
  };

  const renderTile = (id: DashboardTileId, overlay = false, isDragSource = false) => {
    const leftNeighborId = findLeftGapNeighbor(
      visibleTileIds,
      resolveTileColSpan,
      resolveTileRowSpan,
      id,
      layoutAnchors,
    );
    const rightNeighborId = findRightGapNeighbor(
      visibleTileIds,
      resolveTileColSpan,
      resolveTileRowSpan,
      id,
      layoutAnchors,
    );
    const topNeighborId = findTopGapNeighbor(
      visibleTileIds,
      resolveTileColSpan,
      resolveTileRowSpan,
      id,
      layoutAnchors,
    );
    const bottomNeighborId = findBottomGapNeighbor(
      visibleTileIds,
      resolveTileColSpan,
      resolveTileRowSpan,
      id,
      layoutAnchors,
    );

    return (
      <DashboardTileShell
        key={id}
        id={id}
        isOverlay={overlay}
        isDragSource={isDragSource}
        placement={placementFor(id)}
        effectiveColSpan={resolveTileColSpan(id)}
        effectiveRowSpan={resolveTileRowSpan(id)}
        resizeHandles={resizeHandlesFor(id)}
        leftNeighborId={leftNeighborId}
        rightNeighborId={rightNeighborId}
        topNeighborId={topNeighborId}
        bottomNeighborId={bottomNeighborId}
        leftNeighborColSpan={leftNeighborId ? resolveTileColSpan(leftNeighborId) : undefined}
        rightNeighborColSpan={rightNeighborId ? resolveTileColSpan(rightNeighborId) : undefined}
        topNeighborRowSpan={topNeighborId ? resolveTileRowSpan(topNeighborId) : undefined}
        bottomNeighborRowSpan={bottomNeighborId ? resolveTileRowSpan(bottomNeighborId) : undefined}
        onDraftColSpan={(span) => {
          draftColSpans({ [id]: span }, cellAnchors);
        }}
        onDraftColBoundary={(leftId, leftSpan, rightId, rightSpan) => {
          draftColSpans({ [leftId]: leftSpan, [rightId]: rightSpan }, cellAnchors);
        }}
        onCommitColSpan={(span) => {
          commitColSpans({ [id]: span }, cellAnchors);
        }}
        onCommitColBoundary={(leftId, leftSpan, rightId, rightSpan) => {
          commitColSpans({ [leftId]: leftSpan, [rightId]: rightSpan }, cellAnchors);
        }}
        onTryColGrowPush={() =>
          tryColGrowWithPush(
            visibleTileIds,
            resolveTileColSpan,
            resolveTileRowSpan,
            id,
            layoutAnchors,
          )
        }
        onDraftColPush={(result) => {
          draftColSpans(result.colSpans, cellAnchors);
        }}
        onCommitColPush={(result) => {
          commitColSpans(result.colSpans, cellAnchors);
        }}
        onDraftRowSpan={(span) => {
          draftRowSpans({ [id]: span }, cellAnchors);
        }}
        onDraftRowBoundary={(topId, topSpan, bottomId, bottomSpan) => {
          draftRowSpans({ [topId]: topSpan, [bottomId]: bottomSpan }, cellAnchors);
        }}
        onCommitRowSpan={(span) => {
          commitRowSpans({ [id]: span }, cellAnchors);
        }}
        onCommitRowBoundary={(topId, topSpan, bottomId, bottomSpan) => {
          commitRowSpans({ [topId]: topSpan, [bottomId]: bottomSpan }, cellAnchors);
        }}
        onRevertSpans={clearDraftSpans}
        canStepBottomRowSpan={(direction) => canStepRowSpanForTile(id, direction)}
        canStepTopRowSpan={(direction) => canStepRowSpanForTile(id, direction === 1 ? -1 : 1)}
      >
        {renderDashboardTile(id, tileContext)}
      </DashboardTileShell>
    );
  };

  const headerAction = (
    <div className="flex flex-wrap items-center gap-2">
      <WeatherHeader />
      <ThemeToggle />
      <LayoutResetButton onReset={resetLayout} />
      <SignOutButton onSignOut={onSignOut} pending={signOutPending} />
    </div>
  );

  return (
    <Shell>
      <PageHeader action={headerAction} subtitle={panelSubtitle} />
      {signOutError ? (
        <p className="text-caption text-destructive" aria-live="polite">
          {signOutError}
        </p>
      ) : null}
      <DashboardGrid
        visibleTileIds={visibleTileIds}
        placements={tilePlacements}
        resolveColSpan={resolveTileColSpan}
        resolveRowSpan={resolveTileRowSpan}
        renderTile={renderTile}
        onSwapTiles={handleSwapTiles}
        onPlaceTile={handlePlaceTile}
        rowBandResize={
          isDesktop
            ? {
                bands: rowBands,
                stepBand: stepRowBand,
                onDraftBand: (overrides) => {
                  draftRowSpans(overrides, cellAnchors);
                },
                onCommitBand: (overrides) => {
                  commitRowSpans(overrides, cellAnchors);
                },
                onRevert: clearDraftSpans,
              }
            : undefined
        }
      />
    </Shell>
  );
};

export const App = () => {
  const {
    status,
    error,
    loginFieldError,
    loginFormAction,
    loginPending,
    clearLoginError,
    signOut,
    signOutPending,
    signOutError,
  } = useAuth();

  if (status === "loading") {
    return (
      <Shell centered>
        <div className="flex w-full max-w-sm flex-col gap-5">
          <PageHeader />
          <p className="text-muted-foreground">Loading…</p>
        </div>
      </Shell>
    );
  }

  if (status === "anonymous") {
    return (
      <LoginForm
        error={error}
        fieldError={loginFieldError}
        formAction={loginFormAction}
        pending={loginPending}
        onClearError={clearLoginError}
      />
    );
  }

  return (
    <Dashboard onSignOut={signOut} signOutPending={signOutPending} signOutError={signOutError} />
  );
};
