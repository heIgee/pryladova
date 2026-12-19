import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import { BaseExceptionFilter, HttpAdapterHost } from "@nestjs/core";
import * as Sentry from "@sentry/node";
import { mapPostgresException } from "./http/postgres-exception.filter.js";

const shouldCapture = (exception: unknown): boolean => {
  if (!(exception instanceof HttpException)) {
    return true;
  }

  return exception.getStatus() >= HttpStatus.INTERNAL_SERVER_ERROR;
};

@Catch()
export class ApiSentryExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  constructor(protected override readonly httpAdapterHost: HttpAdapterHost) {
    super(httpAdapterHost.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const mapped = mapPostgresException(exception);
    if (shouldCapture(mapped)) {
      Sentry.captureException(exception);
    }

    super.catch(mapped, host);
  }
}
