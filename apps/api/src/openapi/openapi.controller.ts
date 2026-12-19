import { Controller, Get } from "@nestjs/common";
import { OPENAPI_ROUTE } from "@pryladova/shared";
import { Public } from "../auth/public.decorator.js";
import { OpenApiService } from "./openapi.service.js";

@Controller()
export class OpenApiController {
  constructor(private readonly openApiService: OpenApiService) {}

  @Public()
  @Get(OPENAPI_ROUTE)
  getOpenApi(): Record<string, unknown> {
    return this.openApiService.getDocument();
  }
}
