import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { ScheduleModule } from "@nestjs/schedule";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { AuthModule } from "./auth/auth.module.js";
import { loadConfig } from "./config.js";
import { ConfigModule } from "./config.module.js";
import { HealthModule } from "./health/health.module.js";
import { CorrelationInterceptor } from "./http/correlation.interceptor.js";
import { CORRELATION_HEADER, resolveCorrelationId } from "./http/correlation.js";
import { PostgresExceptionFilter } from "./http/postgres-exception.filter.js";
import { IntegrationsModule } from "./integrations/integrations.module.js";
import { OpenApiModule } from "./openapi/openapi.module.js";
import { PersistenceModule } from "./persistence/persistence.module.js";
import { RealtimeModule } from "./realtime/realtime.module.js";
import { ApiSentryExceptionFilter } from "./sentry-exception.filter.js";
import { SettingsHttpModule } from "./settings/settings-http.module.js";
import { TelemetryModule } from "./telemetry/telemetry.module.js";
import { E2eModule } from "./test/e2e.module.js";

const config = loadConfig();
const testModules = config.runtime.isTest ? [E2eModule] : [];

const sentryEnabled = !config.runtime.isTest && Boolean(config.sentryDsn);
const throttlingEnabled = !config.runtime.isTest;

const exceptionFilterProviders = sentryEnabled
  ? [{ provide: APP_FILTER, useClass: ApiSentryExceptionFilter }]
  : [{ provide: APP_FILTER, useClass: PostgresExceptionFilter }];

const throttlerProviders = throttlingEnabled
  ? [{ provide: APP_GUARD, useClass: ThrottlerGuard }]
  : [];

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: config.runtime.isTest ? "silent" : "info",
        autoLogging: false,
        quietReqLogger: true,
        genReqId: (request) => resolveCorrelationId(request.headers[CORRELATION_HEADER]),
        redact: {
          paths: ["req.headers.cookie", "req.headers.authorization"],
          remove: true,
        },
        serializers: {
          req: (request: { method?: string; url?: string }) => ({
            method: request.method,
            url: request.url,
          }),
          res: (response: { statusCode?: number }) => ({
            statusCode: response.statusCode,
          }),
        },
      },
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 300,
      },
    ]),
    ConfigModule,
    AuthModule,
    HealthModule,
    PersistenceModule,
    TelemetryModule,
    RealtimeModule,
    SettingsHttpModule,
    IntegrationsModule,
    OpenApiModule,
    ...testModules,
  ],
  providers: [
    ...exceptionFilterProviders,
    ...throttlerProviders,
    { provide: APP_INTERCEPTOR, useClass: CorrelationInterceptor },
  ],
})
export class AppModule {}
