import { useEffect, useReducer, useRef, useSyncExternalStore } from "react";
import {
  type ColSpan,
  createDefaultDashboardLayout,
  type DashboardLayoutV1,
  type DashboardTileId,
  DEFAULT_GAP,
  persistDashboardLayout,
  type ResolveEffectiveSpanContext,
  type RowSpan,
  readStoredDashboardLayout,
  resolveEffectiveRowSpan,
  resolveEffectiveSpan,
  resolveSavedRowSpan,
  resolveSavedSpan,
  type TileAnchor,
} from "@/lib/dashboard-layout";
import {
  getDesktopMediaServerSnapshot,
  getDesktopMediaSnapshot,
  subscribeDesktopMedia,
} from "@/lib/desktop-media";

export type DashboardLayoutState = {
  layout: DashboardLayoutV1;
  previewColSpans: Partial<Record<DashboardTileId, ColSpan>>;
  previewRowSpans: Partial<Record<DashboardTileId, RowSpan>>;
  previewAnchors: Partial<Record<DashboardTileId, TileAnchor>>;
};

export type DashboardLayoutAction =
  | {
      type: "draftColSpans";
      colSpans: Partial<Record<DashboardTileId, ColSpan>>;
      anchors: Partial<Record<DashboardTileId, TileAnchor>>;
    }
  | {
      type: "draftRowSpans";
      rowSpans: Partial<Record<DashboardTileId, RowSpan>>;
      anchors: Partial<Record<DashboardTileId, TileAnchor>>;
    }
  | {
      type: "commitColSpans";
      colSpans: Partial<Record<DashboardTileId, ColSpan>>;
      anchors: Partial<Record<DashboardTileId, TileAnchor>>;
    }
  | {
      type: "commitRowSpans";
      rowSpans: Partial<Record<DashboardTileId, RowSpan>>;
      anchors: Partial<Record<DashboardTileId, TileAnchor>>;
    }
  | { type: "clearDrafts" }
  | { type: "commitTileSwap"; order: DashboardTileId[] }
  | { type: "commitTilePlace"; anchor: Partial<Record<DashboardTileId, TileAnchor>> }
  | { type: "reset" };

export const createDashboardLayoutState = (layout: DashboardLayoutV1): DashboardLayoutState => ({
  layout,
  previewColSpans: {},
  previewRowSpans: {},
  previewAnchors: {},
});

const holdAnchors = (
  current: Partial<Record<DashboardTileId, TileAnchor>>,
  anchors: Partial<Record<DashboardTileId, TileAnchor>>,
): Partial<Record<DashboardTileId, TileAnchor>> =>
  Object.keys(current).length > 0 ? current : anchors;

export const dashboardLayoutReducer = (
  state: DashboardLayoutState,
  action: DashboardLayoutAction,
): DashboardLayoutState => {
  switch (action.type) {
    case "draftColSpans":
      return {
        ...state,
        previewAnchors: holdAnchors(state.previewAnchors, action.anchors),
        previewColSpans: { ...state.previewColSpans, ...action.colSpans },
      };
    case "draftRowSpans":
      return {
        ...state,
        previewAnchors: holdAnchors(state.previewAnchors, action.anchors),
        previewRowSpans: { ...state.previewRowSpans, ...action.rowSpans },
      };
    case "commitColSpans":
      return {
        ...state,
        previewColSpans: {},
        previewAnchors: {},
        layout: {
          ...state.layout,
          gap: DEFAULT_GAP,
          pinned: true,
          anchor: action.anchors,
          colSpan: {
            ...state.layout.colSpan,
            ...action.colSpans,
          },
        },
      };
    case "commitRowSpans":
      return {
        ...state,
        previewRowSpans: {},
        previewAnchors: {},
        layout: {
          ...state.layout,
          gap: DEFAULT_GAP,
          pinned: true,
          anchor: action.anchors,
          rowSpan: {
            ...state.layout.rowSpan,
            ...action.rowSpans,
          },
        },
      };
    case "clearDrafts":
      return {
        ...state,
        previewColSpans: {},
        previewRowSpans: {},
        previewAnchors: {},
      };
    case "commitTileSwap":
      return {
        ...state,
        previewAnchors: {},
        layout: {
          ...state.layout,
          gap: DEFAULT_GAP,
          pinned: false,
          anchor: {},
          order: action.order,
        },
      };
    case "commitTilePlace":
      return {
        ...state,
        previewAnchors: {},
        layout: {
          ...state.layout,
          gap: DEFAULT_GAP,
          pinned: true,
          anchor: action.anchor,
        },
      };
    case "reset":
      return createDashboardLayoutState(createDefaultDashboardLayout());
  }
};

export const useDashboardLayout = () => {
  const [state, dispatch] = useReducer(dashboardLayoutReducer, undefined, () =>
    createDashboardLayoutState(readStoredDashboardLayout()),
  );
  const initialLayoutRef = useRef(state.layout);
  const isDesktop = useSyncExternalStore(
    subscribeDesktopMedia,
    getDesktopMediaSnapshot,
    getDesktopMediaServerSnapshot,
  );

  useEffect(() => {
    if (state.layout === initialLayoutRef.current) {
      return;
    }
    persistDashboardLayout(state.layout);
  }, [state.layout]);

  const resolveSpan = (id: DashboardTileId, ctx: ResolveEffectiveSpanContext): ColSpan => {
    const preview = state.previewColSpans[id];
    if (preview && ctx.isDesktop) {
      return preview;
    }
    return resolveEffectiveSpan(id, resolveSavedSpan(state.layout, id), ctx);
  };

  const resolveRowSpan = (id: DashboardTileId): RowSpan => {
    const preview = state.previewRowSpans[id];
    if (preview) {
      return preview;
    }
    return resolveEffectiveRowSpan(id, resolveSavedRowSpan(state.layout, id));
  };

  return {
    layout: state.layout,
    previewAnchors: state.previewAnchors,
    isDesktop,
    resolveSpan,
    resolveRowSpan,
    draftColSpans: (
      colSpans: Partial<Record<DashboardTileId, ColSpan>>,
      anchors: Partial<Record<DashboardTileId, TileAnchor>>,
    ) => {
      dispatch({ type: "draftColSpans", colSpans, anchors });
    },
    draftRowSpans: (
      rowSpans: Partial<Record<DashboardTileId, RowSpan>>,
      anchors: Partial<Record<DashboardTileId, TileAnchor>>,
    ) => {
      dispatch({ type: "draftRowSpans", rowSpans, anchors });
    },
    commitColSpans: (
      colSpans: Partial<Record<DashboardTileId, ColSpan>>,
      anchors: Partial<Record<DashboardTileId, TileAnchor>>,
    ) => {
      dispatch({ type: "commitColSpans", colSpans, anchors });
    },
    commitRowSpans: (
      rowSpans: Partial<Record<DashboardTileId, RowSpan>>,
      anchors: Partial<Record<DashboardTileId, TileAnchor>>,
    ) => {
      dispatch({ type: "commitRowSpans", rowSpans, anchors });
    },
    clearDraftSpans: () => {
      dispatch({ type: "clearDrafts" });
    },
    commitTileSwap: (order: DashboardTileId[]) => {
      dispatch({ type: "commitTileSwap", order });
    },
    commitTilePlace: (anchor: Partial<Record<DashboardTileId, TileAnchor>>) => {
      dispatch({ type: "commitTilePlace", anchor });
    },
    resetLayout: () => {
      dispatch({ type: "reset" });
    },
  };
};
