import { pickSpinnerVerb, type TelemetryState } from "@pryladova/shared";
import { Monitor } from "lucide-react";
import type { ReactNode } from "react";
import { BentoTileHeader } from "@/components/tiles/bento-tile-header";
import {
  bentoTileBodyClipClassName,
  bentoTileCardClassName,
  bentoTileLucideIconClassName,
} from "@/components/tiles/bento-tile-header-layout";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useBentoTileSize } from "@/hooks/use-bento-tile-size";
import { useClassificationDisplay } from "@/hooks/use-classification-display";
import { useDebouncedFocusLoading } from "@/hooks/use-settled-focus-key";
import { cn } from "@/lib/utils";

const MutedChip = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex h-5 items-center rounded-md bg-muted px-2 text-caption leading-none font-medium text-muted-foreground">
    {children}
  </span>
);

const normalizeLabel = (value: string): string => value.trim().toLowerCase();

const titlesMatch = (left: string, right: string): boolean =>
  normalizeLabel(left) === normalizeLabel(right);

const APP_NAME_SUFFIX_SEPARATORS = [" - ", " — ", " | "] as const;

export const stripTrailingAppName = (title: string, appName: string): string => {
  const trimmedTitle = title.trim();
  const trimmedAppName = appName.trim();
  if (trimmedTitle.length === 0 || trimmedAppName.length === 0) {
    return trimmedTitle;
  }

  const lowerTitle = trimmedTitle.toLowerCase();
  const lowerAppName = trimmedAppName.toLowerCase();
  for (const separator of APP_NAME_SUFFIX_SEPARATORS) {
    const suffix = `${separator}${lowerAppName}`;
    if (lowerTitle.endsWith(suffix)) {
      return trimmedTitle.slice(0, trimmedTitle.length - suffix.length).trim();
    }
  }
  return trimmedTitle;
};

const displayWindowTitle = (telemetry: TelemetryState, layoutName: string): string => {
  const withoutAppName = stripTrailingAppName(telemetry.windowTitle, telemetry.appName);
  if (titlesMatch(layoutName, telemetry.appName)) {
    return withoutAppName;
  }
  return stripTrailingAppName(withoutAppName, layoutName);
};

const classificationSeed = (telemetry: TelemetryState): string =>
  `${telemetry.appName}|${telemetry.windowTitle}|${telemetry.receivedAt}`;

const windowFocusKey = (telemetry: TelemetryState): string =>
  `${telemetry.appName}|${telemetry.windowTitle}|${telemetry.capturedAt}`;

const hasDistinctWindowTitle = (telemetry: TelemetryState, layoutName: string): boolean => {
  const displayTitle = displayWindowTitle(telemetry, layoutName);
  return (
    displayTitle.length > 0 &&
    !titlesMatch(displayTitle, layoutName) &&
    !titlesMatch(displayTitle, telemetry.appName)
  );
};

export const resolveWindowSubtitle = (
  telemetry: TelemetryState,
  layoutName: string,
): string | null => {
  if (!hasDistinctWindowTitle(telemetry, layoutName)) {
    return null;
  }
  return displayWindowTitle(telemetry, layoutName);
};

/** Must match loaded title typography exactly. */
const WINDOW_TITLE_CLASS = "text-display font-medium leading-[1.1]";

/** Must match loaded subtitle: text-body + leading-relaxed (1.625), not text-body line-height (1.5). */
const WINDOW_SUBTITLE_CLASS = "text-body leading-relaxed";

/** Overlay bar; line box comes from invisible text (1lh ignores font em-box overshoot). */
const WINDOW_SUBTITLE_SKELETON_CLASS =
  "pointer-events-none absolute inset-y-0 left-0 h-full w-full max-w-[min(90%,28rem)]";

export const WindowTile = ({
  telemetry,
  classificationEnabled,
  settingsError,
  settingsSyncing,
  settingsReady,
  onClassificationChange,
}: {
  telemetry: TelemetryState;
  classificationEnabled: boolean;
  settingsError: string | null;
  settingsSyncing: boolean;
  settingsReady: boolean;
  onClassificationChange: (enabled: boolean) => void;
}) => {
  const status = telemetry.classificationStatus;
  const { row } = useBentoTileSize();
  const short = row < 3;
  const titleClamp = short ? "truncate" : "line-clamp-2";
  const subtitleClamp = short ? "truncate" : "line-clamp-3";
  const {
    badgeClassification,
    showCategory,
    showWorkChip,
    showSpinner,
    isClassificationFailed,
    isMisconfigured,
  } = useClassificationDisplay(telemetry, classificationEnabled);
  const classifiedName = telemetry.classification?.displayAppName ?? null;
  const layoutName = classifiedName ?? telemetry.appName;
  const focusKey = windowFocusKey(telemetry);
  const distinctWindowTitle = hasDistinctWindowTitle(telemetry, telemetry.appName);
  const settledWindowSubtitle = resolveWindowSubtitle(telemetry, layoutName);
  const settledDisplay = {
    layoutName,
    windowSubtitle: settledWindowSubtitle,
    showSubtitleSlot: settledWindowSubtitle != null,
  };
  const skeletonDisplay = {
    layoutName: telemetry.appName,
    windowSubtitle: distinctWindowTitle ? displayWindowTitle(telemetry, telemetry.appName) : null,
    showSubtitleSlot: distinctWindowTitle,
  };
  const { showSkeleton: showNameSkeleton, display: windowDisplay } = useDebouncedFocusLoading(
    focusKey,
    settledDisplay,
    skeletonDisplay,
    {
      enabled: classificationEnabled,
      isPending: status === "pending",
    },
  );
  const showSubtitleRow =
    windowDisplay.showSubtitleSlot || (showNameSkeleton && settledDisplay.showSubtitleSlot);
  let subtitleText = windowDisplay.windowSubtitle;
  if (showNameSkeleton && (subtitleText?.trim().length ?? 0) === 0) {
    subtitleText = "\u00a0";
  }

  const showClassificationChips =
    showCategory ||
    showWorkChip ||
    showSpinner ||
    isClassificationFailed ||
    isMisconfigured ||
    !classificationEnabled ||
    status === "disabled";

  return (
    <Card size="sm" className={bentoTileCardClassName} data-testid="window-tile">
      <BentoTileHeader
        testId="window-tile-header"
        icon={<Monitor className={bentoTileLucideIconClassName} aria-hidden="true" />}
        title="Window"
        action={
          classificationEnabled || showClassificationChips ? (
            <div
              className="flex h-5 max-w-full items-center gap-1.5 overflow-hidden"
              data-testid="window-tile-header-chips"
            >
              {showCategory ? (
                <Badge variant="secondary">{badgeClassification?.category}</Badge>
              ) : null}
              {showWorkChip ? (
                <Badge variant="secondary">
                  {badgeClassification?.workRelated === "yes" ? "Work" : "Personal"}
                </Badge>
              ) : null}
              {showSpinner ? (
                <Badge variant="secondary">{pickSpinnerVerb(classificationSeed(telemetry))}…</Badge>
              ) : null}
              {isClassificationFailed ? (
                <Badge variant="destructive">Classification failed</Badge>
              ) : null}
              {isMisconfigured ? (
                <Badge variant="secondary">Classification unavailable</Badge>
              ) : null}
              {!classificationEnabled || status === "disabled" ? (
                <MutedChip>Classification off</MutedChip>
              ) : null}
              {classificationEnabled &&
              status === "pending" &&
              !showCategory &&
              !showWorkChip &&
              !showSpinner &&
              !isClassificationFailed &&
              !isMisconfigured ? (
                <span
                  className="invisible inline-flex h-5 items-center rounded-md px-2 text-caption"
                  aria-hidden="true"
                >
                  {"\u00a0"}
                </span>
              ) : null}
            </div>
          ) : null
        }
      />
      <CardContent
        className={cn(
          bentoTileBodyClipClassName,
          "flex min-w-0 flex-col overflow-x-hidden",
          short ? "gap-1 py-1" : "gap-2",
        )}
      >
        <div
          className={cn("grid min-w-0", short ? "gap-1" : "gap-2")}
          data-testid="window-tile-names"
        >
          <h2 className={WINDOW_TITLE_CLASS} data-testid="window-tile-title-slot">
            <span className={cn("block", titleClamp)}>
              {windowDisplay.layoutName.trim().length > 0 ? windowDisplay.layoutName : "\u00a0"}
            </span>
          </h2>
          {showSubtitleRow ? (
            <div
              className={cn(WINDOW_SUBTITLE_CLASS, "relative text-muted-foreground", subtitleClamp)}
              data-testid="window-tile-subtitle-slot"
            >
              <span className={cn(showNameSkeleton && "invisible")}>{subtitleText}</span>
              {showNameSkeleton ? (
                <Skeleton as="span" className={WINDOW_SUBTITLE_SKELETON_CLASS} aria-hidden="true" />
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
      <CardFooter className="flex flex-col items-start gap-1">
        <label
          htmlFor="classify-toggle"
          className="flex w-fit cursor-pointer items-center gap-2 text-caption text-muted-foreground"
        >
          Classify with AI
          <Switch
            id="classify-toggle"
            size="sm"
            checked={classificationEnabled}
            disabled={!settingsReady || settingsSyncing}
            onCheckedChange={onClassificationChange}
          />
        </label>
        {settingsError ? (
          <p className="text-caption text-destructive" aria-live="polite">
            {settingsError}
          </p>
        ) : null}
      </CardFooter>
    </Card>
  );
};
