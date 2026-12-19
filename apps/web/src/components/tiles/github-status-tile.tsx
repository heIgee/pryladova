import type { CiCheckStatus } from "@pryladova/shared";
import { GitCommitHorizontal, GitPullRequest, Users } from "lucide-react";
import type { ReactNode } from "react";
import { GithubIcon } from "@/components/brand-icons";
import { BentoTileHeader } from "@/components/tiles/bento-tile-header";
import { bentoTileCardClassName } from "@/components/tiles/bento-tile-header-layout";
import { IntegrationTileSkeleton } from "@/components/tiles/integration-tile-skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { useBentoTileSize } from "@/hooks/use-bento-tile-size";
import {
  githubLayoutClasses,
  integrationListCap,
  pickGithubLayout,
} from "@/lib/bento-tile-variants";
import type { GithubTileStatus } from "@/lib/integration-status";
import { isIntegrationLoading } from "@/lib/integration-status";
import { safeHttpUrl } from "@/lib/safe-url";
import { cn } from "@/lib/utils";

const ciStatusLabel = (status: CiCheckStatus): string => {
  switch (status) {
    case "success":
      return "Pass";
    case "failure":
      return "Fail";
    case "pending":
      return "Running";
    case "skipped":
      return "Skipped";
    case "none":
      return "No runs";
    case "denied":
      return "No access";
    case "unknown":
      return "Unknown";
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled CI status: ${String(unhandled)}`);
    }
  }
};

const ciStatusVariant = (status: CiCheckStatus): "destructive" | "secondary" => {
  switch (status) {
    case "failure":
      return "destructive";
    case "pending":
    case "success":
    case "skipped":
    case "none":
    case "denied":
    case "unknown":
      return "secondary";
    default: {
      const unhandled: never = status;
      throw new Error(`Unhandled CI status: ${String(unhandled)}`);
    }
  }
};

const StatCell = ({
  icon,
  label,
  value,
  cellClassName,
  valueClassName,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  cellClassName: string;
  valueClassName: string;
}) => (
  <div className={cellClassName}>
    <div className="flex items-center gap-1 text-caption text-muted-foreground">
      {icon}
      <span>{label}</span>
    </div>
    <p className={valueClassName}>{value}</p>
  </div>
);

export const GithubStatusTile = ({
  status,
  className,
}: {
  status: GithubTileStatus;
  className?: string;
}) => {
  const size = useBentoTileSize();
  const variant = pickGithubLayout(size);
  const layout = githubLayoutClasses[variant];
  const listCap = integrationListCap(size.row);
  const checks = status.status === "ready" ? status.checks.slice(0, listCap) : [];
  const profileHref = status.status === "ready" ? safeHttpUrl(status.profileUrl) : null;
  const avatarSrc = status.status === "ready" ? safeHttpUrl(status.avatarUrl) : null;
  const avatarFrameClass =
    "size-9 shrink-0 overflow-hidden rounded-lg bg-muted ring-1 ring-border/60";
  const avatar = avatarSrc ? (
    <div className={avatarFrameClass}>
      <img src={avatarSrc} alt="" className="size-full object-cover" />
    </div>
  ) : null;

  return (
    <Card size="sm" className={cn(bentoTileCardClassName, className)} data-testid="github-tile">
      <BentoTileHeader
        testId="github-tile-header"
        icon={<GithubIcon className="size-3.5 shrink-0" />}
        title="GitHub"
      />
      <CardContent
        className={cn("min-h-0 flex-1", layout.body)}
        data-bento-layout={variant}
        data-bento-list-cap={listCap}
      >
        {isIntegrationLoading(status) ? <IntegrationTileSkeleton /> : null}
        {status.status === "disabled" ? (
          <div className="grid gap-1">
            <p className="text-caption text-muted-foreground">Not configured</p>
            <p className="text-caption text-muted-foreground">
              Set GITHUB_TOKEN and GITHUB_USERNAME
            </p>
          </div>
        ) : null}
        {status.status === "unavailable" ? (
          <p className="text-caption text-destructive" aria-live="polite">
            GitHub status unavailable
          </p>
        ) : null}
        {status.status === "ready" ? (
          <>
            {profileHref ? (
              <a
                href={profileHref}
                target="_blank"
                rel="noreferrer"
                className="group flex min-w-0 items-center gap-2.5"
              >
                {avatar}
                <div className="min-w-0 flex-1">
                  <span className="truncate text-caption font-medium group-hover:underline">
                    @{status.username}
                  </span>
                  <p className="text-caption text-muted-foreground tabular-nums">
                    {status.publicRepos} repos · {status.followers} followers
                  </p>
                </div>
              </a>
            ) : (
              <div className="flex items-center gap-2.5">
                {avatar}
                <div className="min-w-0 flex-1">
                  <span className="truncate text-caption font-medium">@{status.username}</span>
                  <p className="text-caption text-muted-foreground tabular-nums">
                    {status.publicRepos} repos · {status.followers} followers
                  </p>
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <StatCell
                icon={<GitCommitHorizontal className="size-3" aria-hidden="true" />}
                label="Commits today"
                value={status.commitsToday > 99 ? "99+" : String(status.commitsToday)}
                cellClassName={layout.statCell}
                valueClassName={layout.statValue}
              />
              <StatCell
                icon={<GitPullRequest className="size-3" aria-hidden="true" />}
                label="Open PRs"
                value={status.openPullRequests > 99 ? "99+" : String(status.openPullRequests)}
                cellClassName={layout.statCell}
                valueClassName={layout.statValue}
              />
            </div>
            {checks.length > 0 ? (
              <div className="mt-auto grid auto-rows-min content-start gap-1">
                <p className="text-caption text-muted-foreground">Latest CI</p>
                {checks.map((check) => (
                  <div
                    key={check.repo}
                    className="flex min-w-0 items-center justify-between gap-2 text-caption"
                  >
                    <span className="truncate text-muted-foreground">{check.repo}</span>
                    <Badge variant={ciStatusVariant(check.status)}>
                      {ciStatusLabel(check.status)}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mt-auto flex items-center gap-1.5 text-caption text-muted-foreground">
                <Users className="size-3" aria-hidden="true" />
                <span>No recent CI runs</span>
              </div>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
};
