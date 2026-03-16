import { Controller, Get, Inject } from "@nestjs/common";

import { AppConfigService } from "../config/app-config.service";

@Controller()
export class HealthController {
  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
  ) {}

  @Get("health")
  getHealth() {
    return {
      status: "ok",
      service: "eco-service-api",
      env: this.appConfigService.envName,
    };
  }

  @Get("config/integrations")
  getIntegrationSummary() {
    return this.appConfigService.publicIntegrationSummary;
  }
}
