import { useSyncExternalStore } from "react";
import { isAgentLive, resolvePanelSubtitle } from "@/lib/panel";
import { getPanelPollSnapshot, subscribePanelPoll } from "@/lib/panel-poll";
import { getWallClockMs, getWallClockServerMs, subscribeWallClock } from "@/lib/wall-clock";

export const usePanelTelemetry = () => {
  const { panel, streamConnected, connectFailed } = useSyncExternalStore(
    subscribePanelPoll,
    getPanelPollSnapshot,
    getPanelPollSnapshot,
  );
  const nowMs = useSyncExternalStore(subscribeWallClock, getWallClockMs, getWallClockServerMs);

  const panelSubtitle = resolvePanelSubtitle(panel, streamConnected, nowMs, connectFailed);
  const showAgentHint = panelSubtitle === "agent-unavailable";
  const agentLive = streamConnected && isAgentLive(panel, nowMs);

  return {
    panel,
    streamConnected,
    connectFailed,
    nowMs,
    panelSubtitle,
    showAgentHint,
    agentLive,
  };
};
