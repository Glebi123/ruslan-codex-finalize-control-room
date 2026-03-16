import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";

import { JwtAuthGuard } from "../auth/jwt-auth.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import {
  broadcastNotificationSchema,
  createNotificationSchema,
  registerDeviceTokenSchema,
} from "./notifications.schemas";
import { NotificationsService } from "./notifications.service";

@Controller("notifications")
@UseGuards(JwtAuthGuard, RolesGuard)
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Roles("admin", "sales_manager", "quality_control")
  @Get()
  list(@Query("userId") userId?: string) {
    return this.notificationsService.listNotifications(userId);
  }

  @Roles("admin", "sales_manager", "quality_control")
  @Post()
  async create(@Body() body: unknown) {
    const parsed = createNotificationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "NOTIFICATION_CREATE_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.notificationsService.createNotification(parsed.data);
  }

  @Roles("client", "specialist", "sales_manager", "admin", "quality_control")
  @Post("device-tokens")
  async registerDeviceToken(@Body() body: unknown) {
    const parsed = registerDeviceTokenSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "NOTIFICATION_DEVICE_TOKEN_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.notificationsService.registerDeviceToken(parsed.data);
  }

  @Roles("admin", "sales_manager")
  @Post("broadcast")
  async broadcast(@Body() body: unknown) {
    const parsed = broadcastNotificationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "NOTIFICATION_BROADCAST_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.notificationsService.broadcastNotification(parsed.data);
  }

  @Roles("admin", "sales_manager", "quality_control")
  @Post(":notificationId/send")
  send(@Param("notificationId") notificationId: string) {
    return this.notificationsService.sendNotification(notificationId);
  }
}
