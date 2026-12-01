import { describe, expect, it } from "vitest";
import { createDefaultDashboardLayout, DEFAULT_GAP } from "@/lib/dashboard-layout";
import { createDashboardLayoutState, dashboardLayoutReducer } from "./use-dashboard-layout.js";

describe("dashboardLayoutReducer", () => {
  it("holds initial anchors across multiple draft col span updates and clears them on commit", () => {
    const initial = createDashboardLayoutState(createDefaultDashboardLayout());
    const firstAnchors = { window: { row: 1, col: 1 }, machine: { row: 3, col: 1 } };
    const laterAnchors = { window: { row: 9, col: 9 } };

    const draftedOnce = dashboardLayoutReducer(initial, {
      type: "draftColSpans",
      colSpans: { machine: 8 },
      anchors: firstAnchors,
    });
    expect(draftedOnce.previewColSpans).toEqual({ machine: 8 });
    expect(draftedOnce.previewAnchors).toEqual(firstAnchors);

    const draftedTwice = dashboardLayoutReducer(draftedOnce, {
      type: "draftColSpans",
      colSpans: { media: 4 },
      anchors: laterAnchors,
    });
    expect(draftedTwice.previewColSpans).toEqual({ machine: 8, media: 4 });
    expect(draftedTwice.previewAnchors).toEqual(firstAnchors);

    const committed = dashboardLayoutReducer(draftedTwice, {
      type: "commitColSpans",
      colSpans: { machine: 8, media: 4 },
      anchors: firstAnchors,
    });
    expect(committed.previewColSpans).toEqual({});
    expect(committed.previewAnchors).toEqual({});
    expect(committed.layout.pinned).toBe(true);
    expect(committed.layout.gap).toBe(DEFAULT_GAP);
    expect(committed.layout.anchor).toEqual(firstAnchors);
    expect(committed.layout.colSpan.machine).toBe(8);
    expect(committed.layout.colSpan.media).toBe(4);
  });

  it("drafts, reverts, and commits row spans", () => {
    const initial = createDashboardLayoutState(createDefaultDashboardLayout());
    const anchors = { history: { row: 5, col: 1 } };

    const drafted = dashboardLayoutReducer(initial, {
      type: "draftRowSpans",
      rowSpans: { history: 6 },
      anchors,
    });
    expect(drafted.previewRowSpans).toEqual({ history: 6 });
    expect(drafted.previewAnchors).toEqual(anchors);

    const cleared = dashboardLayoutReducer(drafted, { type: "clearDrafts" });
    expect(cleared.previewColSpans).toEqual({});
    expect(cleared.previewRowSpans).toEqual({});
    expect(cleared.previewAnchors).toEqual({});
    expect(cleared.layout).toBe(initial.layout);

    const committed = dashboardLayoutReducer(drafted, {
      type: "commitRowSpans",
      rowSpans: { history: 6 },
      anchors,
    });
    expect(committed.previewRowSpans).toEqual({});
    expect(committed.previewAnchors).toEqual({});
    expect(committed.layout.pinned).toBe(true);
    expect(committed.layout.rowSpan.history).toBe(6);
  });

  it("unpins on tile swap, pins on free place, and restores defaults on reset", () => {
    const initial = createDashboardLayoutState(createDefaultDashboardLayout());
    const placed = dashboardLayoutReducer(initial, {
      type: "commitTilePlace",
      anchor: { github: { row: 5, col: 9 } },
    });
    expect(placed.layout.pinned).toBe(true);
    expect(placed.layout.anchor).toEqual({ github: { row: 5, col: 9 } });

    const swappedOrder = [...placed.layout.order].reverse();
    const swapped = dashboardLayoutReducer(placed, {
      type: "commitTileSwap",
      order: swappedOrder,
    });
    expect(swapped.layout.pinned).toBe(false);
    expect(swapped.layout.anchor).toEqual({});
    expect(swapped.layout.order).toEqual(swappedOrder);

    const reset = dashboardLayoutReducer(swapped, { type: "reset" });
    expect(reset).toEqual(createDashboardLayoutState(createDefaultDashboardLayout()));
  });
});
