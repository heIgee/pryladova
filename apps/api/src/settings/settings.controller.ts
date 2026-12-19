import { Controller, Get, Put } from "@nestjs/common";
import {
  parseSettings,
  parseSettingsPutResponse,
  SETTINGS_ROUTE,
  type Settings,
  type SettingsPutResponse,
  settingsSchema,
} from "@pryladova/shared";
import { ZodBody } from "../http/zod.decorators.js";
import { TelemetryService } from "../telemetry/telemetry.service.js";
import { SettingsService } from "./settings.service.js";

@Controller()
export class SettingsController {
  constructor(
    private readonly settingsService: SettingsService,
    private readonly telemetryService: TelemetryService,
  ) {}

  @Get(SETTINGS_ROUTE)
  getSettings(): Settings {
    return parseSettings(this.settingsService.getSettings());
  }

  @Put(SETTINGS_ROUTE)
  async setSettings(@ZodBody(settingsSchema) body: unknown): Promise<SettingsPutResponse> {
    const parsed = settingsSchema.parse(body);
    const previous = this.settingsService.getSettings();
    const next = await this.settingsService.saveSettings(parsed);

    if (!previous.classificationEnabled && next.classificationEnabled) {
      this.telemetryService.reclassifyCurrentWindow();
    }

    return parseSettingsPutResponse(next);
  }
}
