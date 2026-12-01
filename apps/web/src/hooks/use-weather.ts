import type { WeatherResponse } from "@pryladova/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { WEATHER_POLL_INTERVAL_MS } from "@/lib/panel";
import { queryKeys } from "@/lib/query-keys";
import { fetchWeather } from "@/lib/weather";
import {
  persistWeatherLocation,
  readStoredWeatherLocation,
  type WeatherLocation,
} from "@/lib/weather-location";

const WEATHER_PENDING: WeatherResponse = { status: "disabled" };

export const useWeather = () => {
  const queryClient = useQueryClient();
  const [weatherLocation, setWeatherLocation] = useState<WeatherLocation | null>(() =>
    readStoredWeatherLocation(),
  );

  const weatherQuery = useQuery({
    queryKey: queryKeys.weather(weatherLocation),
    queryFn: () => fetchWeather(weatherLocation),
    refetchInterval: WEATHER_POLL_INTERVAL_MS,
    refetchIntervalInBackground: true,
  });

  const handleLocationChange = (location: WeatherLocation): void => {
    persistWeatherLocation(location);
    setWeatherLocation(location);
  };

  const handleRefresh = async (): Promise<void> => {
    const next = await fetchWeather(weatherLocation, { refresh: true });
    queryClient.setQueryData(queryKeys.weather(weatherLocation), next);
  };

  return {
    weather: weatherQuery.data ?? WEATHER_PENDING,
    weatherLocation,
    handleLocationChange,
    handleRefresh,
  };
};
