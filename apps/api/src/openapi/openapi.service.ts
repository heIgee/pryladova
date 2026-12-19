import { Injectable } from "@nestjs/common";
import {
  AUTH_LOGIN_ROUTE,
  AUTH_LOGOUT_ROUTE,
  AUTH_SESSION_ROUTE,
  authSessionResponseSchema,
  GITHUB_STATUS_ROUTE,
  GOOGLE_CALENDAR_STATUS_ROUTE,
  GOOGLE_CALLBACK_ROUTE,
  GOOGLE_CONNECT_ROUTE,
  GOOGLE_DISCONNECT_ROUTE,
  GOOGLE_TASKS_STATUS_ROUTE,
  geocodeCitiesResponseSchema,
  geocodeCitySchema,
  githubStatusResponseSchema,
  googleCalendarStatusResponseSchema,
  googleCallbackQuerySchema,
  googleConnectQuerySchema,
  googleTasksStatusResponseSchema,
  HEALTH_LIVE_ROUTE,
  HEALTH_READY_ROUTE,
  HEALTH_ROUTE,
  HISTORY_ROUTE,
  healthResponseSchema,
  historyQuerySchema,
  historyResponseSchema,
  loginRequestSchema,
  OPENAPI_ROUTE,
  refreshQuerySchema,
  SETTINGS_ROUTE,
  STEAM_STATUS_ROUTE,
  settingsPutResponseSchema,
  settingsSchema,
  steamStatusResponseSchema,
  WEATHER_CITIES_ROUTE,
  WEATHER_REVERSE_ROUTE,
  WEATHER_ROUTE,
  weatherCitiesQuerySchema,
  weatherQuerySchema,
  weatherResponseSchema,
  weatherReverseQuerySchema,
} from "@pryladova/shared";
import { z } from "zod";

const jsonSchemaFromZod = (schema: z.ZodType): Record<string, unknown> => {
  const json: unknown = z.toJSONSchema(schema);
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    throw new Error("Zod JSON schema was not an object");
  }

  const record: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(json)) {
    if (key !== "$schema") {
      record[key] = value;
    }
  }
  return record;
};

const jsonContent = (schema: z.ZodType): Record<string, unknown> => ({
  "application/json": {
    schema: jsonSchemaFromZod(schema),
  },
});

const queryParameters = (schema: z.ZodType): Record<string, unknown>[] => {
  const json = jsonSchemaFromZod(schema);
  const properties = json.properties;
  if (!properties || typeof properties !== "object" || Array.isArray(properties)) {
    return [];
  }

  const required = Array.isArray(json.required)
    ? json.required.filter((name): name is string => typeof name === "string")
    : [];

  return Object.entries(properties).map(([name, propertySchema]) => ({
    name,
    in: "query",
    required: required.includes(name),
    schema: propertySchema,
  }));
};

@Injectable()
export class OpenApiService {
  getDocument(): Record<string, unknown> {
    return {
      openapi: "3.1.0",
      info: {
        title: "Pryladova API",
        version: "0.0.0",
      },
      paths: {
        [HEALTH_ROUTE]: {
          get: {
            summary: "Liveness probe",
            responses: {
              "200": { description: "API is up", content: jsonContent(healthResponseSchema) },
            },
          },
        },
        [HEALTH_LIVE_ROUTE]: {
          get: {
            summary: "Liveness probe",
            responses: {
              "200": { description: "API is up", content: jsonContent(healthResponseSchema) },
            },
          },
        },
        [HEALTH_READY_ROUTE]: {
          get: {
            summary: "Readiness probe",
            responses: {
              "200": {
                description: "Supabase ping succeeded",
                content: jsonContent(healthResponseSchema),
              },
              "503": { description: "Supabase is unconfigured or the ping failed" },
            },
          },
        },
        [OPENAPI_ROUTE]: {
          get: {
            summary: "OpenAPI document",
            responses: { "200": { description: "OpenAPI 3 JSON" } },
          },
        },
        [AUTH_LOGIN_ROUTE]: {
          post: {
            summary: "Create a panel session",
            requestBody: { required: true, content: jsonContent(loginRequestSchema) },
            responses: {
              "204": { description: "Session cookie set" },
              "400": { description: "Invalid body" },
              "401": { description: "Invalid credentials" },
            },
          },
        },
        [AUTH_LOGOUT_ROUTE]: {
          post: {
            summary: "Clear the panel session",
            responses: { "204": { description: "Session cookie cleared" } },
          },
        },
        [AUTH_SESSION_ROUTE]: {
          get: {
            summary: "Read panel session state",
            responses: {
              "200": {
                description: "Session state",
                content: jsonContent(authSessionResponseSchema),
              },
            },
          },
        },
        [SETTINGS_ROUTE]: {
          get: {
            summary: "Read hub settings",
            responses: { "200": { description: "Settings", content: jsonContent(settingsSchema) } },
          },
          put: {
            summary: "Update hub settings",
            requestBody: { required: true, content: jsonContent(settingsSchema) },
            responses: {
              "200": {
                description: "Updated settings",
                content: jsonContent(settingsPutResponseSchema),
              },
              "400": { description: "Invalid body" },
            },
          },
        },
        [HISTORY_ROUTE]: {
          get: {
            summary: "Read activity history",
            parameters: queryParameters(historyQuerySchema),
            responses: {
              "200": { description: "History", content: jsonContent(historyResponseSchema) },
              "400": { description: "Invalid query" },
            },
          },
        },
        [WEATHER_ROUTE]: {
          get: {
            summary: "Read weather",
            parameters: queryParameters(weatherQuerySchema),
            responses: {
              "200": { description: "Weather", content: jsonContent(weatherResponseSchema) },
            },
          },
        },
        [WEATHER_CITIES_ROUTE]: {
          get: {
            summary: "Search weather cities",
            parameters: queryParameters(weatherCitiesQuerySchema),
            responses: {
              "200": {
                description: "City matches",
                content: jsonContent(geocodeCitiesResponseSchema),
              },
            },
          },
        },
        [WEATHER_REVERSE_ROUTE]: {
          get: {
            summary: "Reverse-geocode coordinates",
            parameters: queryParameters(weatherReverseQuerySchema),
            responses: {
              "200": { description: "City", content: jsonContent(geocodeCitySchema) },
              "400": { description: "Invalid query" },
            },
          },
        },
        [GITHUB_STATUS_ROUTE]: {
          get: {
            summary: "GitHub status",
            parameters: queryParameters(refreshQuerySchema),
            responses: {
              "200": {
                description: "GitHub tile",
                content: jsonContent(githubStatusResponseSchema),
              },
            },
          },
        },
        [STEAM_STATUS_ROUTE]: {
          get: {
            summary: "Steam status",
            parameters: queryParameters(refreshQuerySchema),
            responses: {
              "200": { description: "Steam tile", content: jsonContent(steamStatusResponseSchema) },
            },
          },
        },
        [GOOGLE_CALENDAR_STATUS_ROUTE]: {
          get: {
            summary: "Google Calendar status",
            parameters: queryParameters(refreshQuerySchema),
            responses: {
              "200": {
                description: "Calendar tile",
                content: jsonContent(googleCalendarStatusResponseSchema),
              },
            },
          },
        },
        [GOOGLE_TASKS_STATUS_ROUTE]: {
          get: {
            summary: "Google Tasks status",
            parameters: queryParameters(refreshQuerySchema),
            responses: {
              "200": {
                description: "Tasks tile",
                content: jsonContent(googleTasksStatusResponseSchema),
              },
            },
          },
        },
        [GOOGLE_CONNECT_ROUTE]: {
          post: {
            summary: "Start Google OAuth",
            parameters: queryParameters(googleConnectQuerySchema),
            responses: { "302": { description: "Redirect to Google" } },
          },
        },
        [GOOGLE_CALLBACK_ROUTE]: {
          get: {
            summary: "Google OAuth callback",
            parameters: queryParameters(googleCallbackQuerySchema),
            responses: { "302": { description: "Redirect back to the panel" } },
          },
        },
        [GOOGLE_DISCONNECT_ROUTE]: {
          post: {
            summary: "Disconnect Google OAuth",
            responses: { "204": { description: "Refresh token cleared" } },
          },
        },
      },
    };
  }
}
