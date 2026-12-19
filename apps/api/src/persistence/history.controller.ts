import { BadRequestException, Controller, Get } from "@nestjs/common";
import { HISTORY_ROUTE, type HistoryResponse, historyQuerySchema } from "@pryladova/shared";
import { z } from "zod";
import { ZodQuery } from "../http/zod.decorators.js";
import { HistoryService } from "./history.service.js";

@Controller()
export class HistoryController {
  constructor(private readonly historyService: HistoryService) {}

  @Get(HISTORY_ROUTE)
  async getHistory(@ZodQuery(historyQuerySchema) query: unknown): Promise<HistoryResponse> {
    const parsed = historyQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException(z.formatError(parsed.error));
    }

    return this.historyService.getHistory(parsed.data);
  }
}
