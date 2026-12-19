import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import {
  HEALTH_LIVE_ROUTE,
  HEALTH_READY_ROUTE,
  HEALTH_ROUTE,
  type HealthResponse,
  parseHealthResponse,
} from "@pryladova/shared";
import { Public } from "../auth/public.decorator.js";
import { resolveRelease } from "../release.js";
import { HealthService } from "./health.service.js";

@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Public()
  @Get(HEALTH_ROUTE)
  getHealth(): HealthResponse {
    return this.livenessBody();
  }

  @Public()
  @Get(HEALTH_LIVE_ROUTE)
  getLive(): HealthResponse {
    return this.livenessBody();
  }

  @Public()
  @Get(HEALTH_READY_ROUTE)
  async getReady(): Promise<HealthResponse> {
    if (!(await this.healthService.isReady())) {
      throw new ServiceUnavailableException("Supabase is not ready");
    }
    return this.livenessBody();
  }

  private livenessBody(): HealthResponse {
    const release = resolveRelease();
    return parseHealthResponse(release ? { ok: true, release } : { ok: true });
  }
}
