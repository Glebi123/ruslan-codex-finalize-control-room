import { Injectable } from "@nestjs/common";

import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { WhatsappService } from "./whatsapp.service";
import { WhatsappHistoryService } from "./whatsapp-history.service";

@Injectable()
export class MessageProxyService {
  constructor(
    private readonly auditService: AuditService,
    private readonly databaseService: DatabaseService,
    private readonly whatsappService: WhatsappService,
    private readonly whatsappHistoryService: WhatsappHistoryService,
  ) {}

  async proxyInboundWhatsappMessage(
    phone: string,
    text: string,
    options?: {
      historyMessageId?: string;
    },
  ) {
    const order = await this.findBridgeOrderByPhone(phone);
    if (!order) {
      return {
        proxied: false,
        orderId: null,
      };
    }

    let historyMessageId = options?.historyMessageId ?? null;
    if (!historyMessageId) {
      const historyRow = await this.whatsappHistoryService.recordInboundMessage({
        phone,
        body: text,
        orderId: order.order_id,
        source: "bridge_inbound",
      });
      historyMessageId = historyRow.id;
    }

    const syncResult = await this.whatsappHistoryService.syncConversationToOrder({
      orderId: order.order_id,
      messageIds: historyMessageId ? [historyMessageId] : [],
    });

    await this.auditService.createLog({
      actorUserId: order.client_id,
      actorRole: "client",
      action: "whatsapp.bridge.inbound",
      entityType: "order",
      entityId: order.order_id,
      metadata: {
        orderId: order.order_id,
        phone,
        historyMessageId,
        syncedCount: syncResult.syncedCount,
      },
    });

    return {
      proxied: true,
      orderId: order.order_id,
      messageId: historyMessageId,
    };
  }

  async proxyOutboundOrderMessage(
    orderId: string,
    authorRole:
      | "specialist"
      | "sales_manager"
      | "admin"
      | "quality_control",
    body: string,
    options?: {
      audioBuffer?: Buffer;
      audioMimeType?: string;
    },
  ) {
    const order = await this.databaseService.query<{
      order_id: string;
      client_id: string;
      phone: string;
      source_channel: "site_whatsapp" | "repeat_whatsapp" | "direct_call" | "mobile_app";
    }>(
      `
        SELECT
          orders.id AS order_id,
          orders.client_id,
          users.phone,
          orders.source_channel
        FROM orders
        INNER JOIN users ON users.id = orders.client_id
        WHERE orders.id = $1
        LIMIT 1
      `,
      [orderId],
    );

    const row = order.rows[0];
    if (
      !row ||
      (row.source_channel !== "site_whatsapp" &&
        row.source_channel !== "repeat_whatsapp")
    ) {
      return {
        proxied: false,
      };
    }

    // Send voice message if audio buffer provided
    if (options?.audioBuffer && options?.audioMimeType) {
      await this.whatsappService.sendVoiceMessage({
        phone: row.phone,
        audioBuffer: options.audioBuffer,
        mimeType: options.audioMimeType,
      });

      await this.auditService.createLog({
        actorRole: authorRole,
        action: "whatsapp.bridge.outbound.voice",
        entityType: "order",
        entityId: orderId,
        metadata: {
          orderId,
          deliveryChannel: "whatsapp",
          messageType: "voice",
        },
      });
    } else {
      // Send text message
      await this.whatsappService.sendTextMessage({
        phone: row.phone,
        text: body,
      });

      await this.auditService.createLog({
        actorRole: authorRole,
        action: "whatsapp.bridge.outbound",
        entityType: "order",
        entityId: orderId,
        metadata: {
          orderId,
          deliveryChannel: "whatsapp",
        },
      });
    }

    return {
      proxied: true,
      orderId,
    };
  }

  private async findBridgeOrderByPhone(phone: string) {
    const result = await this.databaseService.query<{
      order_id: string;
      client_id: string;
    }>(
      `
        SELECT
          orders.id AS order_id,
          orders.client_id
        FROM orders
        INNER JOIN users ON users.id = orders.client_id
        WHERE users.phone = $1
          AND orders.source_channel IN (
            'site_whatsapp'::source_channel,
            'repeat_whatsapp'::source_channel
          )
          AND orders.status IN (
            'awaiting_confirmation'::order_status,
            'in_progress'::order_status
          )
        ORDER BY orders.created_at DESC
        LIMIT 1
      `,
      [phone],
    );

    return result.rows[0] ?? null;
  }
}
