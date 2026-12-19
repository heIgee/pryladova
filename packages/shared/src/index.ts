import { z } from "zod";

export {
  formatPersistenceError,
  isPermissionDeniedError,
  isSchemaMissingError,
  PERMISSION_DENIED_MESSAGE,
  persistenceFailureMessage,
  SCHEMA_MISSING_MESSAGE,
} from "./persistence-error.js";
export {
  pickRandomSpinnerVerb,
  pickSpinnerVerb,
  SPINNER_VERBS,
  type SpinnerVerb,
} from "./spinner-verbs.js";
export { weatherCodeToCondition } from "./weather-codes.js";

export const SETTINGS_ROUTE = "/api/settings";
export const HISTORY_ROUTE = "/api/history";
export const HEALTH_ROUTE = "/api/health";
export const HEALTH_LIVE_ROUTE = "/api/health/live";
export const HEALTH_READY_ROUTE = "/api/health/ready";
export const OPENAPI_ROUTE = "/api/openapi.json";
export const AUTH_LOGIN_ROUTE = "/api/auth/login";
export const AUTH_LOGOUT_ROUTE = "/api/auth/logout";
export const AUTH_SESSION_ROUTE = "/api/auth/session";
export const WEATHER_ROUTE = "/api/weather";
export const WEATHER_CITIES_ROUTE = "/api/weather/cities";
export const WEATHER_REVERSE_ROUTE = "/api/weather/reverse";
export const GITHUB_STATUS_ROUTE = "/api/integrations/github";
export const STEAM_STATUS_ROUTE = "/api/integrations/steam";
export const GOOGLE_CALENDAR_STATUS_ROUTE = "/api/integrations/google/calendar";
export const GOOGLE_TASKS_STATUS_ROUTE = "/api/integrations/google/tasks";
export const GOOGLE_CONNECT_ROUTE = "/api/integrations/google/connect";
export const GOOGLE_CALLBACK_ROUTE = "/api/integrations/google/callback";
export const GOOGLE_DISCONNECT_ROUTE = "/api/integrations/google/disconnect";
export const PANEL_WS_ROUTE = "/api/ws/panel";
export const AGENT_WS_ROUTE = "/api/ws/agent";

/** Max base64 album-art payload length accepted on ingest (~512 KB). */
export const THUMBNAIL_DATA_URL_MAX_LENGTH = 512_000;

/** Raster-only: SVG data URLs can carry script and are not album art. */
const RASTER_IMAGE_DATA_URL_PATTERN = /^data:image\/(?:png|jpeg|gif|webp|bmp);base64,/i;

export const isRasterImageDataUrl = (value: string): boolean =>
  RASTER_IMAGE_DATA_URL_PATTERN.test(value);

export const healthResponseSchema = z.object({
  ok: z.literal(true),
  release: z.string().min(1).optional(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

const optionalQueryStringSchema = z.string().optional();

export const refreshQuerySchema = z.object({
  refresh: optionalQueryStringSchema,
});

export const weatherQuerySchema = z.object({
  lat: optionalQueryStringSchema,
  lon: optionalQueryStringSchema,
  refresh: optionalQueryStringSchema,
});

export const weatherCitiesQuerySchema = z.object({
  q: optionalQueryStringSchema,
});

export const weatherReverseQuerySchema = z.object({
  lat: z.string().min(1),
  lon: z.string().min(1),
});

export const googleConnectQuerySchema = z.object({
  reconnect: optionalQueryStringSchema,
});

export const googleCallbackQuerySchema = z.object({
  code: optionalQueryStringSchema,
  state: optionalQueryStringSchema,
  error: optionalQueryStringSchema,
});

export const loginRequestSchema = z.object({
  password: z.string().min(1),
});

export const authSessionResponseSchema = z.object({
  authenticated: z.boolean(),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type AuthSessionResponse = z.infer<typeof authSessionResponseSchema>;

export const SECURE_APP_NAME = "Secure";
export const SECURE_WINDOW_TITLE = "Redacted";

export const isRedactedTelemetry = (appName: string, windowTitle: string): boolean =>
  appName === SECURE_APP_NAME && windowTitle === SECURE_WINDOW_TITLE;

export const normalizeAppName = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const trimmedNonEmptyString = z.string().trim().min(1);

export const activityCategorySchema = z.enum([
  "Coding",
  "Gaming",
  "Browsing",
  "Media",
  "Communication",
  "Design",
  "Productivity",
  "System",
  "Other",
]);

export const workRelatedSchema = z.enum(["yes", "no", "maybe"]);

export const windowClassificationSchema = z.object({
  category: activityCategorySchema,
  displayAppName: z.string().min(1),
  workRelated: workRelatedSchema.describe(
    "yes = clearly work; no = clearly personal/leisure; maybe = ambiguous (e.g. browser with mixed tabs, unclear context)",
  ),
});

export const settingsSchema = z.object({
  classificationEnabled: z.boolean(),
});

export const settingsPutResponseSchema = settingsSchema.extend({
  persisted: z.boolean(),
});

export const agentIdSchema = z.string().trim().min(1).max(253);

export const historyQuerySchema = z
  .object({
    agentId: agentIdSchema.optional(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
  })
  .refine((query) => query.from < query.to, {
    message: "from must be before to",
    path: ["from"],
  })
  .refine(
    (query) => {
      const fromMs = Date.parse(query.from);
      const toMs = Date.parse(query.to);
      const maxRangeMs = 7 * 24 * 60 * 60 * 1000;
      return toMs - fromMs <= maxRangeMs;
    },
    {
      message: "range must not exceed 7 days",
      path: ["to"],
    },
  );

export const historyEntrySchema = z.object({
  appName: trimmedNonEmptyString,
  durationSec: z.number().int().nonnegative(),
  switchCount: z.number().int().nonnegative().optional(),
});

/** Non-default segment ends; focus changes are implied by the next span. */
export const historySpanCloseReasonSchema = z.enum(["stale", "shutdown"]);

export const historySpanSchema = z.object({
  appName: trimmedNonEmptyString,
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime(),
  open: z.boolean().optional(),
  closeReason: historySpanCloseReasonSchema.optional(),
});

export const historyResponseSchema = z.object({
  entries: z.array(historyEntrySchema),
  spans: z.array(historySpanSchema).default([]),
});

export const classificationStatusSchema = z.enum([
  "pending",
  "ready",
  "failed",
  "misconfigured",
  "disabled",
]);

export const telemetryPayloadSchema = z.object({
  appName: trimmedNonEmptyString,
  windowTitle: z.string().trim().min(1),
  capturedAt: z.iso.datetime(),
});

export const playbackStatusSchema = z.enum(["playing", "paused", "stopped", "unknown"]);

export const hostMediaSchema = z.object({
  title: z.string().min(1),
  artist: z.string().nullable(),
  albumTitle: z.string().nullable(),
  appName: z.string().nullable(),
  playbackStatus: playbackStatusSchema,
  thumbnailDataUrl: z
    .string()
    .regex(RASTER_IMAGE_DATA_URL_PATTERN)
    .max(THUMBNAIL_DATA_URL_MAX_LENGTH)
    .nullable()
    .default(null),
});

export const weatherReadySchema = z.object({
  status: z.literal("ready"),
  temperatureC: z.number(),
  weatherCode: z.number().int(),
  condition: z.string().min(1),
  fetchedAt: z.iso.datetime(),
});

export const weatherResponseSchema = z.discriminatedUnion("status", [
  weatherReadySchema,
  z.object({ status: z.literal("disabled") }),
  z.object({ status: z.literal("unavailable") }),
]);

export const ciCheckStatusSchema = z.enum([
  "success",
  "failure",
  "pending",
  "skipped",
  "none",
  "denied",
  "unknown",
]);

export const githubCiCheckSchema = z.object({
  repo: z.string().min(1),
  status: ciCheckStatusSchema,
});

export const githubStatusReadySchema = z.object({
  status: z.literal("ready"),
  username: z.string().min(1),
  avatarUrl: z.url().nullable(),
  profileUrl: z.url().nullable(),
  publicRepos: z.number().int().nonnegative(),
  followers: z.number().int().nonnegative(),
  commitsToday: z.number().int().nonnegative(),
  openPullRequests: z.number().int().nonnegative(),
  checks: z.array(githubCiCheckSchema),
  fetchedAt: z.iso.datetime(),
});

export const githubStatusResponseSchema = z.discriminatedUnion("status", [
  githubStatusReadySchema,
  z.object({ status: z.literal("disabled") }),
  z.object({ status: z.literal("unavailable") }),
]);

export const steamPersonaStateSchema = z.enum(["offline", "online", "away", "busy", "snooze"]);

export const steamCurrentGameSchema = z.object({
  name: z.string().min(1),
  sessionSec: z.number().int().nonnegative(),
});

export const steamRecentlyPlayedSchema = z.object({
  name: z.string().min(1),
  playtime2WeeksMin: z.number().int().nonnegative(),
  iconUrl: z.url().nullable(),
});

export const steamStatusReadySchema = z.object({
  status: z.literal("ready"),
  username: z.string().min(1),
  personaState: steamPersonaStateSchema,
  avatarUrl: z.url().nullable(),
  profileUrl: z.url().nullable(),
  currentGame: steamCurrentGameSchema.nullable(),
  recentlyPlayed: z.array(steamRecentlyPlayedSchema),
  fetchedAt: z.iso.datetime(),
});

export const steamStatusResponseSchema = z.discriminatedUnion("status", [
  steamStatusReadySchema,
  z.object({ status: z.literal("disabled") }),
  z.object({ status: z.literal("unavailable") }),
]);

export const calendarEventSchema = z.object({
  title: z.string().min(1),
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  allDay: z.boolean(),
  /** YYYY-MM-DD from Google for all-day events — display without timezone shift. */
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export const googleCalendarStatusReadySchema = z.object({
  status: z.literal("ready"),
  accountEmail: z.string().email().nullable(),
  inMeeting: z.boolean(),
  currentEvent: calendarEventSchema.nullable(),
  upcomingEvents: z.array(calendarEventSchema).max(5),
  fetchedAt: z.iso.datetime(),
});

export const googleCalendarStatusResponseSchema = z.discriminatedUnion("status", [
  googleCalendarStatusReadySchema,
  z.object({ status: z.literal("disabled") }),
  z.object({ status: z.literal("needs_auth") }),
  z.object({ status: z.literal("unavailable") }),
  z.object({ status: z.literal("misconfigured") }),
]);

export const googleTaskItemSchema = z.object({
  title: z.string().min(1),
  dueAt: z.iso.datetime().nullable(),
});

export const googleTasksStatusReadySchema = z.object({
  status: z.literal("ready"),
  accountEmail: z.string().email().nullable(),
  openCount: z.number().int().nonnegative(),
  dueTodayCount: z.number().int().nonnegative(),
  tasks: z.array(googleTaskItemSchema),
  fetchedAt: z.iso.datetime(),
});

export const googleTasksStatusResponseSchema = z.discriminatedUnion("status", [
  googleTasksStatusReadySchema,
  z.object({ status: z.literal("disabled") }),
  z.object({ status: z.literal("needs_auth") }),
  z.object({ status: z.literal("unavailable") }),
  z.object({ status: z.literal("misconfigured") }),
]);

/** Identity key for a media track: same source data yields the same key regardless of case/whitespace. */
export const trackMediaKey = (media: HostMedia): string =>
  [
    media.title.trim().toLowerCase(),
    (media.artist ?? "").trim().toLowerCase(),
    (media.albumTitle ?? "").trim().toLowerCase(),
    (media.appName ?? "").trim().toLowerCase(),
  ].join("|");

export const hostPayloadSchema = z.object({
  idleMs: z.number().nonnegative(),
  cpuPercent: z.number().min(0).max(100),
  ramPercent: z.number().min(0).max(100),
  uptimeSec: z.number().nonnegative(),
  media: hostMediaSchema.nullable(),
  capturedAt: z.iso.datetime(),
});

export const telemetryStateSchema = telemetryPayloadSchema.extend({
  receivedAt: z.iso.datetime(),
  classification: windowClassificationSchema.nullable(),
  classificationStatus: classificationStatusSchema,
  host: hostPayloadSchema.nullable(),
});

export const panelWsMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("state"),
    telemetry: telemetryStateSchema,
  }),
  z.object({
    type: z.literal("host"),
    host: hostPayloadSchema,
  }),
  z.object({
    type: z.literal("empty"),
  }),
]);

/** Per-agent order and idempotency key. capturedAt stays the interval boundary. */
const agentSequenceSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

export const agentWsInboundSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("update"),
    agentId: agentIdSchema,
    host: hostPayloadSchema,
    telemetry: telemetryPayloadSchema.optional(),
    sequence: agentSequenceSchema,
  }),
  z.object({
    type: z.literal("shutdown"),
    agentId: agentIdSchema,
    capturedAt: z.iso.datetime(),
    sequence: agentSequenceSchema,
  }),
  z.object({
    type: z.literal("session_lock"),
    agentId: agentIdSchema,
    capturedAt: z.iso.datetime(),
    sequence: agentSequenceSchema,
  }),
]);

export type ActivityCategory = z.infer<typeof activityCategorySchema>;
export type WindowClassification = z.infer<typeof windowClassificationSchema>;
export type WorkRelated = z.infer<typeof workRelatedSchema>;
export type ClassificationStatus = z.infer<typeof classificationStatusSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type SettingsPutResponse = z.infer<typeof settingsPutResponseSchema>;
export type HistoryEntry = z.infer<typeof historyEntrySchema>;
export type HistorySpan = z.infer<typeof historySpanSchema>;
export type HistorySpanCloseReason = z.infer<typeof historySpanCloseReasonSchema>;
export type HistoryResponse = z.infer<typeof historyResponseSchema>;
export type TelemetryPayload = z.infer<typeof telemetryPayloadSchema>;
export type PlaybackStatus = z.infer<typeof playbackStatusSchema>;
export type HostMedia = z.infer<typeof hostMediaSchema>;
export type HostPayload = z.infer<typeof hostPayloadSchema>;
export type TelemetryState = z.infer<typeof telemetryStateSchema>;
export type PanelWsMessage = z.infer<typeof panelWsMessageSchema>;
export type AgentWsInbound = z.infer<typeof agentWsInboundSchema>;
export type WeatherReady = z.infer<typeof weatherReadySchema>;
export type WeatherResponse = z.infer<typeof weatherResponseSchema>;
export type CiCheckStatus = z.infer<typeof ciCheckStatusSchema>;
export type GithubCiCheck = z.infer<typeof githubCiCheckSchema>;
export type GithubStatusReady = z.infer<typeof githubStatusReadySchema>;
export type GithubStatusResponse = z.infer<typeof githubStatusResponseSchema>;
export type SteamPersonaState = z.infer<typeof steamPersonaStateSchema>;
export type SteamCurrentGame = z.infer<typeof steamCurrentGameSchema>;
export type SteamRecentlyPlayed = z.infer<typeof steamRecentlyPlayedSchema>;
export type SteamStatusReady = z.infer<typeof steamStatusReadySchema>;
export type SteamStatusResponse = z.infer<typeof steamStatusResponseSchema>;
export type CalendarEvent = z.infer<typeof calendarEventSchema>;
export type GoogleCalendarStatusReady = z.infer<typeof googleCalendarStatusReadySchema>;
export type GoogleCalendarStatusResponse = z.infer<typeof googleCalendarStatusResponseSchema>;
export type GoogleTaskItem = z.infer<typeof googleTaskItemSchema>;
export type GoogleTasksStatusReady = z.infer<typeof googleTasksStatusReadySchema>;
export type GoogleTasksStatusResponse = z.infer<typeof googleTasksStatusResponseSchema>;

/** Keep the last track across empty host ticks, then drop it. */
export const HOST_MEDIA_HOLD_MS = 30_000;

export type MediaHoldState = {
  absentSinceMs: number | null;
};

export const holdHostMedia = (
  previous: HostPayload | null | undefined,
  incoming: HostPayload,
  hold: MediaHoldState,
  nowMs: number,
): { host: HostPayload; hold: MediaHoldState } => {
  if (incoming.media || !previous?.media) {
    return { host: incoming, hold: { absentSinceMs: null } };
  }

  const absentSinceMs = hold.absentSinceMs ?? nowMs;
  if (nowMs - absentSinceMs >= HOST_MEDIA_HOLD_MS) {
    return { host: incoming, hold: { absentSinceMs: null } };
  }

  return {
    host: { ...incoming, media: previous.media },
    hold: { absentSinceMs },
  };
};

export const mergeHostPayload = (
  previous: HostPayload | null | undefined,
  incoming: HostPayload,
): HostPayload => {
  if (!incoming.media || !previous?.media) {
    return incoming;
  }

  const sameTrack = trackMediaKey(previous.media) === trackMediaKey(incoming.media);
  const preservedThumbnail =
    sameTrack && !incoming.media.thumbnailDataUrl && previous.media.thumbnailDataUrl
      ? previous.media.thumbnailDataUrl
      : incoming.media.thumbnailDataUrl;

  if (preservedThumbnail === incoming.media.thumbnailDataUrl) {
    return incoming;
  }

  return {
    ...incoming,
    media: {
      ...incoming.media,
      thumbnailDataUrl: preservedThumbnail,
    },
  };
};

/** Host-only panel WS updates omit thumbnails — clients merge by track key. */
export const hostPayloadForPanelWs = (host: HostPayload): HostPayload => {
  if (!host.media?.thumbnailDataUrl) {
    return host;
  }

  return {
    ...host,
    media: {
      ...host.media,
      thumbnailDataUrl: null,
    },
  };
};

export const mergeTelemetryHost = (
  telemetry: TelemetryState,
  incomingHost: HostPayload,
): TelemetryState => ({
  ...telemetry,
  host: mergeHostPayload(telemetry.host, incomingHost),
});

/** Reconnect snapshots replace window telemetry but should keep cached host media art. */
export const mergeTelemetryState = (
  previous: TelemetryState,
  incoming: TelemetryState,
): TelemetryState => ({
  ...incoming,
  host: incoming.host ? mergeHostPayload(previous.host, incoming.host) : previous.host,
});

export const geocodeCitySchema = z.object({
  label: z.string().min(1),
  lat: z.number(),
  lon: z.number(),
});

export const geocodeCitiesResponseSchema = z.array(geocodeCitySchema);

export type GeocodeCity = z.infer<typeof geocodeCitySchema>;

export const parseSettings = (body: unknown): Settings => settingsSchema.parse(body);

export const parseSettingsPutResponse = (body: unknown): SettingsPutResponse =>
  settingsPutResponseSchema.parse(body);

export const parseHistoryResponse = (response: unknown): HistoryResponse =>
  historyResponseSchema.parse(response);

export const parseTelemetryState = (state: unknown): TelemetryState =>
  telemetryStateSchema.parse(state);

export const parseHealthResponse = (response: unknown): HealthResponse =>
  healthResponseSchema.parse(response);

export const parseLoginRequest = (body: unknown): LoginRequest => loginRequestSchema.parse(body);

export const parseAuthSessionResponse = (response: unknown): AuthSessionResponse =>
  authSessionResponseSchema.parse(response);

export const parseWeatherResponse = (response: unknown): WeatherResponse =>
  weatherResponseSchema.parse(response);

export const parseGithubStatusResponse = (response: unknown): GithubStatusResponse =>
  githubStatusResponseSchema.parse(response);

export const parseSteamStatusResponse = (response: unknown): SteamStatusResponse =>
  steamStatusResponseSchema.parse(response);

export const parseGoogleCalendarStatusResponse = (
  response: unknown,
): GoogleCalendarStatusResponse => googleCalendarStatusResponseSchema.parse(response);

export const parseGoogleTasksStatusResponse = (response: unknown): GoogleTasksStatusResponse =>
  googleTasksStatusResponseSchema.parse(response);

export const parseGeocodeCitiesResponse = (response: unknown): GeocodeCity[] =>
  geocodeCitiesResponseSchema.parse(response);

export const parseGeocodeCity = (response: unknown): GeocodeCity =>
  geocodeCitySchema.parse(response);

export const parsePanelWsMessage = (body: unknown): PanelWsMessage =>
  panelWsMessageSchema.parse(body);

export const parseAgentWsInbound = (body: unknown): AgentWsInbound =>
  agentWsInboundSchema.parse(body);
