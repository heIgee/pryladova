import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type GithubTileStatus,
  type GoogleCalendarTileStatus,
  type GoogleTasksTileStatus,
  integrationLoading,
  type SteamTileStatus,
} from "@/lib/integration-status";
import {
  fetchGithubStatus,
  fetchGoogleCalendarStatus,
  fetchGoogleTasksStatus,
  fetchSteamStatus,
} from "@/lib/integrations";
import { INTEGRATIONS_POLL_INTERVAL_MS } from "@/lib/panel";
import { queryKeys } from "@/lib/query-keys";

const usePolledIntegration = <T>(
  queryKey: readonly [string, string],
  load: (options: { refresh: boolean }) => Promise<T>,
  fallback: T,
): T => {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey,
    queryFn: () => {
      const refresh = queryClient.getQueryData(queryKey) === undefined;
      return load({ refresh });
    },
    refetchInterval: INTEGRATIONS_POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });
  return query.data ?? fallback;
};

export const useIntegrations = () => {
  const githubStatus = usePolledIntegration<GithubTileStatus>(
    queryKeys.github,
    fetchGithubStatus,
    integrationLoading,
  );
  const steamStatus = usePolledIntegration<SteamTileStatus>(
    queryKeys.steam,
    fetchSteamStatus,
    integrationLoading,
  );
  const googleCalendarStatus = usePolledIntegration<GoogleCalendarTileStatus>(
    queryKeys.googleCalendar,
    fetchGoogleCalendarStatus,
    integrationLoading,
  );
  const googleTasksStatus = usePolledIntegration<GoogleTasksTileStatus>(
    queryKeys.googleTasks,
    fetchGoogleTasksStatus,
    integrationLoading,
  );

  return {
    githubStatus,
    steamStatus,
    googleCalendarStatus,
    googleTasksStatus,
  };
};
