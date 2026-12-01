import { useQuery } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { fetchApiRelease } from "@/lib/health";
import { getPanelPollSnapshot, subscribePanelPoll } from "@/lib/panel-poll";
import { queryKeys } from "@/lib/query-keys";
import { readAppRelease, resolveDisplayedRelease } from "@/lib/release";

export const useDisplayedRelease = (): { release: string; title: string } => {
  const { connectFailed, panel } = useSyncExternalStore(
    subscribePanelPoll,
    getPanelPollSnapshot,
    getPanelPollSnapshot,
  );
  const apiDown = panel.status === "loading" && connectFailed;
  const [releaseEpoch, setReleaseEpoch] = useState(0);
  const [trackedDown, setTrackedDown] = useState(apiDown);
  const nextEpoch = trackedDown && !apiDown ? releaseEpoch + 1 : releaseEpoch;
  if (trackedDown !== apiDown) {
    setTrackedDown(apiDown);
    if (trackedDown && !apiDown) {
      setReleaseEpoch(nextEpoch);
    }
  }
  const epoch = trackedDown === apiDown ? releaseEpoch : nextEpoch;

  const releaseQuery = useQuery({
    queryKey: queryKeys.apiRelease(epoch),
    queryFn: fetchApiRelease,
    enabled: !apiDown,
  });

  const healthSynced = !apiDown && releaseQuery.isSuccess;
  const apiRelease = healthSynced ? releaseQuery.data : undefined;
  const buildRelease = readAppRelease();
  const release = resolveDisplayedRelease(buildRelease, { healthSynced, apiRelease });
  const title = healthSynced ? `API release ${apiRelease ?? "—"}` : `Web build ${buildRelease}`;

  return { release, title };
};
