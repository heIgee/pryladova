import type { WeatherLocation } from "./weather-location.js";

export const queryKeys = {
  session: ["session"] as const,
  settings: ["settings"] as const,
  weather: (location: WeatherLocation | null) =>
    ["weather", location?.lat ?? null, location?.lon ?? null] as const,
  github: ["integration", "github"] as const,
  steam: ["integration", "steam"] as const,
  googleCalendar: ["integration", "google-calendar"] as const,
  googleTasks: ["integration", "google-tasks"] as const,
  history: (from: string, to: string) => ["history", from, to] as const,
  apiRelease: (epoch: number) => ["api-release", epoch] as const,
  cities: (query: string) => ["weather-cities", query] as const,
};
