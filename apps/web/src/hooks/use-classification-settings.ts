import { useQuery, useQueryClient } from "@tanstack/react-query";
import { startTransition, useOptimistic, useState, useTransition } from "react";
import {
  fetchSettings,
  persistClassificationEnabled,
  readStoredClassificationEnabled,
  syncSettings,
} from "@/lib/panel";
import { refreshPanelPoll } from "@/lib/panel-poll";
import { queryKeys } from "@/lib/query-keys";

export const useClassificationSettings = () => {
  const queryClient = useQueryClient();
  const [storedClassification, setStoredClassification] = useState(() =>
    readStoredClassificationEnabled(),
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [settingsSyncing, startSettingsTransition] = useTransition();

  const settingsQuery = useQuery({
    queryKey: queryKeys.settings,
    queryFn: async () => {
      try {
        const settings = await fetchSettings();
        persistClassificationEnabled(settings.classificationEnabled);
        return settings;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Unknown error";
        console.error(`[web] ${message}`);
        throw error;
      }
    },
  });

  const classificationSource = settingsQuery.data?.classificationEnabled ?? storedClassification;
  const [optimisticClassificationEnabled, updateOptimisticClassification] = useOptimistic(
    classificationSource,
    (_current, next: boolean) => next,
  );

  const loadSettingsError = settingsQuery.isError ? "Could not load classification setting" : null;

  const handleClassificationToggle = (enabled: boolean): void => {
    if (settingsSyncing) {
      return;
    }

    startSettingsTransition(async () => {
      updateOptimisticClassification(enabled);
      setSaveError(null);

      try {
        const result = await syncSettings(enabled);
        persistClassificationEnabled(result.classificationEnabled);
        setStoredClassification(result.classificationEnabled);
        queryClient.setQueryData(queryKeys.settings, {
          classificationEnabled: result.classificationEnabled,
        });
        refreshPanelPoll();
        startTransition(() => {
          if (!result.persisted) {
            setSaveError("Setting applied but not saved to database");
          }
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Unknown error";
        console.error(`[web] ${message}`);
        startTransition(() => {
          setSaveError("Could not save classification setting");
        });
      }
    });
  };

  return {
    classificationEnabled: optimisticClassificationEnabled,
    settingsError: saveError ?? loadSettingsError,
    settingsSyncing,
    settingsReady: settingsQuery.isFetched,
    handleClassificationToggle,
  };
};
