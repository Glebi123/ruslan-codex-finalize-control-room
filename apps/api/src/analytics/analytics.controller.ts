import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { analyticsRangeQuerySchema } from "./analytics.schemas";
import { AnalyticsService } from "./analytics.service";

@Controller("analytics")
@UseGuards(JwtAuthGuard, RolesGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Roles("admin", "sales_manager")
  @Get("overview")
  async getOverview(@Query() query: Record<string, unknown>) {
    const parsed = analyticsRangeQuerySchema.safeParse(query);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "ANALYTICS_RANGE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.analyticsService.getOverview(parsed.data);
  }
}
