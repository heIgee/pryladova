import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { type Observable, tap } from "rxjs";
import { CORRELATION_HEADER, resolveCorrelationId } from "./correlation.js";

const readRequestId = (request: Request): string | undefined => {
  if ("id" in request && typeof request.id === "string" && request.id.length > 0) {
    return request.id;
  }
  return undefined;
};

@Injectable()
export class CorrelationInterceptor implements NestInterceptor {
  private readonly logger = new Logger(CorrelationInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<Request>();
    const response = context.switchToHttp().getResponse<Response>();
    const correlationId =
      readRequestId(request) ?? resolveCorrelationId(request.headers[CORRELATION_HEADER]);
    response.setHeader(CORRELATION_HEADER, correlationId);

    const startedAt = Date.now();
    const logCompletion = (): void => {
      this.logger.log({
        correlationId,
        method: request.method,
        path: request.path,
        status: response.statusCode,
        durationMs: Date.now() - startedAt,
      });
    };

    return next.handle().pipe(
      tap({
        next: logCompletion,
        error: logCompletion,
      }),
    );
  }
}
