import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AuditService } from "../audit/audit.service";
import { DatabaseService } from "../database/database.service";
import { WhatsappService } from "../integrations/whatsapp/whatsapp.service";
import { PushService } from "./push.service";
import type {
  BroadcastNotificationRequest,
  CreateNotificationRequest,
  DeviceTokenSummary,
  NotificationSummary,
} from "./notifications.types";

@Injectable()
export class NotificationsService {
  constructor(
    private readonly auditService: AuditService,
    private readonly databaseService: DatabaseService,
    private readonly whatsappService: WhatsappService,
    private readonly pushService: PushService,
  ) {}

  async listNotifications(userId?: string): Promise<NotificationSummary[]> {
    const params: unknown[] = [];
    const whereClause = userId
      ? (params.push(userId), `WHERE user_id = $${params.length}`)
      : "";
    const result = await this.databaseService.query<NotificationRow>(
      `
        SELECT
          id,
          user_id,
          notification_type,
          title,
          body,
          delivery_channel,
          status,
          sent_at,
          created_at
        FROM notifications
        ${whereClause}
        ORDER BY created_at DESC
      `,
      params,
    );

    return result.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      notificationType: row.notification_type,
      title: row.title,
      body: row.body,
      deliveryChannel: row.delivery_channel,
      status: row.status,
      sentAt: row.sent_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async createNotification(input: CreateNotificationRequest): Promise<NotificationSummary> {
    const notificationId = randomUUID();
    await this.databaseService.query(
      `
        INSERT INTO notifications (
          id,
          user_id,
          notification_type,
          title,
          body,
          delivery_channel,
          status
        ) VALUES ($1, $2, $3, $4, $5, $6::delivery_channel, 'pending'::notification_status)
      `,
      [
        notificationId,
        input.userId,
        input.notificationType,
        input.title,
        input.body,
        input.deliveryChannel,
      ],
    );

    const notification = await this.getNotification(notificationId);
    await this.auditService.createLog({
      action: "notification.created",
      entityType: "notification",
      entityId: notificationId,
      metadata: {
        userId: input.userId,
        notificationType: input.notificationType,
        deliveryChannel: input.deliveryChannel,
      },
    });

    return notification;
  }

  async sendNotification(notificationId: string) {
    const notification = await this.getNotification(notificationId);

    try {
      switch (notification.deliveryChannel) {
        case "whatsapp": {
          const phone = await this.resolveUserPhone(notification.userId);
          await this.whatsappService.sendTextMessage({
            phone,
            text: notification.body,
          });
          break;
        }
        case "in_app":
          break;
        case "push": {
          const deviceTokens = await this.listUserDeviceTokens(notification.userId);
          for (const token of deviceTokens) {
            await this.pushService.sendPushMessage({
              deviceToken: token.deviceToken,
              devicePlatform: token.devicePlatform,
              title: notification.title,
              body: notification.body,
            });
          }
          if (deviceTokens.length === 0) {
            throw new NotFoundException({
              code: "NOTIFICATION_PROVIDER_NOT_CONFIGURED",
              deliveryChannel: notification.deliveryChannel,
            });
          }
          break;
        }
        case "sms":
          throw new NotFoundException({
            code: "NOTIFICATION_PROVIDER_NOT_CONFIGURED",
            deliveryChannel: notification.deliveryChannel,
          });
      }

      await this.databaseService.query(
        `
          UPDATE notifications
          SET
            status = 'sent'::notification_status,
            sent_at = NOW()
          WHERE id = $1
        `,
        [notificationId],
      );
    } catch {
      await this.databaseService.query(
        `
          UPDATE notifications
          SET status = 'failed'::notification_status
          WHERE id = $1
        `,
        [notificationId],
      );
    }

    const updated = await this.getNotification(notificationId);
    await this.auditService.createLog({
      actorRole: "system",
      action: `notification.${updated.status}`,
      entityType: "notification",
      entityId: notificationId,
      metadata: {
        userId: updated.userId,
        deliveryChannel: updated.deliveryChannel,
        notificationType: updated.notificationType,
      },
    });

    return updated;
  }

  async getNotification(notificationId: string): Promise<NotificationSummary> {
    const result = await this.databaseService.query<NotificationRow>(
      `
        SELECT
          id,
          user_id,
          notification_type,
          title,
          body,
          delivery_channel,
          status,
          sent_at,
          created_at
        FROM notifications
        WHERE id = $1
        LIMIT 1
      `,
      [notificationId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "NOTIFICATION_NOT_FOUND",
        notificationId,
      });
    }

    return {
      id: row.id,
      userId: row.user_id,
      notificationType: row.notification_type,
      title: row.title,
      body: row.body,
      deliveryChannel: row.delivery_channel,
      status: row.status,
      sentAt: row.sent_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    };
  }

  private async resolveUserPhone(userId: string) {
    const result = await this.databaseService.query<{ phone: string }>(
      `SELECT phone FROM users WHERE id = $1 LIMIT 1`,
      [userId],
    );
    return result.rows[0]?.phone ?? "";
  }

  async registerDeviceToken(
    input: { userId: string; devicePlatform: "ios" | "android" | "web"; deviceToken: string },
  ): Promise<DeviceTokenSummary> {
    // ТЗ раздел 7.2: хранение device tokens для push-уведомлений
    const existing = await this.databaseService.query<DeviceTokenRow>(
      `
        SELECT
          id,
          user_id,
          device_platform,
          device_token,
          is_active,
          last_seen_at,
          created_at,
          updated_at
        FROM device_tokens
        WHERE device_token = $1
        LIMIT 1
      `,
      [input.deviceToken],
    );

    const row = existing.rows[0];
    if (row) {
      await this.databaseService.query(
        `
          UPDATE device_tokens
          SET
            user_id = $2,
            device_platform = $3,
            is_active = TRUE,
            last_seen_at = NOW(),
            updated_at = NOW()
          WHERE id = $1
        `,
        [row.id, input.userId, input.devicePlatform],
      );
      return (await this.listUserDeviceTokens(input.userId)).find(
        (item) => item.id === row.id,
      ) as DeviceTokenSummary;
    }

    const id = randomUUID();
    await this.databaseService.query(
      `
        INSERT INTO device_tokens (
          id,
          user_id,
          device_platform,
          device_token,
          last_seen_at
        ) VALUES ($1, $2, $3, $4, NOW())
      `,
      [id, input.userId, input.devicePlatform, input.deviceToken],
    );

    await this.auditService.createLog({
      actorUserId: input.userId,
      action: "device_token.registered",
      entityType: "device_token",
      entityId: id,
      metadata: {
        devicePlatform: input.devicePlatform,
      },
    });

    return (await this.listUserDeviceTokens(input.userId)).find(
      (item) => item.id === id,
    ) as DeviceTokenSummary;
  }

  async listUserDeviceTokens(userId: string): Promise<DeviceTokenSummary[]> {
    const result = await this.databaseService.query<DeviceTokenRow>(
      `
        SELECT
          id,
          user_id,
          device_platform,
          device_token,
          is_active,
          last_seen_at,
          created_at,
          updated_at
        FROM device_tokens
        WHERE user_id = $1
          AND is_active = TRUE
        ORDER BY created_at DESC
      `,
      [userId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      devicePlatform: row.device_platform,
      deviceToken: row.device_token,
      isActive: row.is_active,
      lastSeenAt: row.last_seen_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    }));
  }

  async broadcastNotification(
    input: BroadcastNotificationRequest,
  ): Promise<{ targetUserIds: string[]; notifications: NotificationSummary[] }> {
    // ТЗ раздел 6 пункт 6 и раздел 7.2: массовая рассылка по выборкам
    const params: unknown[] = [];
    const where: string[] = [];

    if (input.role) {
      params.push(input.role);
      where.push(`users.role = $${params.length}::user_role`);
    }

    if (input.isActive !== undefined) {
      params.push(input.isActive);
      where.push(`users.is_active = $${params.length}`);
    }

    if (input.categoryId) {
      params.push(input.categoryId);
      where.push(
        `(EXISTS (
          SELECT 1
          FROM specialists
          INNER JOIN specialist_categories
            ON specialist_categories.specialist_id = specialists.id
          WHERE specialists.user_id = users.id
            AND specialist_categories.category_id = $${params.length}
        ))`,
      );
    }

    const result = await this.databaseService.query<{ id: string }>(
      `
        SELECT users.id
        FROM users
        ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY users.created_at DESC
      `,
      params,
    );

    const notifications: NotificationSummary[] = [];
    for (const row of result.rows) {
      notifications.push(
        await this.createNotification({
          userId: row.id,
          notificationType: input.notificationType,
          title: input.title,
          body: input.body,
          deliveryChannel: input.deliveryChannel,
        }),
      );
    }

    return {
      targetUserIds: result.rows.map((row) => row.id),
      notifications,
    };
  }
}

type NotificationRow = {
  id: string;
  user_id: string;
  notification_type: string;
  title: string;
  body: string;
  delivery_channel: "push" | "sms" | "whatsapp" | "in_app";
  status: "pending" | "sent" | "failed";
  sent_at: Date | null;
  created_at: Date;
};

type DeviceTokenRow = {
  id: string;
  user_id: string;
  device_platform: "ios" | "android" | "web";
  device_token: string;
  is_active: boolean;
  last_seen_at: Date | null;
  created_at: Date;
  updated_at: Date;
};
