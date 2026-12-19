import {
  type ArgumentsHost,
  Catch,
  ConflictException,
  type ExceptionFilter,
  ServiceUnavailableException,
} from "@nestjs/common";
import { BaseExceptionFilter, HttpAdapterHost } from "@nestjs/core";
import { readPostgresErrorCode } from "./postgres-error.js";

export const mapPostgresException = (exception: unknown): unknown => {
  const code = readPostgresErrorCode(exception);
  if (code === "23505" || code === "23503") {
    return new ConflictException("Database conflict");
  }
  if (code === "40P01") {
    return new ServiceUnavailableException("Database deadlock");
  }
  return exception;
};

@Catch()
export class PostgresExceptionFilter extends BaseExceptionFilter implements ExceptionFilter {
  constructor(protected override readonly httpAdapterHost: HttpAdapterHost) {
    super(httpAdapterHost.httpAdapter);
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    super.catch(mapPostgresException(exception), host);
  }
}
