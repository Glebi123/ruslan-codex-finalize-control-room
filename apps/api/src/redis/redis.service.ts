import { Inject, Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { createClient, type RedisClientType } from "redis";

import { AppConfigService } from "../config/app-config.service";

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: RedisClientType;
  private connectPromise: Promise<void> | null = null;

  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
  ) {
    this.client = createClient({
      socket: {
        host: this.appConfigService.redisHost,
        port: this.appConfigService.redisPort,
      },
      password: this.appConfigService.redisPassword || undefined,
    });

    this.client.on("error", (error: Error) => {
      this.logger.warn(`Redis error: ${error.message}`);
    });
  }

  async getClient() {
    if (!this.client.isOpen) {
      this.connectPromise ??= this.client.connect().then(() => undefined);
      await this.connectPromise;
    }

    return this.client;
  }

  async ping() {
    const client = await this.getClient();
    return client.ping();
  }

  async onModuleDestroy() {
    if (this.client.isOpen) {
      await this.client.quit();
    }
  }
}
