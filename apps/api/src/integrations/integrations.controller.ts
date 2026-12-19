import { Controller, Get } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  GITHUB_STATUS_ROUTE,
  type GithubStatusResponse,
  GOOGLE_CALENDAR_STATUS_ROUTE,
  GOOGLE_TASKS_STATUS_ROUTE,
  type GoogleCalendarStatusResponse,
  type GoogleTasksStatusResponse,
  parseGithubStatusResponse,
  parseGoogleCalendarStatusResponse,
  parseGoogleTasksStatusResponse,
  parseSteamStatusResponse,
  refreshQuerySchema,
  STEAM_STATUS_ROUTE,
  type SteamStatusResponse,
} from "@pryladova/shared";
import { ZodQuery } from "../http/zod.decorators.js";
import { GithubService } from "./github.service.js";
import { GoogleCalendarService } from "./google-calendar.service.js";
import { GoogleTasksService } from "./google-tasks.service.js";
import { SteamService } from "./steam.service.js";

const parseRefresh = (value: string | undefined): boolean => value === "1" || value === "true";

@Controller()
export class IntegrationsController {
  constructor(
    private readonly githubService: GithubService,
    private readonly steamService: SteamService,
    private readonly googleCalendarService: GoogleCalendarService,
    private readonly googleTasksService: GoogleTasksService,
  ) {}

  @Get(GITHUB_STATUS_ROUTE)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getGithubStatus(
    @ZodQuery(refreshQuerySchema) query: unknown,
  ): Promise<GithubStatusResponse> {
    const parsed = refreshQuerySchema.parse(query);
    const response = await this.githubService.getStatus(parseRefresh(parsed.refresh));
    return parseGithubStatusResponse(response);
  }

  @Get(STEAM_STATUS_ROUTE)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getSteamStatus(@ZodQuery(refreshQuerySchema) query: unknown): Promise<SteamStatusResponse> {
    const parsed = refreshQuerySchema.parse(query);
    const response = await this.steamService.getStatus(parseRefresh(parsed.refresh));
    return parseSteamStatusResponse(response);
  }

  @Get(GOOGLE_CALENDAR_STATUS_ROUTE)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getGoogleCalendarStatus(
    @ZodQuery(refreshQuerySchema) query: unknown,
  ): Promise<GoogleCalendarStatusResponse> {
    const parsed = refreshQuerySchema.parse(query);
    const response = await this.googleCalendarService.getStatus(parseRefresh(parsed.refresh));
    return parseGoogleCalendarStatusResponse(response);
  }

  @Get(GOOGLE_TASKS_STATUS_ROUTE)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getGoogleTasksStatus(
    @ZodQuery(refreshQuerySchema) query: unknown,
  ): Promise<GoogleTasksStatusResponse> {
    const parsed = refreshQuerySchema.parse(query);
    const response = await this.googleTasksService.getStatus(parseRefresh(parsed.refresh));
    return parseGoogleTasksStatusResponse(response);
  }
}
