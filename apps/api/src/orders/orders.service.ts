import {
  BadRequestException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";

import { AuditService } from "../audit/audit.service";
import { AppConfigService } from "../config/app-config.service";
import { DatabaseService } from "../database/database.service";
import { DocumentsService } from "../documents/documents.service";
import { MessageProxyService } from "../integrations/whatsapp/message-proxy.service";
import { WhatsappService } from "../integrations/whatsapp/whatsapp.service";
import { JobsService } from "../jobs/jobs.service";
import { NotificationsService } from "../notifications/notifications.service";
import { RoutingService } from "../routing/routing.service";
import { MinioService } from "../storage/minio.service";
import { ChatSocketService } from "./chat-socket.service";
import type {
  CancelOrderRequest,
  CompleteAssignmentRequest,
  CompleteAssignmentResult,
  CreateOrderAttachmentRequest,
  CreateOrderMessageRequest,
  CreateOrderReviewRequest,
  CreateAssignmentRequest,
  OrderAttachmentSummary,
  OrderCallSummary,
  CreateOrderRequest,
  OrderAssignmentSummary,
  OrderDocumentSummary,
  OrderIntakePreview,
  OrderMessageSummary,
  OrderReviewSummary,
  OrderIntakeRequest,
  OrderListQuery,
  OrderSummary,
  RefusalAssignmentRequest,
  ReassignAssignmentRequest,
  UpdateOrderRequest,
} from "./orders.types";

@Injectable()
export class OrdersService {
  constructor(
    private readonly appConfigService: AppConfigService,
    private readonly auditService: AuditService,
    private readonly databaseService: DatabaseService,
    private readonly documentsService: DocumentsService,
    @Inject(forwardRef(() => JobsService))
    private readonly jobsService: JobsService,
    private readonly messageProxyService: MessageProxyService,
    private readonly notificationsService: NotificationsService,
    private readonly routingService: RoutingService,
    private readonly minioService: MinioService,
    private readonly chatSocketService: ChatSocketService,
    private readonly whatsappService: WhatsappService,
  ) {}

  createIntakePreview(request: OrderIntakeRequest): OrderIntakePreview {
    return {
      status: "new",
      hiddenContactPolicy: "masked_until_accept",
      visibleAddress: {
        street: request.street,
        fullAddress: request.channel === "direct_call" ? null : request.fullAddress ?? null,
      },
    };
  }

  async createOrder(request: CreateOrderRequest): Promise<OrderSummary> {
    const orderId = randomUUID();
    const orderNumber = this.createOrderNumber();
    const preferredVisitAt = request.preferredVisitAt
      ? new Date(request.preferredVisitAt)
      : null;

    await this.databaseService.query(
      `
        INSERT INTO orders (
          id,
          order_number,
          client_id,
          category_id,
          city_id,
          source_channel,
          status,
          title,
          description,
          street_visible_to_specialist,
          full_address,
          preferred_visit_at,
          price_type,
          price_from,
          price_to,
          fixed_price,
          consultation_price,
          is_first_order_discount_applied,
          bonus_reward
        ) VALUES (
          $1, $2, $3, $4, $5, $6::source_channel, 'new'::order_status, $7, $8, $9, $10, $11,
          $12, $13, $14, $15, $16, $17, $18
        )
      `,
      [
        orderId,
        orderNumber,
        request.clientId,
        request.categoryId,
        request.cityId,
        request.channel,
        request.title,
        request.description,
        request.street,
        request.fullAddress ?? null,
        preferredVisitAt?.toISOString() ?? null,
        request.priceType ?? null,
        request.priceFrom ?? null,
        request.priceTo ?? null,
        request.fixedPrice ?? null,
        request.consultationPrice ?? null,
        request.firstOrderDiscountApplied ?? false,
        request.bonusReward ?? 0,
      ],
    );

    await this.insertSystemMessage(orderId, "Заказ создан в системе ECO-SERVICE");

    if (request.channel !== "direct_call") {
      await this.jobsService.scheduleOrderEscalation(
        orderId,
        new Date(Date.now() + 15 * 60 * 1000),
      );
    }

    // ТЗ раздел 2.1.2 пункт 2: автозапуск распределения после создания заявки
    await this.startDistribution(
      orderId,
      request.channel,
      request.categoryId,
      request.cityId,
      request.latitude ?? null,
      request.longitude ?? null,
    );

    const order = await this.getOrderById(orderId);
    await this.auditService.createLog({
      actorUserId: request.clientId,
      actorRole: "client",
      action: "order.created",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: order.orderNumber,
        categoryId: request.categoryId,
        channel: request.channel,
        cityId: request.cityId,
      },
    });

    return order;
  }

  async updateOrder(orderId: string, request: UpdateOrderRequest): Promise<OrderSummary> {
    // ТЗ раздел 3.3 пункт 3: клиент может уточнять описание, адрес, время и стоимость заказа
    await this.ensureOrderExists(orderId);

    const updates: string[] = [];
    const params: unknown[] = [];

    if (request.title !== undefined) {
      params.push(request.title);
      updates.push(`title = $${params.length}`);
    }

    if (request.description !== undefined) {
      params.push(request.description);
      updates.push(`description = $${params.length}`);
    }

    if (request.street !== undefined) {
      params.push(request.street);
      updates.push(`street_visible_to_specialist = $${params.length}`);
    }

    if (request.fullAddress !== undefined) {
      params.push(request.fullAddress);
      updates.push(`full_address = $${params.length}`);
    }

    if (request.preferredVisitAt !== undefined) {
      params.push(
        request.preferredVisitAt ? new Date(request.preferredVisitAt).toISOString() : null,
      );
      updates.push(`preferred_visit_at = $${params.length}`);
    }

    if (request.priceType !== undefined) {
      params.push(request.priceType);
      updates.push(`price_type = $${params.length}`);
    }

    if (request.priceFrom !== undefined) {
      params.push(request.priceFrom);
      updates.push(`price_from = $${params.length}`);
    }

    if (request.priceTo !== undefined) {
      params.push(request.priceTo);
      updates.push(`price_to = $${params.length}`);
    }

    if (request.fixedPrice !== undefined) {
      params.push(request.fixedPrice);
      updates.push(`fixed_price = $${params.length}`);
    }

    if (request.consultationPrice !== undefined) {
      params.push(request.consultationPrice);
      updates.push(`consultation_price = $${params.length}`);
    }

    if (request.bonusReward !== undefined) {
      params.push(request.bonusReward);
      updates.push(`bonus_reward = $${params.length}`);
    }

    params.push(orderId);
    await this.databaseService.query(
      `
        UPDATE orders
        SET
          ${updates.join(", ")},
          updated_at = NOW()
        WHERE id = $${params.length}
      `,
      params,
    );

    await this.insertSystemMessage(orderId, "Параметры заказа обновлены.");

    const updatedOrder = await this.getOrderById(orderId);
    await this.auditService.createLog({
      actorRole: "system",
      action: "order.updated",
      entityType: "order",
      entityId: orderId,
      metadata: {
        updatedFields: Object.keys(request),
      },
    });

    return updatedOrder;
  }

  async cancelOrder(orderId: string, request: CancelOrderRequest): Promise<OrderSummary> {
    // ТЗ раздел 3.3 пункт 6: клиент может отменить заявку до завершения
    const order = await this.getOrderById(orderId);
    if (order.status === "completed" || order.status === "canceled") {
      throw new BadRequestException({
        code: "ORDER_CANNOT_BE_CANCELLED",
        orderId,
        status: order.status,
      });
    }

    await this.databaseService.query(
      `
        UPDATE orders
        SET
          status = 'canceled'::order_status,
          cancelled_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
      `,
      [orderId],
    );

    await this.databaseService.query(
      `
        UPDATE order_assignments
        SET status = 'cancelled'::assignment_status
        WHERE order_id = $1
          AND status = 'new'::assignment_status
      `,
      [orderId],
    );

    await this.insertSystemMessage(
      orderId,
      request.reason ? `Заказ отменен. Причина: ${request.reason}.` : "Заказ отменен.",
    );

    const cancelledOrder = await this.getOrderById(orderId);
    await this.auditService.createLog({
      actorRole: "system",
      action: "order.cancelled",
      entityType: "order",
      entityId: orderId,
      metadata: {
        reason: request.reason ?? null,
      },
    });

    return cancelledOrder;
  }

  async startDistribution(
    orderId: string,
    channel: OrderIntakeRequest["channel"],
    categoryId: string,
    cityId: string,
    latitude: number | null = null,
    longitude: number | null = null,
  ) {
    // ТЗ раздел 2.1.2 пункт 2: запуск движка распределения после создания заявки
    const evaluation = await this.routingService.evaluate({
      orderId,
      channel,
      categoryId,
      cityId,
      latitude,
      longitude,
    });

    if (evaluation.rankedCandidates.length === 0) {
      await this.fallbackToSalesManager(categoryId, orderId, channel);
      return {
        mode: "fallback",
        assignmentType: evaluation.slaPolicy.assignmentType,
        assignmentsCreated: 0,
      };
    }

    const respondByAt = new Date(
      Date.now() + evaluation.slaPolicy.assignmentResponseTimeoutSeconds * 1000,
    ).toISOString();

    if (evaluation.slaPolicy.assignmentType === "broadcast") {
      for (const [index, candidate] of evaluation.rankedCandidates.entries()) {
        await this.createAssignment(orderId, {
          specialistId: candidate.specialistId,
          assignmentType: "broadcast",
          priority: index,
          respondByAt,
        });
      }

      return {
        mode: "broadcast",
        assignmentType: evaluation.slaPolicy.assignmentType,
        assignmentsCreated: evaluation.rankedCandidates.length,
      };
    }

    const firstCandidate = evaluation.rankedCandidates[0];
    await this.createAssignment(orderId, {
      specialistId: firstCandidate.specialistId,
      assignmentType: channel === "direct_call" ? "call" : "lead",
      priority: 0,
      respondByAt,
    });

    return {
      mode: "sequential",
      assignmentType: evaluation.slaPolicy.assignmentType,
      assignmentsCreated: 1,
    };
  }

  async assignToNextCandidate(orderId: string) {
    // ТЗ раздел 2.1.2 пункт 2: после missed переназначить следующему
    const orderResult = await this.databaseService.query<{
      id: string;
      category_id: string;
      city_id: string | null;
      source_channel: OrderIntakeRequest["channel"];
      status: OrderSummary["status"];
      client_id: string;
      full_address: string | null;
      street_visible_to_specialist: string | null;
    }>(
      `
        SELECT
          id,
          category_id,
          city_id::text,
          source_channel,
          status,
          client_id,
          full_address,
          street_visible_to_specialist
        FROM orders
        WHERE id = $1
        LIMIT 1
      `,
      [orderId],
    );

    const order = orderResult.rows[0];
    if (!order || order.status !== "new" || !order.city_id) {
      return null;
    }

    const broadcastAssignments = await this.databaseService.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM order_assignments
        WHERE order_id = $1
          AND assignment_type = 'broadcast'::assignment_type
          AND status IN ('new'::assignment_status, 'missed'::assignment_status)
      `,
      [orderId],
    );

    if (Number(broadcastAssignments.rows[0]?.count ?? 0) > 1) {
      const stillActive = await this.databaseService.query<{ count: string }>(
        `
          SELECT COUNT(*)::text AS count
          FROM order_assignments
          WHERE order_id = $1
            AND assignment_type = 'broadcast'::assignment_type
            AND status = 'new'::assignment_status
        `,
        [orderId],
      );

      if (Number(stillActive.rows[0]?.count ?? 0) > 0) {
        return null;
      }

      await this.escalateToQualityControl(orderId);
      return null;
    }

    const assignments = await this.databaseService.query<{
      specialist_id: string | null;
      sales_manager_id: string | null;
      status: OrderAssignmentSummary["status"];
    }>(
      `
        SELECT specialist_id, sales_manager_id, status
        FROM order_assignments
        WHERE order_id = $1
      `,
      [orderId],
    );

    if (assignments.rows.some((item) => item.status === "new")) {
      return null;
    }

    const missedCount = assignments.rows.filter((item) => item.status === "missed").length;
    if (order.source_channel === "direct_call" && missedCount >= 3) {
      await this.escalateToCallCenter(orderId, order.client_id);
      return null;
    }

    const usedSpecialistIds = new Set(
      assignments.rows
        .map((item) => item.specialist_id)
        .filter((value): value is string => Boolean(value)),
    );

    const evaluation = await this.routingService.evaluate({
      orderId,
      channel: order.source_channel,
      categoryId: order.category_id,
      cityId: order.city_id,
    });

    const remainingCandidates = evaluation.rankedCandidates.filter(
      (candidate) => !usedSpecialistIds.has(candidate.specialistId),
    );

    if (remainingCandidates.length === 0) {
      await this.escalateToQualityControl(orderId);
      return null;
    }

    const nextCandidate = remainingCandidates[0];
    const respondByAt = new Date(
      Date.now() + evaluation.slaPolicy.assignmentResponseTimeoutSeconds * 1000,
    ).toISOString();

    return this.createAssignment(orderId, {
      specialistId: nextCandidate.specialistId,
      assignmentType: order.source_channel === "direct_call" ? "call" : "reassignment",
      priority: assignments.rows.length,
      respondByAt,
    });
  }

  async escalateToQualityControl(orderId: string) {
    // ТЗ раздел 2.1.2 пункт 2: эскалация в отдел контроля качества
    const orderResult = await this.databaseService.query<{
      order_number: string;
      client_id: string;
      title: string;
      status: OrderSummary["status"];
    }>(
      `
        SELECT order_number, client_id, title, status
        FROM orders
        WHERE id = $1
        LIMIT 1
      `,
      [orderId],
    );

    const order = orderResult.rows[0];
    if (!order || order.status !== "new") {
      return null;
    }

    await this.databaseService.query(
      `
        UPDATE orders
        SET
          status = $1::order_status,
          updated_at = NOW()
        WHERE id = $2
      `,
      ["escalated_to_qc", orderId],
    );

    await this.insertSystemMessage(
      orderId,
      "Заявка не была принята в рамках SLA и эскалирована в отдел контроля качества.",
    );

    const notification = await this.notificationsService.createNotification({
      userId: order.client_id,
      notificationType: "quality_control_escalation",
      title: "Эскалация в отдел контроля качества",
      body: `Заказ ${order.order_number} передан в отдел контроля качества.`,
      deliveryChannel: "in_app",
    });
    await this.notificationsService.sendNotification(notification.id);

    try {

    await this.whatsappService.sendTextMessage({
      phone: this.appConfigService.qcWhatsappNumber,
      text: `Эскалация в QC: заказ ${order.order_number} (${order.title}) не принят в рамках SLA.`,
    });

    } catch {
      // ТЗ раздел 2.1.2 пункт 2: сбой внешнего WhatsApp-провайдера не должен откатывать эскалацию в QC.
    }

    await this.auditService.createLog({
      actorRole: "system",
      action: "order.escalated_to_qc",
      entityType: "order",
      entityId: orderId,
      metadata: {
        orderNumber: order.order_number,
      },
    });

    return this.getOrderById(orderId);
  }

  async fallbackToSalesManager(
    categoryId: string,
    orderId: string,
    channel: OrderIntakeRequest["channel"],
  ) {
    // ТЗ раздел 5 пункт 9: fallback на менеджера продаж, если нет активных арендаторов
    const managerResult = await this.databaseService.query<{
      sales_manager_id: string;
      user_id: string;
    }>(
      `
        SELECT
          sales_managers.id AS sales_manager_id,
          sales_managers.user_id
        FROM sales_managers
        INNER JOIN sales_manager_categories
          ON sales_manager_categories.sales_manager_id = sales_managers.id
        WHERE sales_manager_categories.category_id = $1
        ORDER BY sales_managers.created_at ASC
        LIMIT 1
      `,
      [categoryId],
    );

    const manager = managerResult.rows[0];
    if (!manager) {
      await this.escalateToQualityControl(orderId);
      return null;
    }

    const respondByAt = new Date(
      Date.now() + (channel === "direct_call" ? 15 : 180) * 1000,
    ).toISOString();

    const assignment = await this.createAssignment(orderId, {
      salesManagerId: manager.sales_manager_id,
      assignmentType: channel === "direct_call" ? "call" : "lead",
      priority: 0,
      respondByAt,
    });

    await this.insertSystemMessage(
      orderId,
      "Активные арендаторы не найдены. Заявка передана менеджеру продаж по категории.",
    );

    return assignment;
  }

  async escalateToCallCenter(orderId: string, clientId?: string | null) {
    // ТЗ раздел 2.2 пункт 3: после трех неответов эскалация в call center
    await this.insertSystemMessage(
      orderId,
      "После трех неответов заявка передана в call center.",
    );

    if (clientId) {
      const notification = await this.notificationsService.createNotification({
        userId: clientId,
        notificationType: "call_center_escalation",
        title: "Заявка передана в call center",
        body: "После трех неответов заявка передана в call center.",
        deliveryChannel: "in_app",
      });
      await this.notificationsService.sendNotification(notification.id);
    }

    await this.auditService.createLog({
      actorRole: "system",
      action: "order.escalated_to_call_center",
      entityType: "order",
      entityId: orderId,
      metadata: {},
    });
  }

  async listOrders(query: OrderListQuery): Promise<OrderSummary[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (query.clientId) {
      params.push(query.clientId);
      conditions.push(`client_id = $${params.length}`);
    }

    if (query.specialistId) {
      params.push(query.specialistId);
      conditions.push(`
        EXISTS (
          SELECT 1
          FROM order_assignments
          WHERE order_assignments.order_id = orders.id
            AND order_assignments.specialist_id = $${params.length}
        )
      `);
    }

    if (query.categoryId) {
      params.push(query.categoryId);
      conditions.push(`category_id = $${params.length}`);
    }

    if (query.status) {
      params.push(query.status);
      conditions.push(`status = $${params.length}::order_status`);
    }

    if (query.sourceChannel) {
      params.push(query.sourceChannel);
      conditions.push(`source_channel = $${params.length}::source_channel`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const result = await this.databaseService.query<OrderRow>(
      `
        SELECT
          orders.id,
          orders.order_number,
          orders.client_id,
          client_user.full_name AS client_name,
          orders.category_id,
          orders.city_id,
          orders.source_channel,
          orders.status,
          orders.title,
          orders.description,
          orders.street_visible_to_specialist,
          orders.full_address,
          orders.preferred_visit_at,
          orders.bonus_reward,
          orders.created_at,
          orders.updated_at,
          orders.current_specialist_id
        FROM orders
        LEFT JOIN users AS client_user ON client_user.id = orders.client_id
        ${whereClause}
        ORDER BY orders.created_at DESC
      `,
      params,
    );

    return result.rows.map((row) => this.mapOrderRow(row));
  }

  async getOrderById(orderId: string): Promise<OrderSummary> {
    const result = await this.databaseService.query<OrderRow>(
      `
        SELECT
          orders.id,
          orders.order_number,
          orders.client_id,
          client_user.full_name AS client_name,
          orders.category_id,
          orders.city_id,
          orders.source_channel,
          orders.status,
          orders.title,
          orders.description,
          orders.street_visible_to_specialist,
          orders.full_address,
          orders.preferred_visit_at,
          orders.bonus_reward,
          orders.created_at,
          orders.updated_at,
          orders.current_specialist_id
        FROM orders
        LEFT JOIN users AS client_user ON client_user.id = orders.client_id
        WHERE orders.id = $1
        LIMIT 1
      `,
      [orderId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "ORDER_NOT_FOUND",
        orderId,
      });
    }

    return this.mapOrderRow(row);
  }

  async assertChatAccess(
    orderId: string,
    userId: string,
    role: OrderMessageSummary["authorRole"],
  ) {
    // ТЗ раздел 3.4 пункт 1: в чат заказа подключаются только участники этого заказа
    if (role === "admin" || role === "quality_control") {
      await this.ensureOrderExists(orderId);
      return;
    }

    if (role === "client") {
      const result = await this.databaseService.query<{ id: string }>(
        `
          SELECT id
          FROM orders
          WHERE id = $1 AND client_id = $2
          LIMIT 1
        `,
        [orderId, userId],
      );

      if (result.rows.length === 0) {
        throw new UnauthorizedException("Client has no access to this order chat");
      }

      return;
    }

    if (role === "specialist") {
      const result = await this.databaseService.query<{ id: string }>(
        `
          SELECT order_assignments.id
          FROM order_assignments
          INNER JOIN specialists ON specialists.id = order_assignments.specialist_id
          WHERE order_assignments.order_id = $1
            AND specialists.user_id = $2
          LIMIT 1
        `,
        [orderId, userId],
      );

      if (result.rows.length === 0) {
        throw new UnauthorizedException("Specialist has no access to this order chat");
      }

      return;
    }

    if (role === "sales_manager") {
      const result = await this.databaseService.query<{ id: string }>(
        `
          SELECT order_assignments.id
          FROM order_assignments
          INNER JOIN sales_managers ON sales_managers.id = order_assignments.sales_manager_id
          WHERE order_assignments.order_id = $1
            AND sales_managers.user_id = $2
          LIMIT 1
        `,
        [orderId, userId],
      );

      if (result.rows.length === 0) {
        throw new UnauthorizedException("Sales manager has no access to this order chat");
      }

      return;
    }

    throw new UnauthorizedException("Unsupported chat role");
  }

  async listAssignments(orderId: string): Promise<OrderAssignmentSummary[]> {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderAssignmentRow>(
      `
        SELECT
          id,
          order_id,
          specialist_id,
          sales_manager_id,
          assignment_type,
          status,
          priority,
          assigned_at,
          respond_by_at,
          accepted_at,
          rejected_at,
          missed_at,
          refusal_reason,
          refusal_comment
        FROM order_assignments
        WHERE order_id = $1
        ORDER BY assigned_at ASC, priority ASC
      `,
      [orderId],
    );

    return result.rows.map((row) => this.mapAssignmentRow(row));
  }

  async listOrderAttachments(orderId: string): Promise<OrderAttachmentSummary[]> {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderAttachmentRow>(
      `
        SELECT
          id,
          order_id,
          message_id,
          uploaded_by_user_id,
          file_type,
          storage_bucket,
          storage_key,
          original_name,
          mime_type,
          created_at
        FROM order_attachments
        WHERE order_id = $1
        ORDER BY created_at ASC
      `,
      [orderId],
    );

    return result.rows.map((row) => this.mapAttachmentRow(row));
  }

  async createOrderAttachment(
    orderId: string,
    request: CreateOrderAttachmentRequest,
  ): Promise<OrderAttachmentSummary> {
    await this.ensureOrderExists(orderId);

    if (request.messageId) {
      const messageResult = await this.databaseService.query<{ id: string }>(
        `SELECT id FROM order_messages WHERE id = $1 AND order_id = $2 LIMIT 1`,
        [request.messageId, orderId],
      );

      if (messageResult.rows.length === 0) {
        throw new NotFoundException({
          code: "ORDER_MESSAGE_NOT_FOUND",
          orderId,
          messageId: request.messageId,
        });
      }
    }

    const attachmentId = randomUUID();
    const objectKey = `orders/${orderId}/attachments/${attachmentId}-${request.originalName}`;
    const uploaded = await this.minioService.uploadDocumentBase64(
      objectKey,
      request.contentBase64,
      request.mimeType,
    );

    await this.databaseService.query(
      `
        INSERT INTO order_attachments (
          id,
          order_id,
          message_id,
          uploaded_by_user_id,
          file_type,
          storage_bucket,
          storage_key,
          original_name,
          mime_type
        ) VALUES ($1, $2, $3, $4, $5::file_type, $6, $7, $8, $9)
      `,
      [
        attachmentId,
        orderId,
        request.messageId ?? null,
        request.uploadedByUserId ?? null,
        request.fileType,
        uploaded.storageBucket,
        uploaded.storageKey,
        request.originalName,
        request.mimeType,
      ],
    );

    const result = await this.databaseService.query<OrderAttachmentRow>(
      `
        SELECT
          id,
          order_id,
          message_id,
          uploaded_by_user_id,
          file_type,
          storage_bucket,
          storage_key,
          original_name,
          mime_type,
          created_at
        FROM order_attachments
        WHERE id = $1
        LIMIT 1
      `,
      [attachmentId],
    );

    const attachment = this.mapAttachmentRow(result.rows[0]);
    await this.auditService.createLog({
      actorUserId: request.uploadedByUserId ?? null,
      action: "order.attachment.created",
      entityType: "order_attachment",
      entityId: attachmentId,
      metadata: {
        orderId,
        messageId: request.messageId ?? null,
        fileType: request.fileType,
        originalName: request.originalName,
      },
    });

    return attachment;
  }

  async getOrderAttachmentDownload(orderId: string, attachmentId: string) {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderAttachmentRow>(
      `
        SELECT
          id,
          order_id,
          message_id,
          uploaded_by_user_id,
          file_type,
          storage_bucket,
          storage_key,
          original_name,
          mime_type,
          created_at
        FROM order_attachments
        WHERE order_id = $1 AND id = $2
        LIMIT 1
      `,
      [orderId, attachmentId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "ORDER_ATTACHMENT_NOT_FOUND",
        orderId,
        attachmentId,
      });
    }

    const downloadUrl = await this.minioService.getDocumentDownloadUrl(
      row.storage_bucket,
      row.storage_key,
    );

    return {
      ...this.mapAttachmentRow(row),
      downloadUrl,
    };
  }

  async listOrderMessages(orderId: string): Promise<OrderMessageSummary[]> {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderMessageRow>(
      `
        SELECT
          id,
          order_id,
          author_user_id,
          author_role,
          message_type,
          body,
          created_at
        FROM order_messages
        WHERE order_id = $1
        ORDER BY created_at ASC
      `,
      [orderId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      authorUserId: row.author_user_id,
      authorRole: row.author_role,
      messageType: row.message_type,
      body: row.body,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async createOrderMessage(
    orderId: string,
    request: CreateOrderMessageRequest,
  ): Promise<OrderMessageSummary> {
    await this.ensureOrderExists(orderId);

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
        ) VALUES ($1, $2, $3, $4::author_role, $5::message_type, $6)
      `,
      [
        messageId,
        orderId,
        request.authorUserId ?? null,
        request.authorRole,
        request.messageType ?? "text",
        request.body,
      ],
    );

    const result = await this.databaseService.query<OrderMessageRow>(
      `
        SELECT
          id,
          order_id,
          author_user_id,
          author_role,
          message_type,
          body,
          created_at
        FROM order_messages
        WHERE id = $1
        LIMIT 1
      `,
      [messageId],
    );

    const row = result.rows[0];
    const message = {
      id: row.id,
      orderId: row.order_id,
      authorUserId: row.author_user_id,
      authorRole: row.author_role,
      messageType: row.message_type,
      body: row.body,
      createdAt: row.created_at.toISOString(),
    };
    await this.auditService.createLog({
      actorUserId: request.authorUserId ?? null,
      actorRole: request.authorRole,
      action: "order.message.created",
      entityType: "order_message",
      entityId: messageId,
      metadata: {
        orderId,
        messageType: request.messageType ?? "text",
      },
    });

    if (
      request.authorRole !== "client" &&
      request.authorRole !== "system" &&
      (request.messageType ?? "text") === "text"
    ) {
      // ТЗ раздел 2.1.4: сообщения специалиста из приложения транслируются клиенту в WhatsApp
      await this.messageProxyService.proxyOutboundOrderMessage(
        orderId,
        request.authorRole,
        request.body,
      );
    }

    // ТЗ раздел 3.4 пункт 1: новые сообщения должны поступать в чат заказа в реальном времени
    this.chatSocketService.emitMessage(orderId, message);

    return message;
  }

  async listOrderCalls(orderId: string): Promise<OrderCallSummary[]> {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderCallRow>(
      `
        SELECT
          calls.id,
          calls.order_id,
          calls.specialist_id,
          calls.client_id,
          calls.provider,
          calls.provider_call_id,
          calls.direction,
          calls.status,
          calls.masked_number,
          calls.recording_url,
          calls.started_at,
          calls.ended_at,
          calls.duration_seconds,
          call_transcripts.transcript_text,
          call_transcripts.summary_text,
          call_transcripts.extracted_address,
          call_transcripts.extracted_task,
          call_transcripts.extracted_notes
        FROM calls
        LEFT JOIN call_transcripts ON call_transcripts.call_id = calls.id
        WHERE calls.order_id = $1
        ORDER BY COALESCE(calls.started_at, calls.ended_at) DESC NULLS LAST, calls.id DESC
      `,
      [orderId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      specialistId: row.specialist_id,
      clientId: row.client_id,
      provider: row.provider,
      providerCallId: row.provider_call_id,
      direction: row.direction,
      status: row.status,
      maskedNumber: row.masked_number,
      recordingUrl: row.recording_url,
      startedAt: row.started_at?.toISOString() ?? null,
      endedAt: row.ended_at?.toISOString() ?? null,
      durationSeconds: row.duration_seconds,
      transcript: row.transcript_text,
      summary: row.summary_text,
      extractedAddress: row.extracted_address,
      extractedTask: row.extracted_task,
      extractedNotes: row.extracted_notes,
    }));
  }

  async getOrderReview(orderId: string): Promise<OrderReviewSummary | null> {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderReviewRow>(
      `
        SELECT
          id,
          order_id,
          client_id,
          specialist_id,
          rating,
          comment,
          created_at
        FROM reviews
        WHERE order_id = $1
        LIMIT 1
      `,
      [orderId],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return this.mapReviewRow(row);
  }

  async createOrderReview(
    orderId: string,
    request: CreateOrderReviewRequest,
  ): Promise<OrderReviewSummary> {
    await this.ensureOrderExists(orderId);

    return this.databaseService.withTransaction(async (client) => {
      const orderResult = await client.query<{
        id: string;
        client_id: string;
        current_specialist_id: string | null;
        status: OrderSummary["status"];
        bonus_reward: string | number | null;
      }>(
        `
          SELECT
            id,
            client_id,
            current_specialist_id,
            status,
            bonus_reward
          FROM orders
          WHERE id = $1
          LIMIT 1
        `,
        [orderId],
      );

      const order = orderResult.rows[0];
      if (!order) {
        throw new NotFoundException({ code: "ORDER_NOT_FOUND", orderId });
      }

      if (order.client_id !== request.clientId) {
        throw new BadRequestException({
          code: "ORDER_REVIEW_CLIENT_MISMATCH",
          orderId,
          clientId: request.clientId,
        });
      }

      if (order.status !== "completed") {
        throw new BadRequestException({
          code: "ORDER_REVIEW_STATUS_INVALID",
          orderId,
          status: order.status,
        });
      }

      if (!order.current_specialist_id) {
        throw new BadRequestException({
          code: "ORDER_REVIEW_SPECIALIST_NOT_FOUND",
          orderId,
        });
      }

      const existingReviewResult = await client.query<OrderReviewRow>(
        `
          SELECT
            id,
            order_id,
            client_id,
            specialist_id,
            rating,
            comment,
            created_at
          FROM reviews
          WHERE order_id = $1
          LIMIT 1
        `,
        [orderId],
      );

      let reviewId = existingReviewResult.rows[0]?.id ?? randomUUID();
      if (existingReviewResult.rows[0]) {
        await client.query(
          `
            UPDATE reviews
            SET rating = $2, comment = $3
            WHERE id = $1
          `,
          [reviewId, request.rating, request.comment?.trim() || null],
        );
      } else {
        await client.query(
          `
            INSERT INTO reviews (
              id,
              order_id,
              client_id,
              specialist_id,
              rating,
              comment
            ) VALUES ($1, $2, $3, $4, $5, $6)
          `,
          [
            reviewId,
            orderId,
            request.clientId,
            order.current_specialist_id,
            request.rating,
            request.comment?.trim() || null,
          ],
        );
      }

      const bonusAmount = Number(order.bonus_reward ?? 0);
      if (!existingReviewResult.rows[0] && bonusAmount > 0) {
        await client.query(
          `
            INSERT INTO bonus_accounts (id, user_id, balance, updated_at)
            VALUES ($1, $2, $3, NOW())
            ON CONFLICT (user_id)
            DO UPDATE SET
              balance = bonus_accounts.balance + EXCLUDED.balance,
              updated_at = NOW()
          `,
          [randomUUID(), request.clientId, bonusAmount],
        );

        await client.query(
          `
            INSERT INTO bonus_operations (
              id,
              user_id,
              order_id,
              amount,
              operation_type,
              comment
            ) VALUES ($1, $2, $3, $4, 'accrual'::bonus_operation_type, $5)
          `,
          [
            randomUUID(),
            request.clientId,
            orderId,
            bonusAmount,
            "Bonus reward for completed order review",
          ],
        );
      }

      const updatedSpecialistRatingResult = await client.query<{
        average_rating: string | number | null;
      }>(
        `
          SELECT AVG(reviews.rating) AS average_rating
          FROM reviews
          WHERE specialist_id = $1
        `,
        [order.current_specialist_id],
      );

      const averageRating = Number(updatedSpecialistRatingResult.rows[0]?.average_rating ?? 0);
      await client.query(
        `
          UPDATE specialists
          SET
            rating = $2,
            updated_at = NOW()
          WHERE id = $1
        `,
        [order.current_specialist_id, Number(averageRating.toFixed(2))],
      );

      const reviewResult = await client.query<OrderReviewRow>(
        `
          SELECT
            id,
            order_id,
            client_id,
            specialist_id,
            rating,
            comment,
            created_at
          FROM reviews
          WHERE id = $1
          LIMIT 1
        `,
        [reviewId],
      );

      const review = this.mapReviewRow(reviewResult.rows[0]);
      await this.auditService.createLog({
        actorUserId: request.clientId,
        actorRole: "client",
        action: existingReviewResult.rows[0] ? "order.review.updated" : "order.review.created",
        entityType: "review",
        entityId: reviewId,
        metadata: {
          orderId,
          specialistId: order.current_specialist_id,
          rating: request.rating,
          bonusAmount,
        },
      });

      return review;
    });
  }

  async createAssignment(
    orderId: string,
    request: CreateAssignmentRequest,
  ): Promise<OrderAssignmentSummary> {
    await this.ensureOrderExists(orderId);
    if (request.specialistId) {
      await this.ensureSpecialistExists(request.specialistId);
    }
    if (request.salesManagerId) {
      await this.ensureSalesManagerExists(request.salesManagerId);
    }

    const assignmentId = randomUUID();
    const respondByAt = request.respondByAt ? new Date(request.respondByAt) : null;

    await this.databaseService.query(
      `
        INSERT INTO order_assignments (
          id,
          order_id,
          specialist_id,
          sales_manager_id,
          assignment_type,
          status,
          priority,
          respond_by_at
        ) VALUES (
          $1, $2, $3, $4, $5::assignment_type, 'new'::assignment_status, $6, $7
        )
      `,
      [
        assignmentId,
        orderId,
        request.specialistId ?? null,
        request.salesManagerId ?? null,
        request.assignmentType,
        request.priority ?? 0,
        respondByAt?.toISOString() ?? null,
      ],
    );

    await this.insertSystemMessage(
      orderId,
      `Назначение создано для специалиста ${request.specialistId}. Тип: ${request.assignmentType}.`,
    );

    if (respondByAt) {
      await this.jobsService.scheduleAssignmentTimeout(orderId, assignmentId, respondByAt);
    }

    const assignment = await this.getAssignmentById(orderId, assignmentId);
    await this.auditService.createLog({
      action: "order.assignment.created",
      entityType: "order_assignment",
      entityId: assignmentId,
      metadata: {
        orderId,
        specialistId: request.specialistId ?? null,
        salesManagerId: request.salesManagerId ?? null,
        assignmentType: request.assignmentType,
        priority: request.priority ?? 0,
        respondByAt: respondByAt?.toISOString() ?? null,
      },
    });

    return assignment;
  }

  async acceptAssignment(orderId: string, assignmentId: string) {
    const result = await this.databaseService.withTransaction(async (client) => {
      const assignment = await this.requireAssignment(client, orderId, assignmentId);
      this.assertAssignmentStatus(assignment.status, ["new"], "accept");

      await client.query(
        `
          UPDATE order_assignments
          SET
            status = 'accepted'::assignment_status,
            accepted_at = NOW()
          WHERE id = $1
        `,
        [assignmentId],
      );

      await client.query(
        `
          UPDATE order_assignments
          SET status = 'cancelled'::assignment_status
          WHERE order_id = $1
            AND id <> $2
            AND status = 'new'::assignment_status
        `,
        [orderId, assignmentId],
      );

      await client.query(
        `
          UPDATE orders
          SET
            current_specialist_id = $2,
            status = 'awaiting_confirmation'::order_status,
            updated_at = NOW()
          WHERE id = $1
        `,
        [orderId, assignment.specialist_id],
      );

      await this.insertSystemMessageTx(
        client,
        orderId,
        "Специалист принял заявку. Ожидается подтверждение и начало выполнения.",
      );

      const actorUserId = assignment.specialist_id
        ? await this.resolveSpecialistUserId(client, assignment.specialist_id)
        : null;
      const result = {
        order: await this.getOrderById(orderId),
        assignment: await this.getAssignmentById(orderId, assignmentId),
      };
      await this.auditService.createLog({
        actorUserId,
        actorRole: "specialist",
        action: "order.assignment.accepted",
        entityType: "order_assignment",
        entityId: assignmentId,
        metadata: { orderId, specialistId: assignment.specialist_id },
      });

      return result;
    });

    // ТЗ раздел 2.1.3: после принятия заявки клиенту уходит подтверждение, номер заказа, ссылка и скидка
    if (
      result.order.sourceChannel === "site_whatsapp" ||
      result.order.sourceChannel === "repeat_whatsapp"
    ) {
      try {
        const customer = await this.databaseService.query<{
          phone: string;
          full_name: string;
        }>(
          `
            SELECT phone, full_name
            FROM users
            WHERE id = $1
            LIMIT 1
          `,
          [result.order.clientId],
        );
        const specialist = result.assignment.specialistId
          ? await this.databaseService.query<{ full_name: string }>(
              `
                SELECT users.full_name
                FROM specialists
                INNER JOIN users ON users.id = specialists.user_id
                WHERE specialists.id = $1
                LIMIT 1
              `,
              [result.assignment.specialistId],
            )
          : { rows: [] as Array<{ full_name: string }> };

        const preview = this.whatsappService.createMessagePreview({
          scenario: "order_accepted",
          customerName: customer.rows[0]?.full_name ?? "Клиент",
          phone: customer.rows[0]?.phone ?? "",
          orderNumber: result.order.orderNumber,
          specialistName: specialist.rows[0]?.full_name ?? "специалист ECO-SERVICE",
          appLink: this.appConfigService.appDownloadUrl,
          discountLabel: "5000 тг",
        });

        await this.whatsappService.sendTextMessage({
          phone: preview.targetPhone,
          text: preview.text,
        });
      } catch {
        // ТЗ раздел 2.1.3: сбой доставки не должен откатывать уже принятое назначение
      }
    }

    return result;
  }

  async rejectAssignment(
    orderId: string,
    assignmentId: string,
    request: ReassignAssignmentRequest,
  ) {
    return this.databaseService.withTransaction(async (client) => {
      const assignment = await this.requireAssignment(client, orderId, assignmentId);
      this.assertAssignmentStatus(assignment.status, ["new", "accepted"], "reject");

      await client.query(
        `
          UPDATE order_assignments
          SET
            status = 'rejected'::assignment_status,
            rejected_at = NOW()
          WHERE id = $1
        `,
        [assignmentId],
      );

      await client.query(
        `
          UPDATE orders
          SET
            current_specialist_id = NULL,
            status = 'new'::order_status,
            updated_at = NOW()
          WHERE id = $1
        `,
        [orderId],
      );

      let nextAssignment: OrderAssignmentSummary | null = null;
      if (request.nextSpecialistId) {
        await this.ensureSpecialistExists(request.nextSpecialistId, client);
        nextAssignment = await this.createAssignmentTx(client, orderId, {
          specialistId: request.nextSpecialistId,
          assignmentType: "reassignment",
          priority: request.priority,
        });
      }

      await this.insertSystemMessageTx(
        client,
        orderId,
        "Заявка отклонена текущим специалистом и возвращена в очередь.",
      );

      const actorUserId = assignment.specialist_id
        ? await this.resolveSpecialistUserId(client, assignment.specialist_id)
        : null;
      const result = {
        order: await this.getOrderById(orderId),
        assignment: await this.getAssignmentById(orderId, assignmentId),
        nextAssignment,
      };
      await this.auditService.createLog({
        actorUserId,
        actorRole: "specialist",
        action: "order.assignment.rejected",
        entityType: "order_assignment",
        entityId: assignmentId,
        metadata: {
          orderId,
          specialistId: assignment.specialist_id,
          nextSpecialistId: request.nextSpecialistId ?? null,
        },
      });

      return result;
    });
  }

  async markAssignmentMissed(
    orderId: string,
    assignmentId: string,
    request: ReassignAssignmentRequest,
  ) {
    return this.databaseService.withTransaction(async (client) => {
      const assignment = await this.requireAssignment(client, orderId, assignmentId);
      this.assertAssignmentStatus(assignment.status, ["new"], "mark missed");

      await client.query(
        `
          UPDATE order_assignments
          SET
            status = 'missed'::assignment_status,
            missed_at = NOW()
          WHERE id = $1
        `,
        [assignmentId],
      );

      await client.query(
        `
          UPDATE orders
          SET
            current_specialist_id = NULL,
            status = 'new'::order_status,
            updated_at = NOW()
          WHERE id = $1
        `,
        [orderId],
      );

      let nextAssignment: OrderAssignmentSummary | null = null;
      if (request.nextSpecialistId) {
        await this.ensureSpecialistExists(request.nextSpecialistId, client);
        nextAssignment = await this.createAssignmentTx(client, orderId, {
          specialistId: request.nextSpecialistId,
          assignmentType: "reassignment",
          priority: request.priority,
        });
      }

      await this.insertSystemMessageTx(
        client,
        orderId,
        "Специалист пропустил заявку. Заявка возвращена в очередь.",
      );

      const actorUserId = assignment.specialist_id
        ? await this.resolveSpecialistUserId(client, assignment.specialist_id)
        : null;
      const result = {
        order: await this.getOrderById(orderId),
        assignment: await this.getAssignmentById(orderId, assignmentId),
        nextAssignment,
      };
      await this.auditService.createLog({
        actorUserId,
        actorRole: "specialist",
        action: "order.assignment.missed",
        entityType: "order_assignment",
        entityId: assignmentId,
        metadata: {
          orderId,
          specialistId: assignment.specialist_id,
          nextSpecialistId: request.nextSpecialistId ?? null,
        },
      });

      return result;
    });
  }

  async startAssignment(orderId: string, assignmentId: string) {
    return this.databaseService.withTransaction(async (client) => {
      const assignment = await this.requireAssignment(client, orderId, assignmentId);
      this.assertAssignmentStatus(assignment.status, ["accepted"], "start");

      await client.query(
        `
          UPDATE order_assignments
          SET status = 'in_progress'::assignment_status
          WHERE id = $1
        `,
        [assignmentId],
      );

      await client.query(
        `
          UPDATE orders
          SET
            current_specialist_id = $2,
            status = 'in_progress'::order_status,
            updated_at = NOW()
          WHERE id = $1
        `,
        [orderId, assignment.specialist_id],
      );

      await this.insertSystemMessageTx(
        client,
        orderId,
        "Специалист начал выполнение заказа.",
      );

      const actorUserId = assignment.specialist_id
        ? await this.resolveSpecialistUserId(client, assignment.specialist_id)
        : null;
      const result = {
        order: await this.getOrderById(orderId),
        assignment: await this.getAssignmentById(orderId, assignmentId),
      };
      await this.auditService.createLog({
        actorUserId,
        actorRole: "specialist",
        action: "order.assignment.started",
        entityType: "order_assignment",
        entityId: assignmentId,
        metadata: { orderId, specialistId: assignment.specialist_id },
      });

      return result;
    });
  }

  async refuseAssignment(
    orderId: string,
    assignmentId: string,
    request: RefusalAssignmentRequest,
  ) {
    return this.databaseService.withTransaction(async (client) => {
      const assignment = await this.requireAssignment(client, orderId, assignmentId);
      this.assertAssignmentStatus(assignment.status, ["accepted", "in_progress"], "refuse");

      await client.query(
        `
          UPDATE order_assignments
          SET
            status = 'refusal'::assignment_status,
            refusal_reason = $2,
            refusal_comment = $3
          WHERE id = $1
        `,
        [assignmentId, request.reason, request.comment ?? null],
      );

      let nextAssignment: OrderAssignmentSummary | null = null;
      const nextOrderStatus = request.nextSpecialistId ? "new" : "refusal";

      await client.query(
        `
          UPDATE orders
          SET
            current_specialist_id = NULL,
            status = $2::order_status,
            updated_at = NOW()
          WHERE id = $1
        `,
        [orderId, nextOrderStatus],
      );

      if (request.nextSpecialistId) {
        await this.ensureSpecialistExists(request.nextSpecialistId, client);
        nextAssignment = await this.createAssignmentTx(client, orderId, {
          specialistId: request.nextSpecialistId,
          assignmentType: "refusal_return",
          priority: request.priority,
        });
      }

      await this.insertSystemMessageTx(
        client,
        orderId,
        `Специалист отказался от выполнения. Причина: ${request.reason}.`,
      );

      const actorUserId = assignment.specialist_id
        ? await this.resolveSpecialistUserId(client, assignment.specialist_id)
        : null;
      const result = {
        order: await this.getOrderById(orderId),
        assignment: await this.getAssignmentById(orderId, assignmentId),
        nextAssignment,
      };
      await this.auditService.createLog({
        actorUserId,
        actorRole: "specialist",
        action: "order.assignment.refused",
        entityType: "order_assignment",
        entityId: assignmentId,
        metadata: {
          orderId,
          specialistId: assignment.specialist_id,
          reason: request.reason,
          nextSpecialistId: request.nextSpecialistId ?? null,
        },
      });

      return result;
    });
  }

  async completeAssignment(
    orderId: string,
    assignmentId: string,
    request: CompleteAssignmentRequest,
  ): Promise<CompleteAssignmentResult> {
    return this.databaseService.withTransaction(async (client) => {
      const assignment = await this.requireAssignment(client, orderId, assignmentId);
      this.assertAssignmentStatus(assignment.status, ["accepted", "in_progress"], "complete");
      if (!assignment.specialist_id) {
        throw new BadRequestException({
          code: "ASSIGNMENT_SPECIALIST_REQUIRED",
          orderId,
          assignmentId,
        });
      }

      const context = await this.loadOrderCompletionContext(client, orderId, assignment.specialist_id);
      const completedAt = new Date();
      const generated = this.documentsService.generateOrderDocuments({
        orderNumber: context.order_number,
        clientName: context.client_name,
        specialistName: context.specialist_name,
        address: context.full_address ?? context.street_visible_to_specialist ?? "",
        completedAt: completedAt.toISOString(),
        items: request.items,
      });

      await client.query(`DELETE FROM order_completion_items WHERE order_id = $1`, [orderId]);
      for (const item of request.items) {
        await client.query(
          `
            INSERT INTO order_completion_items (
              id,
              order_id,
              title,
              price_amount,
              warranty_days
            ) VALUES ($1, $2, $3, $4, $5)
          `,
          [randomUUID(), orderId, item.title, item.priceAmount, item.warrantyDays],
        );
      }

      await client.query(
        `
          UPDATE order_assignments
          SET
            status = 'completed'::assignment_status,
            accepted_at = COALESCE(accepted_at, NOW())
          WHERE id = $1
        `,
        [assignmentId],
      );

      await client.query(
        `
          UPDATE orders
          SET
            current_specialist_id = $2,
            status = 'completed'::order_status,
            completed_at = $3,
            updated_at = NOW()
          WHERE id = $1
        `,
        [orderId, assignment.specialist_id, completedAt.toISOString()],
      );

      const uploadedCompletionAct = await this.documentsService.uploadOrderDocument(
        orderId,
        "completion-act.html",
        generated.completionAct.html,
      );
      const uploadedWarrantyCard = await this.documentsService.uploadOrderDocument(
        orderId,
        "warranty-card.html",
        generated.warrantyCard.html,
      );

      const documents: Array<{
        id: string;
        type: "completion_act" | "warranty_card";
        storageBucket: string;
        storageKey: string;
        html: string;
      }> = [
        {
          id: randomUUID(),
          type: "completion_act",
          storageBucket: uploadedCompletionAct.storageBucket,
          storageKey: uploadedCompletionAct.storageKey,
          html: generated.completionAct.html,
        },
        {
          id: randomUUID(),
          type: "warranty_card",
          storageBucket: uploadedWarrantyCard.storageBucket,
          storageKey: uploadedWarrantyCard.storageKey,
          html: generated.warrantyCard.html,
        },
      ];

      for (const document of documents) {
        await client.query(
          `
            INSERT INTO order_documents (
              id,
              order_id,
              document_type,
              storage_bucket,
              storage_key,
              created_by_user_id
            ) VALUES ($1, $2, $3::document_type, $4, $5, $6)
          `,
          [
            document.id,
            orderId,
            document.type,
            document.storageBucket,
            document.storageKey,
            context.specialist_user_id,
          ],
        );
      }

      await this.insertSystemMessageTx(
        client,
        orderId,
        "Заказ завершен. Акт выполненных работ и гарантийный талон сформированы.",
      );

      const actorUserId = await this.resolveSpecialistUserId(client, assignment.specialist_id);
      const result = {
        order: await this.getOrderById(orderId),
        assignment: await this.getAssignmentById(orderId, assignmentId),
        documents: documents.map(({ html: _html, ...document }) => document),
      };
      await this.auditService.createLog({
        actorUserId,
        actorRole: "specialist",
        action: "order.assignment.completed",
        entityType: "order_assignment",
        entityId: assignmentId,
        metadata: {
          orderId,
          specialistId: assignment.specialist_id,
          itemsCount: request.items.length,
          documentIds: documents.map((document) => document.id),
        },
      });

      return result;
    });
  }

  async listOrderDocuments(orderId: string): Promise<OrderDocumentSummary[]> {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderDocumentRow>(
      `
        SELECT
          id,
          order_id,
          document_type,
          storage_bucket,
          storage_key,
          created_by_user_id,
          created_at
        FROM order_documents
        WHERE order_id = $1
        ORDER BY created_at DESC
      `,
      [orderId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      orderId: row.order_id,
      documentType: row.document_type,
      storageBucket: row.storage_bucket,
      storageKey: row.storage_key,
      createdByUserId: row.created_by_user_id,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async getOrderDocumentDownload(orderId: string, documentId: string) {
    await this.ensureOrderExists(orderId);

    const result = await this.databaseService.query<OrderDocumentRow>(
      `
        SELECT
          id,
          order_id,
          document_type,
          storage_bucket,
          storage_key,
          created_by_user_id,
          created_at
        FROM order_documents
        WHERE order_id = $1 AND id = $2
        LIMIT 1
      `,
      [orderId, documentId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "ORDER_DOCUMENT_NOT_FOUND",
        orderId,
        documentId,
      });
    }

    const download = await this.documentsService.getDownloadUrl(
      row.storage_bucket,
      row.storage_key,
    );

    return {
      id: row.id,
      orderId: row.order_id,
      documentType: row.document_type,
      storageBucket: row.storage_bucket,
      storageKey: row.storage_key,
      downloadUrl: download.downloadUrl,
    };
  }

  private async ensureOrderExists(orderId: string) {
    const result = await this.databaseService.query<{ id: string }>(
      `SELECT id FROM orders WHERE id = $1 LIMIT 1`,
      [orderId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException({
        code: "ORDER_NOT_FOUND",
        orderId,
      });
    }
  }

  private async ensureSpecialistExists(specialistId: string, client?: PoolClient) {
    const result = client
      ? await client.query<{ id: string }>(
          `SELECT id FROM specialists WHERE id = $1 LIMIT 1`,
          [specialistId],
        )
      : await this.databaseService.query<{ id: string }>(
          `SELECT id FROM specialists WHERE id = $1 LIMIT 1`,
          [specialistId],
        );

    if (result.rows.length === 0) {
      throw new NotFoundException({
        code: "SPECIALIST_NOT_FOUND",
        specialistId,
      });
    }
  }

  private async ensureSalesManagerExists(salesManagerId: string, client?: PoolClient) {
    const result = client
      ? await client.query<{ id: string }>(
          `SELECT id FROM sales_managers WHERE id = $1 LIMIT 1`,
          [salesManagerId],
        )
      : await this.databaseService.query<{ id: string }>(
          `SELECT id FROM sales_managers WHERE id = $1 LIMIT 1`,
          [salesManagerId],
        );

    if (result.rows.length === 0) {
      throw new NotFoundException({
        code: "SALES_MANAGER_NOT_FOUND",
        salesManagerId,
      });
    }
  }

  private async resolveSpecialistUserId(client: PoolClient, specialistId: string) {
    const result = await client.query<{ user_id: string }>(
      `
        SELECT user_id
        FROM specialists
        WHERE id = $1
        LIMIT 1
      `,
      [specialistId],
    );

    return result.rows[0]?.user_id ?? null;
  }

  private async getAssignmentById(
    orderId: string,
    assignmentId: string,
  ): Promise<OrderAssignmentSummary> {
    const result = await this.databaseService.query<OrderAssignmentRow>(
      `
        SELECT
          id,
          order_id,
          specialist_id,
          sales_manager_id,
          assignment_type,
          status,
          priority,
          assigned_at,
          respond_by_at,
          accepted_at,
          rejected_at,
          missed_at,
          refusal_reason,
          refusal_comment
        FROM order_assignments
        WHERE order_id = $1 AND id = $2
        LIMIT 1
      `,
      [orderId, assignmentId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "ASSIGNMENT_NOT_FOUND",
        orderId,
        assignmentId,
      });
    }

    return this.mapAssignmentRow(row);
  }

  private async requireAssignment(client: PoolClient, orderId: string, assignmentId: string) {
    const result = await client.query<OrderAssignmentRow>(
      `
        SELECT
          id,
          order_id,
          specialist_id,
          sales_manager_id,
          assignment_type,
          status,
          priority,
          assigned_at,
          respond_by_at,
          accepted_at,
          rejected_at,
          missed_at,
          refusal_reason,
          refusal_comment
        FROM order_assignments
        WHERE order_id = $1 AND id = $2
        LIMIT 1
      `,
      [orderId, assignmentId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "ASSIGNMENT_NOT_FOUND",
        orderId,
        assignmentId,
      });
    }

    return row;
  }

  private assertAssignmentStatus(
    currentStatus: OrderAssignmentSummary["status"],
    allowed: OrderAssignmentSummary["status"][],
    action: string,
  ) {
    if (!allowed.includes(currentStatus)) {
      throw new BadRequestException({
        code: "ASSIGNMENT_INVALID_STATUS",
        action,
        currentStatus,
        allowed,
      });
    }
  }

  private async createAssignmentTx(
    client: PoolClient,
    orderId: string,
    request: CreateAssignmentRequest,
  ) {
    const assignmentId = randomUUID();
    await client.query(
      `
        INSERT INTO order_assignments (
          id,
          order_id,
          specialist_id,
          sales_manager_id,
          assignment_type,
          status,
          priority,
          respond_by_at
        ) VALUES (
          $1, $2, $3, $4, $5::assignment_type, 'new'::assignment_status, $6, $7
        )
      `,
      [
        assignmentId,
        orderId,
        request.specialistId ?? null,
        request.salesManagerId ?? null,
        request.assignmentType,
        request.priority ?? 0,
        request.respondByAt ? new Date(request.respondByAt).toISOString() : null,
      ],
    );

    return this.getAssignmentById(orderId, assignmentId);
  }

  private async loadOrderCompletionContext(
    client: PoolClient,
    orderId: string,
    specialistId: string,
  ) {
    const result = await client.query<OrderCompletionContextRow>(
      `
        SELECT
          orders.order_number,
          orders.full_address,
          orders.street_visible_to_specialist,
          client_user.full_name AS client_name,
          specialist_user.full_name AS specialist_name,
          specialist_user.id AS specialist_user_id
        FROM orders
        INNER JOIN users AS client_user ON client_user.id = orders.client_id
        INNER JOIN specialists ON specialists.id = $2
        INNER JOIN users AS specialist_user ON specialist_user.id = specialists.user_id
        WHERE orders.id = $1
        LIMIT 1
      `,
      [orderId, specialistId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "ORDER_COMPLETION_CONTEXT_NOT_FOUND",
        orderId,
        specialistId,
      });
    }

    return row;
  }

  private async insertSystemMessage(orderId: string, body: string) {
    const messageId = randomUUID();
    await this.databaseService.query(
      `
        INSERT INTO order_messages (
          id,
          order_id,
          author_role,
          message_type,
          body
        ) VALUES ($1, $2, 'system'::author_role, 'system'::message_type, $3)
      `,
      [messageId, orderId, body],
    );

    this.chatSocketService.emitSystemMessage(orderId, {
      id: messageId,
      orderId,
      authorUserId: null,
      authorRole: "system",
      messageType: "system",
      body,
      createdAt: new Date().toISOString(),
    });
  }

  private async insertSystemMessageTx(client: PoolClient, orderId: string, body: string) {
    const messageId = randomUUID();
    await client.query(
      `
        INSERT INTO order_messages (
          id,
          order_id,
          author_role,
          message_type,
          body
        ) VALUES ($1, $2, 'system'::author_role, 'system'::message_type, $3)
      `,
      [messageId, orderId, body],
    );

    this.chatSocketService.emitSystemMessage(orderId, {
      id: messageId,
      orderId,
      authorUserId: null,
      authorRole: "system",
      messageType: "system",
      body,
      createdAt: new Date().toISOString(),
    });
  }

  private createOrderNumber() {
    const timestamp = Date.now().toString();
    return `ECO-${timestamp.slice(-10)}`;
  }

  private mapOrderRow(row: OrderRow): OrderSummary {
    return {
      id: row.id,
      orderNumber: row.order_number,
      clientId: row.client_id,
      clientName: row.client_name,
      categoryId: row.category_id,
      cityId: row.city_id,
      sourceChannel: row.source_channel,
      status: row.status,
      title: row.title,
      description: row.description,
      streetVisibleToSpecialist: row.street_visible_to_specialist,
      fullAddress: row.full_address,
      preferredVisitAt: row.preferred_visit_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      currentSpecialistId: row.current_specialist_id,
      bonusReward: Number(row.bonus_reward ?? 0),
    };
  }

  private mapAssignmentRow(row: OrderAssignmentRow): OrderAssignmentSummary {
    return {
      id: row.id,
      orderId: row.order_id,
      specialistId: row.specialist_id,
      salesManagerId: row.sales_manager_id,
      assignmentType: row.assignment_type,
      status: row.status,
      priority: row.priority,
      assignedAt: row.assigned_at.toISOString(),
      respondByAt: row.respond_by_at?.toISOString() ?? null,
      acceptedAt: row.accepted_at?.toISOString() ?? null,
      rejectedAt: row.rejected_at?.toISOString() ?? null,
      missedAt: row.missed_at?.toISOString() ?? null,
      refusalReason: row.refusal_reason,
      refusalComment: row.refusal_comment,
    };
  }

  private mapReviewRow(row: OrderReviewRow): OrderReviewSummary {
    return {
      id: row.id,
      orderId: row.order_id,
      clientId: row.client_id,
      specialistId: row.specialist_id,
      rating: row.rating,
      comment: row.comment,
      createdAt: row.created_at.toISOString(),
    };
  }

  private mapAttachmentRow(row: OrderAttachmentRow): OrderAttachmentSummary {
    return {
      id: row.id,
      orderId: row.order_id,
      messageId: row.message_id,
      uploadedByUserId: row.uploaded_by_user_id,
      fileType: row.file_type,
      storageBucket: row.storage_bucket,
      storageKey: row.storage_key,
      originalName: row.original_name,
      mimeType: row.mime_type,
      createdAt: row.created_at.toISOString(),
    };
  }
}

type OrderRow = {
  id: string;
  order_number: string;
  client_id: string;
  client_name: string | null;
  category_id: string;
  city_id: string | null;
  source_channel: OrderIntakeRequest["channel"];
  status: OrderSummary["status"];
  title: string;
  description: string;
  street_visible_to_specialist: string | null;
  full_address: string | null;
  preferred_visit_at: Date | null;
  bonus_reward: string | number | null;
  created_at: Date;
  updated_at: Date;
  current_specialist_id: string | null;
};

type OrderAssignmentRow = {
  id: string;
  order_id: string;
  specialist_id: string | null;
  sales_manager_id: string | null;
  assignment_type: OrderAssignmentSummary["assignmentType"];
  status: OrderAssignmentSummary["status"];
  priority: number;
  assigned_at: Date;
  respond_by_at: Date | null;
  accepted_at: Date | null;
  rejected_at: Date | null;
  missed_at: Date | null;
  refusal_reason: string | null;
  refusal_comment: string | null;
};

type OrderCompletionContextRow = {
  order_number: string;
  full_address: string | null;
  street_visible_to_specialist: string | null;
  client_name: string;
  specialist_name: string;
  specialist_user_id: string;
};

type OrderDocumentRow = {
  id: string;
  order_id: string;
  document_type: OrderDocumentSummary["documentType"];
  storage_bucket: string;
  storage_key: string;
  created_by_user_id: string | null;
  created_at: Date;
};

type OrderMessageRow = {
  id: string;
  order_id: string;
  author_user_id: string | null;
  author_role: OrderMessageSummary["authorRole"];
  message_type: OrderMessageSummary["messageType"];
  body: string;
  created_at: Date;
};

type OrderCallRow = {
  id: string;
  order_id: string | null;
  specialist_id: string | null;
  client_id: string | null;
  provider: string;
  provider_call_id: string | null;
  direction: OrderCallSummary["direction"];
  status: OrderCallSummary["status"];
  masked_number: string | null;
  recording_url: string | null;
  started_at: Date | null;
  ended_at: Date | null;
  duration_seconds: number | null;
  transcript_text: string | null;
  summary_text: string | null;
  extracted_address: string | null;
  extracted_task: string | null;
  extracted_notes: string | null;
};

type OrderReviewRow = {
  id: string;
  order_id: string;
  client_id: string;
  specialist_id: string;
  rating: number;
  comment: string | null;
  created_at: Date;
};

type OrderAttachmentRow = {
  id: string;
  order_id: string | null;
  message_id: string | null;
  uploaded_by_user_id: string | null;
  file_type: OrderAttachmentSummary["fileType"];
  storage_bucket: string;
  storage_key: string;
  original_name: string;
  mime_type: string;
  created_at: Date;
};
