import { BadRequestException, Body, Controller, Param, Post, UseGuards } from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import {
  schedulePaymentReminderSchema,
  scheduleTestPeriodReminderSchema,
} from "./jobs.schemas";
import { JobsService } from "./jobs.service";

@Controller("jobs")
@UseGuards(JwtAuthGuard, RolesGuard)
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Roles("admin", "sales_manager", "quality_control")
  @Post("process-due")
  processDue() {
    return this.jobsService.processDueJobs();
  }

  @Roles("admin", "quality_control")
  @Post("check-unfulfilled")
  checkUnfulfilled() {
    return this.jobsService.checkUnfulfilledOrders();
  }

  @Roles("admin", "sales_manager")
  @Post("specialists/:specialistId/payment-reminder")
  async schedulePaymentReminder(
    @Param("specialistId") specialistId: string,
    @Body() body: unknown,
  ) {
    const parsed = schedulePaymentReminderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "PAYMENT_REMINDER_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.jobsService.schedulePaymentReminder(
      specialistId,
      parsed.data.userId,
      parsed.data.amount,
      parsed.data.categoryLabel,
      new Date(parsed.data.runAt),
    );
  }

  @Roles("admin", "sales_manager")
  @Post("specialists/:specialistId/test-period-reminder")
  async scheduleTestPeriodReminder(
    @Param("specialistId") specialistId: string,
    @Body() body: unknown,
  ) {
    const parsed = scheduleTestPeriodReminderSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "TEST_PERIOD_REMINDER_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.jobsService.scheduleTestPeriodReminder(
      specialistId,
      parsed.data.userId,
      parsed.data.endsAt,
      new Date(parsed.data.runAt),
    );
  }
}
