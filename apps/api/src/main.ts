import "reflect-metadata";

import { Logger } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NextFunction, Request, Response } from "express";

import { AppModule } from "./app.module";
import { RealtimeLogger } from "./common/realtime-logger";
import { AppConfigService } from "./config/app-config.service";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
  });
  const config = app.get(AppConfigService);
  const logger = new Logger("Bootstrap");
  const corsOriginSet = new Set(config.corsOrigins);
  const localhostOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;

  app.setGlobalPrefix(config.apiPrefix);
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (error: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin) {
        callback(null, true);
        return;
      }

      if (
        corsOriginSet.has(origin) ||
        (config.envName === "development" && localhostOriginPattern.test(origin))
      ) {
        callback(null, true);
        return;
      }

      callback(new Error(`CORS blocked origin: ${origin}`), false);
    },
    credentials: true,
  });

  app.use((request: Request, response: Response, next: NextFunction) => {
    const startAt = Date.now();
    const requestMeta = {
      method: request.method,
      path: request.originalUrl ?? request.url,
      ip: request.ip,
    };
    RealtimeLogger.requestStart(requestMeta);

    response.on("finish", () => {
      const statusCode = response.statusCode;
      const elapsedMs = Date.now() - startAt;
      RealtimeLogger.requestEnd(
        {
          ...requestMeta,
          statusCode,
          elapsedMs,
        },
        statusCode >= 500,
      );
    });

    next();
  });

  await app.listen(config.port);
  logger.log(`ECO-SERVICE API started on http://localhost:${config.port}/${config.apiPrefix}`);
  RealtimeLogger.startup({
    port: config.port,
    apiPrefix: config.apiPrefix,
    corsOrigins: config.corsOrigins.length,
    loggerEnabled: RealtimeLogger.isEnabled(),
    fileLogging: Boolean(process.env.REALTIME_LOG_FILE?.trim()),
  });
}

void bootstrap();
