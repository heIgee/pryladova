import type { SteamPersonaState } from "@pryladova/shared";
import { Clock3, UserRound } from "lucide-react";
import { SteamIcon } from "@/components/brand-icons";
import { BentoTileHeader } from "@/components/tiles/bento-tile-header";
import { bentoTileCardClassName } from "@/components/tiles/bento-tile-header-layout";
import { IntegrationTileSkeleton } from "@/components/tiles/integration-tile-skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useBentoTileSize } from "@/hooks/use-bento-tile-size";
import { integrationListCap, steamLayoutClasses } from "@/lib/bento-tile-variants";
import { formatDuration, formatPlaytimeMinutes } from "@/lib/format";
import type { SteamTileStatus } from "@/lib/integration-status";
import { isIntegrationLoading } from "@/lib/integration-status";
import { safeHttpUrl } from "@/lib/safe-url";
import { cn } from "@/lib/utils";

const personaLabel = (state: SteamPersonaState): string => {
  switch (state) {
    case "online":
      return "Online";
    case "away":
      return "Away";
    case "busy":
      return "Busy";
    case "snooze":
      return "Snooze";
    default:
      return "Offline";
  }
};

const totalRecentPlaytimeMin = (status: Extract<SteamTileStatus, { status: "ready" }>): number =>
  status.recentlyPlayed.reduce((sum, game) => sum + game.playtime2WeeksMin, 0);

const headerBadgeLabel = (status: Extract<SteamTileStatus, { status: "ready" }>): string => {
  if (status.currentGame) {
    return status.currentGame.name;
  }
  return personaLabel(status.personaState);
};

export const SteamStatusTile = ({
  status,
  className,
}: {
  status: SteamTileStatus;
  className?: string;
}) => {
  const { row } = useBentoTileSize();
  const listCap = integrationListCap(row);
  const recentGames = status.status === "ready" ? status.recentlyPlayed.slice(0, listCap) : [];
  const profileHref = status.status === "ready" ? safeHttpUrl(status.profileUrl) : null;
  const avatarSrc = status.status === "ready" ? safeHttpUrl(status.avatarUrl) : null;
  let badgeTitle: string | undefined;
  if (status.status === "ready") {
    badgeTitle = status.currentGame ? status.currentGame.name : "Steam presence";
  }

  return (
    <Card size="sm" className={cn(bentoTileCardClassName, className)} data-testid="steam-tile">
      <BentoTileHeader
        testId="steam-tile-header"
        icon={<SteamIcon className="size-3.5 shrink-0" />}
        title="Steam"
        action={
          <Badge
            variant="secondary"
            className={status.status !== "ready" ? "invisible" : "max-w-36 truncate"}
            title={badgeTitle}
          >
            {status.status === "ready" ? headerBadgeLabel(status) : "Offline"}
          </Badge>
        }
      />
      <CardContent
        className={cn("min-h-0 flex-1", steamLayoutClasses.body)}
        data-bento-list-cap={listCap}
      >
        {isIntegrationLoading(status) ? <IntegrationTileSkeleton /> : null}
        {status.status === "disabled" ? (
          <div className="grid gap-1">
            <p className="text-caption text-muted-foreground">Not configured</p>
            <p className="text-caption text-muted-foreground">Set STEAM_API_KEY and STEAM_ID</p>
          </div>
        ) : null}
        {status.status === "unavailable" ? (
          <p className="text-caption text-destructive" aria-live="polite">
            Steam status unavailable
          </p>
        ) : null}
        {status.status === "ready" ? (
          <>
            <div className={cn("flex items-start gap-2.5", steamLayoutClasses.profile)}>
              {profileHref ? (
                <a
                  href={profileHref}
                  target="_blank"
                  rel="noreferrer"
                  className="group flex min-w-0 flex-1 items-start gap-2.5"
                >
                  <div className="size-9 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-border/60">
                    {avatarSrc ? (
                      <img src={avatarSrc} alt="" className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted-foreground">
                        <UserRound className="size-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <span className="truncate text-caption font-medium group-hover:underline">
                      @{status.username}
                    </span>
                    <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-caption text-muted-foreground tabular-nums">
                      {status.currentGame ? (
                        <span>Session {formatDuration(status.currentGame.sessionSec)}</span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                        {formatPlaytimeMinutes(totalRecentPlaytimeMin(status))} in last 2 weeks
                      </span>
                    </p>
                  </div>
                </a>
              ) : (
                <>
                  <div className="size-9 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-border/60">
                    {avatarSrc ? (
                      <img src={avatarSrc} alt="" className="size-full object-cover" />
                    ) : (
                      <div className="flex size-full items-center justify-center text-muted-foreground">
                        <UserRound className="size-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <p className="truncate text-caption font-medium">@{status.username}</p>
                    <p className="flex min-w-0 flex-wrap items-center gap-x-2 text-caption text-muted-foreground tabular-nums">
                      {status.currentGame ? (
                        <span>Session {formatDuration(status.currentGame.sessionSec)}</span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <Clock3 className="size-3 shrink-0" aria-hidden="true" />
                        {formatPlaytimeMinutes(totalRecentPlaytimeMin(status))} in last 2 weeks
                      </span>
                    </p>
                  </div>
                </>
              )}
            </div>
            {recentGames.length > 0 ? (
              <div className={steamLayoutClasses.list}>
                <p className="text-caption text-muted-foreground">Recently played</p>
                {recentGames.map((game) => {
                  const iconSrc = safeHttpUrl(game.iconUrl);
                  return (
                    <div key={game.name} className="flex min-w-0 items-center gap-2 text-caption">
                      <div className="size-6 shrink-0 overflow-hidden rounded bg-muted ring-1 ring-border/60">
                        {iconSrc ? (
                          <img src={iconSrc} alt="" className="size-full object-cover" />
                        ) : (
                          <div className="flex size-full items-center justify-center text-muted-foreground">
                            <SteamIcon className="size-3" />
                          </div>
                        )}
                      </div>
                      <span className="min-w-0 flex-1 truncate">{game.name}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {formatPlaytimeMinutes(game.playtime2WeeksMin)}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
};
