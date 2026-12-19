import { Injectable, Logger } from "@nestjs/common";
import { type GoogleTasksStatusResponse, parseGoogleTasksStatusResponse } from "@pryladova/shared";
import { SettingsService } from "../settings/settings.service.js";
import { createCircuitBreaker, fetchUpstream, jitterTtlMs } from "../upstream/upstream.logic.js";
import { GoogleAccountService } from "./google-account.service.js";
import { googleTasksSchema, summarizeTasks } from "./google-tasks.logic.js";
import { GoogleTokenRefreshError, GoogleTokenService } from "./google-token.service.js";

const CACHE_TTL_MS = 10 * 60 * 1000;
const DEFAULT_TASK_LIST_ID = "@default";

type CachedReady = Extract<GoogleTasksStatusResponse, { status: "ready" }>;

@Injectable()
export class GoogleTasksService {
  private readonly logger = new Logger(GoogleTasksService.name);
  private readonly breaker = createCircuitBreaker();
  private cached: { ready: CachedReady; expiresAt: number } | null = null;

  constructor(
    private readonly googleTokenService: GoogleTokenService,
    private readonly settingsService: SettingsService,
    private readonly googleAccountService: GoogleAccountService,
  ) {}

  async getStatus(refresh = false): Promise<GoogleTasksStatusResponse> {
    if (!this.googleTokenService.isGoogleClientConfigured()) {
      return parseGoogleTasksStatusResponse({ status: "disabled" });
    }

    const hasDbToken = this.settingsService.hasGoogleRefreshTokenEncrypted();
    const dbTokenPlaintext = this.getDbRefreshTokenPlaintext();
    const resolved = this.googleTokenService.resolveRefreshToken(hasDbToken, dbTokenPlaintext);

    if (!resolved) {
      return parseGoogleTasksStatusResponse({ status: "needs_auth" });
    }

    const now = Date.now();
    if (!refresh && this.cached !== null && now < this.cached.expiresAt) {
      return this.cached.ready;
    }

    try {
      const ready = await this.fetchStatus(hasDbToken, dbTokenPlaintext);
      this.cached = { ready, expiresAt: now + jitterTtlMs(CACHE_TTL_MS) };
      return ready;
    } catch (error: unknown) {
      if (error instanceof GoogleTokenRefreshError) {
        if (error.invalidGrant) {
          if (error.source === "env") {
            if (this.cached !== null) {
              return this.cached.ready;
            }
            return parseGoogleTasksStatusResponse({ status: "misconfigured" });
          }
          await this.settingsService.clearGoogleRefreshTokenEncrypted();
          this.googleTokenService.clearAccessTokenCache();
          return parseGoogleTasksStatusResponse({ status: "needs_auth" });
        }
      }

      if (this.cached !== null) {
        return this.cached.ready;
      }

      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`google tasks fetch failed: ${message}`);
      return parseGoogleTasksStatusResponse({ status: "unavailable" });
    }
  }

  private async fetchStatus(
    hasDbToken: boolean,
    dbTokenPlaintext: string | null,
  ): Promise<CachedReady> {
    const { accessToken } = await this.googleTokenService.getAccessToken(
      hasDbToken,
      dbTokenPlaintext,
    );
    const accountEmail = await this.googleAccountService.resolveAccountEmail(accessToken);
    const now = new Date();
    const nowIso = now.toISOString();

    const response = await fetchUpstream(
      `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(DEFAULT_TASK_LIST_ID)}/tasks?${new URLSearchParams(
        {
          showCompleted: "false",
          showHidden: "false",
          maxResults: "20",
        },
      )}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
      },
      { breaker: this.breaker },
    );

    if (!response.ok) {
      throw new Error(`Google Tasks HTTP ${response.status}`);
    }

    const json: unknown = await response.json();
    const parsed = googleTasksSchema.parse(json);
    const summary = summarizeTasks(parsed.items ?? [], now);

    const readyResponse = parseGoogleTasksStatusResponse({
      status: "ready",
      accountEmail,
      openCount: summary.openCount,
      dueTodayCount: summary.dueTodayCount,
      tasks: summary.tasks,
      fetchedAt: nowIso,
    });
    if (readyResponse.status !== "ready") {
      throw new Error("Google Tasks status response was not ready");
    }
    return readyResponse;
  }

  private getDbRefreshTokenPlaintext(): string | null {
    const encrypted = this.settingsService.getGoogleRefreshTokenEncrypted();
    if (!encrypted) {
      return null;
    }

    try {
      return this.googleTokenService.decryptRefreshToken(encrypted);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`google refresh token decrypt failed: ${message}`);
      return null;
    }
  }
}
