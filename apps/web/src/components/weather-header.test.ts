import { afterEach, describe, expect, it } from "vitest";
import {
  placeWeatherPopover,
  shortWeatherLocationLabel,
  weatherChipLabel,
} from "./weather-header.js";

const anchorAt = (right: number, bottom = 72): HTMLElement =>
  ({
    getBoundingClientRect: () => new DOMRect(right - 100, bottom - 36, 100, 36),
  }) as HTMLElement;

describe("placeWeatherPopover", () => {
  const originalWidth = window.innerWidth;

  afterEach(() => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: originalWidth });
  });

  it("keeps the dialog inside a phone viewport when the chip sits right of center", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });

    const place = placeWeatherPopover(anchorAt(282));

    expect(place.left).toBeGreaterThanOrEqual(16);
    expect(place.left + place.width).toBeLessThanOrEqual(390 - 16);
    expect(place.top).toBe(80);
    expect(place.width).toBe(358);
  });

  it("shrinks to the viewport when the screen is narrower than the preferred width", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 280 });

    const place = placeWeatherPopover(anchorAt(240));

    expect(place.width).toBe(248);
    expect(place.left).toBe(16);
    expect(place.left + place.width).toBe(280 - 16);
  });
});

describe("weatherChipLabel", () => {
  it("uses the short location label while weather is loading", () => {
    expect(weatherChipLabel({ status: "disabled" }, "Lviv, Lviv Oblast, Ukraine")).toBe("Lviv");
  });

  it("asks to set a location when none is saved", () => {
    expect(weatherChipLabel({ status: "disabled" }, null)).toBe("Set location");
  });

  it("shows the ready temperature and condition", () => {
    expect(
      weatherChipLabel(
        {
          status: "ready",
          temperatureC: 6.4,
          weatherCode: 3,
          condition: "Overcast",
          fetchedAt: "2026-01-01T12:00:00.000Z",
        },
        "Lviv, Lviv Oblast, Ukraine",
      ),
    ).toBe("6° · Overcast");
  });
});

describe("shortWeatherLocationLabel", () => {
  it("returns the city segment", () => {
    expect(shortWeatherLocationLabel("Berlin, State of Berlin, Germany")).toBe("Berlin");
  });
});
