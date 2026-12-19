import type { WeatherResponse } from "@pryladova/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { LucideIcon } from "lucide-react";
import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  LocateFixed,
  MapPin,
  RefreshCw,
  Sun,
} from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useWeather } from "@/hooks/use-weather";
import {
  headerChipClassName,
  headerChipOpenClassName,
  headerIconButtonSmClassName,
} from "@/lib/header-chrome";
import { queryKeys } from "@/lib/query-keys";
import { cn } from "@/lib/utils";
import type { GeocodeResult } from "@/lib/weather";
import { reverseGeocodeCity, searchWeatherCities } from "@/lib/weather";
import {
  formatGeolocationError,
  readBrowserLocation,
  type WeatherLocation,
} from "@/lib/weather-location";

const weatherCodeToIcon = (code: number): LucideIcon => {
  if (code === 0) {
    return Sun;
  }
  if (code >= 1 && code <= 3) {
    return Cloud;
  }
  if (code === 45 || code === 48) {
    return CloudFog;
  }
  if (code >= 51 && code <= 57) {
    return CloudDrizzle;
  }
  if (code >= 61 && code <= 67) {
    return CloudRain;
  }
  if (code >= 71 && code <= 77) {
    return CloudSnow;
  }
  if (code >= 80 && code <= 82) {
    return CloudRain;
  }
  if (code >= 85 && code <= 86) {
    return CloudSnow;
  }
  if (code >= 95 && code <= 99) {
    return CloudLightning;
  }
  return Cloud;
};

const MIN_REFRESH_SPIN_MS = 400;
const EMPTY_CITY_RESULTS: GeocodeResult[] = [];
const CITY_SEARCH_DEBOUNCE_MS = 300;

const popoverRowClassName =
  "flex min-h-11 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-caption text-foreground transition-colors hover:bg-muted";

const WEATHER_POPOVER_MARGIN_PX = 16;
const WEATHER_POPOVER_WIDTH_PX = 360;

export const shortWeatherLocationLabel = (label: string): string => {
  const city = label.split(",")[0]?.trim();
  return city && city.length > 0 ? city : label.trim();
};

export const weatherChipLabel = (
  weather: WeatherResponse,
  locationLabel: string | null,
): string => {
  if (weather.status === "ready") {
    return `${Math.round(weather.temperatureC)}° · ${weather.condition}`;
  }
  if (weather.status === "unavailable") {
    return "Unavailable";
  }
  if (locationLabel) {
    return shortWeatherLocationLabel(locationLabel);
  }
  return "Set location";
};

type WeatherPopoverPlace = {
  top: number;
  left: number;
  width: number;
};

export const placeWeatherPopover = (anchor: HTMLElement): WeatherPopoverPlace => {
  const rect = anchor.getBoundingClientRect();
  const width = Math.min(
    WEATHER_POPOVER_WIDTH_PX,
    window.innerWidth - WEATHER_POPOVER_MARGIN_PX * 2,
  );
  const maxLeft = window.innerWidth - WEATHER_POPOVER_MARGIN_PX - width;
  const left = Math.min(
    Math.max(WEATHER_POPOVER_MARGIN_PX, rect.right - width),
    Math.max(WEATHER_POPOVER_MARGIN_PX, maxLeft),
  );
  return { top: rect.bottom + 8, left, width };
};

const WeatherLocationPopover = ({
  locationLabel,
  canRefresh,
  refreshing,
  onRefresh,
  onLocationChange,
  onClose,
  place,
}: {
  locationLabel: string | null;
  canRefresh: boolean;
  refreshing: boolean;
  onRefresh: () => void;
  onLocationChange: (location: WeatherLocation) => void;
  onClose: () => void;
  place: WeatherPopoverPlace | null;
}) => {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [geoError, setGeoError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const listboxId = useId();
  const optionIdPrefix = useId();
  const [activeOptionIndex, setActiveOptionIndex] = useState(-1);
  const listboxRef = useRef<HTMLDivElement>(null);
  const trimmed = query.trim();

  useEffect(() => {
    if (trimmed.length < 2) {
      setDebouncedQuery("");
      return;
    }

    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, CITY_SEARCH_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [trimmed]);

  const citySearch = useQuery({
    queryKey: queryKeys.cities(debouncedQuery),
    queryFn: () => searchWeatherCities(debouncedQuery),
    enabled: debouncedQuery.length >= 2,
    placeholderData: keepPreviousData,
  });

  const results = trimmed.length >= 2 && citySearch.data ? citySearch.data : EMPTY_CITY_RESULTS;
  const [indexedResults, setIndexedResults] = useState(results);
  if (indexedResults !== results) {
    setIndexedResults(results);
    setActiveOptionIndex(-1);
  }

  let searchError: string | null = null;
  if (
    trimmed.length >= 2 &&
    debouncedQuery === trimmed &&
    !citySearch.isFetching &&
    !citySearch.isPlaceholderData
  ) {
    if (citySearch.isError) {
      searchError = citySearch.error instanceof Error ? citySearch.error.message : "Search failed";
    } else if (citySearch.isSuccess && citySearch.data.length === 0) {
      searchError = "No matches";
    }
  }

  useEffect(() => {
    if (activeOptionIndex < 0 || !listboxRef.current) {
      return;
    }
    const option = listboxRef.current.querySelector<HTMLElement>(
      `#${CSS.escape(`${optionIdPrefix}-option-${activeOptionIndex}`)}`,
    );
    option?.scrollIntoView({ block: "nearest" });
  }, [activeOptionIndex, optionIdPrefix]);

  const handlePick = (result: GeocodeResult): void => {
    onLocationChange({ lat: result.lat, lon: result.lon, label: result.label, source: "search" });
    onClose();
  };

  const handleUseBrowserLocation = (): void => {
    setBusy(true);
    setGeoError(null);
    void readBrowserLocation()
      .then(({ lat, lon }) => reverseGeocodeCity(lat, lon))
      .then((result) => {
        onLocationChange({
          lat: result.lat,
          lon: result.lon,
          label: result.label,
          source: "browser",
        });
        onClose();
      })
      .catch((error: unknown) => {
        setGeoError(formatGeolocationError(error));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const usingCurrentLocation = busy;
  const locationButtonLabel = usingCurrentLocation ? "Using current location" : "Use my location";

  return (
    <div
      role="dialog"
      aria-label="Weather location"
      className={cn(
        "fixed z-20 overscroll-contain rounded-xl bg-background p-2.5 shadow-lg ring-1 ring-border/60",
        place ? null : "invisible",
      )}
      style={place ? { top: place.top, left: place.left, width: place.width } : undefined}
    >
      <div
        className={cn(
          "mb-2 flex items-center gap-2",
          locationLabel ? "justify-between" : "justify-end",
        )}
      >
        {locationLabel ? (
          <p className="min-w-0 flex-1 text-caption break-words text-muted-foreground">
            {locationLabel}
          </p>
        ) : null}
        <button
          type="button"
          disabled={!canRefresh}
          className={headerIconButtonSmClassName}
          aria-label="Refresh weather"
          title="Refresh weather"
          onClick={onRefresh}
        >
          <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} aria-hidden="true" />
        </button>
      </div>

      <button
        type="button"
        disabled={busy}
        className={cn(
          popoverRowClassName,
          "mb-3 disabled:opacity-50",
          usingCurrentLocation && "text-muted-foreground",
        )}
        onClick={handleUseBrowserLocation}
      >
        <LocateFixed className="size-3.5 shrink-0" aria-hidden="true" />
        {locationButtonLabel}
      </button>

      {geoError ? (
        <p className="mb-2 text-caption text-destructive" aria-live="polite">
          {geoError}
        </p>
      ) : null}

      <label htmlFor={inputId} className="mb-1 block text-caption text-muted-foreground">
        Search city
      </label>
      <input
        id={inputId}
        name="weather-location-search"
        type="search"
        value={query}
        placeholder="Kyiv, Berlin…"
        autoComplete="off"
        role="combobox"
        aria-controls={listboxId}
        aria-expanded={results.length > 0}
        className="mb-2 h-10 w-full rounded-lg bg-muted px-3 text-base text-foreground ring-1 ring-border/60 outline-none focus-visible:ring-2 focus-visible:ring-foreground/20"
        aria-activedescendant={
          activeOptionIndex >= 0 && results.length > 0
            ? `${optionIdPrefix}-option-${activeOptionIndex}`
            : undefined
        }
        onChange={(event) => {
          setQuery(event.target.value);
        }}
        onKeyDown={(event) => {
          if (results.length === 0) {
            return;
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveOptionIndex((index) => (index + 1) % results.length);
            return;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveOptionIndex((index) => (index <= 0 ? results.length - 1 : index - 1));
            return;
          }
          if (event.key === "Home") {
            event.preventDefault();
            setActiveOptionIndex(0);
            return;
          }
          if (event.key === "End") {
            event.preventDefault();
            setActiveOptionIndex(results.length - 1);
            return;
          }
          if (event.key === "Enter" && activeOptionIndex >= 0) {
            event.preventDefault();
            const picked = results[activeOptionIndex];
            if (picked) {
              handlePick(picked);
            }
          }
        }}
      />

      {searchError ? (
        <p className="mb-1 text-caption text-muted-foreground" aria-live="polite">
          {searchError}
        </p>
      ) : null}

      <div
        ref={listboxRef}
        id={listboxId}
        role="listbox"
        className="max-h-64 overflow-y-auto overscroll-contain"
      >
        {results.map((result, index) => (
          <button
            key={`${result.lat},${result.lon},${result.label}`}
            id={`${optionIdPrefix}-option-${index}`}
            type="button"
            role="option"
            aria-selected={index === activeOptionIndex}
            className={cn(
              popoverRowClassName,
              "whitespace-normal",
              index === activeOptionIndex &&
                "bg-accent text-accent-foreground ring-2 ring-ring ring-inset",
            )}
            onClick={() => {
              handlePick(result);
            }}
          >
            {result.label}
          </button>
        ))}
      </div>
    </div>
  );
};

export const WeatherHeader = () => {
  const {
    weather,
    weatherLocation,
    handleLocationChange,
    handleRefresh: refreshWeather,
  } = useWeather();
  const locationLabel = weatherLocation?.label ?? null;
  const [open, setOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const [place, setPlace] = useState<WeatherPopoverPlace | null>(null);
  const refreshGeneration = useRef(0);
  const refreshTimer = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      return;
    }

    const update = (): void => {
      const anchor = anchorRef.current;
      if (!anchor) {
        return;
      }
      setPlace(placeWeatherPopover(anchor));
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handlePointerDown = (event: MouseEvent): void => {
      const target = event.target;
      if (rootRef.current && target instanceof Node && !rootRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const dialog = rootRef.current?.querySelector<HTMLElement>('[role="dialog"]');
    const previouslyFocused = document.activeElement;
    const focusable = (): HTMLElement[] =>
      dialog
        ? [...dialog.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])")]
        : [];
    focusable()[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }
      if (event.key !== "Tab" || !dialog) {
        return;
      }
      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        return;
      }
      const active = document.activeElement;
      const outside = !(active instanceof Node) || !dialog.contains(active);
      if (event.shiftKey && (active === first || outside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || outside)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [open]);

  useEffect(
    () => () => {
      if (refreshTimer.current !== null) {
        window.clearTimeout(refreshTimer.current);
      }
    },
    [],
  );

  const canRefresh = weather.status !== "disabled";

  const handleRefresh = (): void => {
    if (!canRefresh) {
      return;
    }

    const generation = ++refreshGeneration.current;
    const startedAt = Date.now();
    setRefreshing(true);

    void refreshWeather().finally(() => {
      const elapsed = Date.now() - startedAt;
      const finish = (): void => {
        if (refreshGeneration.current === generation) {
          setRefreshing(false);
        }
      };

      if (elapsed < MIN_REFRESH_SPIN_MS) {
        if (refreshTimer.current !== null) {
          window.clearTimeout(refreshTimer.current);
        }
        refreshTimer.current = window.setTimeout(finish, MIN_REFRESH_SPIN_MS - elapsed);
        return;
      }

      finish();
    });
  };

  const weatherLoading = weather.status === "disabled" && weatherLocation !== null;
  const chipLabel = weatherChipLabel(weather, locationLabel);
  const Icon = weather.status === "ready" ? weatherCodeToIcon(weather.weatherCode) : MapPin;

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={anchorRef}
        type="button"
        className={cn(
          open ? headerChipOpenClassName : headerChipClassName,
          "min-w-32 text-caption",
        )}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-busy={weatherLoading}
        onClick={() => {
          setOpen((value) => !value);
        }}
      >
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="max-w-40 truncate whitespace-nowrap">{chipLabel}</span>
      </button>

      {open ? (
        <WeatherLocationPopover
          locationLabel={locationLabel}
          canRefresh={canRefresh}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          onLocationChange={handleLocationChange}
          onClose={() => {
            setOpen(false);
          }}
          place={place}
        />
      ) : null}
    </div>
  );
};
