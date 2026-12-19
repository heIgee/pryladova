import { BadRequestException, Controller, Get } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import {
  type GeocodeCity,
  parseGeocodeCitiesResponse,
  parseGeocodeCity,
  parseWeatherResponse,
  WEATHER_CITIES_ROUTE,
  WEATHER_REVERSE_ROUTE,
  WEATHER_ROUTE,
  type WeatherResponse,
  weatherCitiesQuerySchema,
  weatherQuerySchema,
  weatherReverseQuerySchema,
} from "@pryladova/shared";
import { ZodQuery } from "../http/zod.decorators.js";
import { WeatherService } from "./weather.service.js";

const parseCoord = (value: string | undefined): number | undefined => {
  if (value === undefined || value.trim().length === 0) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseRefresh = (value: string | undefined): boolean => value === "1" || value === "true";

@Controller()
export class WeatherController {
  constructor(private readonly weatherService: WeatherService) {}

  @Get(WEATHER_ROUTE)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async getWeather(@ZodQuery(weatherQuerySchema) query: unknown): Promise<WeatherResponse> {
    const parsed = weatherQuerySchema.parse(query);
    const response = await this.weatherService.getWeather(
      parseCoord(parsed.lat),
      parseCoord(parsed.lon),
      parseRefresh(parsed.refresh),
    );
    return parseWeatherResponse(response);
  }

  @Get(WEATHER_CITIES_ROUTE)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async searchCities(@ZodQuery(weatherCitiesQuerySchema) query: unknown): Promise<GeocodeCity[]> {
    const parsed = weatherCitiesQuerySchema.parse(query);
    const results = await this.weatherService.searchCities(parsed.q?.trim() ?? "");
    return parseGeocodeCitiesResponse(results);
  }

  @Get(WEATHER_REVERSE_ROUTE)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async reverseGeocode(@ZodQuery(weatherReverseQuerySchema) query: unknown): Promise<GeocodeCity> {
    const parsed = weatherReverseQuerySchema.parse(query);
    const lat = parseCoord(parsed.lat);
    const lon = parseCoord(parsed.lon);
    if (lat === undefined || lon === undefined) {
      throw new BadRequestException("lat and lon query parameters are required");
    }
    const result = await this.weatherService.reverseGeocode(lat, lon);
    return parseGeocodeCity(result);
  }
}
