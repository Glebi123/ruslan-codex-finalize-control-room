import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AuditService } from "../../audit/audit.service";
import { DatabaseService } from "../../database/database.service";
import { WhatsappService } from "./whatsapp.service";

@Injectable()
export class MessageProxyService {
  constructor(
    private readonly auditService: AuditService,
    private readonly databaseService: DatabaseService,
    private readonly whatsappService: WhatsappService,
  ) {}

  // ТЗ раздел 2.1.4: сообщения клиента из WhatsApp -> чат заявки
  async proxyInboundWhatsappMessage(phone: string, text: string) {
    const order = await this.findBridgeOrderByPhone(phone);
    if (!order) {
      return {
        proxied: false,
        orderId: null,
      };
    }

    const messageId = randomUUID();
    await this.databaseService.query(
      `
        INSERT INTO order_messages (
          id,
          order_id,
          author_user_id,
          author_role,
          message_type,
          body
        ) VALUES ($1, $2, $3, 'client'::author_role, 'text'::message_type, $4)
      `,
      [messageId, order.order_id, order.client_id, text],
    );

    await this.auditService.createLog({
      actorUserId: order.client_id,
      actorRole: "client",
      action: "whatsapp.bridge.inbound",
      entityType: "order_message",
      entityId: messageId,
      metadata: {
        orderId: order.order_id,
        phone,
      },
    });

    return {
      proxied: true,
      orderId: order.order_id,
      messageId,
    };
  }

  // ТЗ раздел 2.1.4: сообщения арендатора из приложения -> WhatsApp клиента
  async proxyOutboundOrderMessage(
    orderId: string,
    authorRole:
      | "specialist"
      | "sales_manager"
      | "admin"
      | "quality_control",
    body: string,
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
