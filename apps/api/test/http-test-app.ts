import { type INestApplication, Module } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { Test, type TestingModule } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import { Logger as PinoLogger } from "nestjs-pino";
import { AppModule } from "../src/app.module.js";
import type { ApiConfig } from "../src/config.js";
import { ConfigService } from "../src/config.service.js";
import { SupabaseService } from "../src/persistence/supabase.service.js";
import { RealtimeModule } from "../src/realtime/realtime.module.js";

/** Gateways off. RealtimeService still comes from RealtimeCoreModule via TelemetryModule. */
@Module({})
class RealtimeHttpTestModule {}

export type HttpTestAppOptions = {
  supabaseService?: {
    isConfigured: () => boolean;
    pingHubSettings: () => Promise<boolean>;
    getClient: () => never;
  };
};

export const createHttpTestApp = async (
  config: ApiConfig,
  options: HttpTestAppOptions = {},
): Promise<INestApplication> => {
  const moduleBuilder = Test.createTestingModule({
    imports: [AppModule],
  })
    .overrideProvider(ConfigService)
    .useValue({ config })
    .overrideModule(RealtimeModule)
    .useModule(RealtimeHttpTestModule);

  if (options.supabaseService) {
    moduleBuilder.overrideProvider(SupabaseService).useValue(options.supabaseService);
  }

  const moduleRef: TestingModule = await moduleBuilder.compile();

  const app = moduleRef.createNestApplication<NestExpressApplication>();
  app.useLogger(app.get(PinoLogger));
  app.set("trust proxy", 1);
  app.use(cookieParser());
  await app.init();
  return app;
};
