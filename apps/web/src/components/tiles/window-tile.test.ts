import type { TelemetryState } from "@pryladova/shared";
import { describe, expect, it } from "vitest";
import { resolveWindowSubtitle, stripTrailingAppName } from "./window-tile.js";

const telemetry = (overrides: Partial<TelemetryState> = {}): TelemetryState => ({
  appName: "Grok Build",
  windowTitle: "Pryladova - pryladova - Grok Build",
  capturedAt: "2026-01-01T12:00:00.000Z",
  receivedAt: "2026-01-01T12:00:01.000Z",
  classification: null,
  classificationStatus: "disabled",
  host: null,
  ...overrides,
});

describe("stripTrailingAppName", () => {
  it("strips a hyphen suffix that matches the app name", () => {
    expect(stripTrailingAppName("Inbox - Microsoft Edge", "Microsoft Edge")).toBe("Inbox");
  });

  it("strips a pipe suffix that matches the app name", () => {
    expect(stripTrailingAppName("SPIT IN MY FACE! | YouTube Music", "YouTube Music")).toBe(
      "SPIT IN MY FACE!",
    );
  });

  it("strips an em-dash suffix case-insensitively", () => {
    expect(stripTrailingAppName("Settings — grok build", "Grok Build")).toBe("Settings");
  });

  it("does not strip a partial app name match", () => {
    expect(stripTrailingAppName("Notes - Grok", "Grok Build")).toBe("Notes - Grok");
  });

  it("does not strip when the app name is not a trailing suffix", () => {
    expect(stripTrailingAppName("Grok Build Settings", "Grok Build")).toBe("Grok Build Settings");
  });
});

describe("resolveWindowSubtitle", () => {
  it("returns the title without a trailing app name", () => {
    expect(resolveWindowSubtitle(telemetry(), "Grok Build")).toBe("Pryladova - pryladova");
  });

  it("returns null when the title is only the app name", () => {
    expect(
      resolveWindowSubtitle(telemetry({ windowTitle: "Grok Build" }), "Grok Build"),
    ).toBeNull();
  });

  it("returns null when stripping the suffix leaves the app name", () => {
    expect(
      resolveWindowSubtitle(telemetry({ windowTitle: "Grok Build - Grok Build" }), "Grok Build"),
    ).toBeNull();
  });

  it("strips a classified display name suffix as well", () => {
    expect(
      resolveWindowSubtitle(
        telemetry({
          appName: "Code.exe",
          windowTitle: "app.tsx - Visual Studio Code",
        }),
        "Visual Studio Code",
      ),
    ).toBe("app.tsx");
  });
});
