import { Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AuditService } from "../audit/audit.service";
import { DatabaseService } from "../database/database.service";
import { DocumentsService } from "../documents/documents.service";
import { JobsService } from "../jobs/jobs.service";
import { OrdersService } from "../orders/orders.service";
import type {
  ManagementCitySummary,
  QualityControlActionResult,
  QualityControlCancelRequest,
  QualityControlOrderSummary,
  QualityControlReassignRequest,
  QualityControlReturnRequest,
  SpecialistApprovalPatch,
  SpecialistDocumentCreateRequest,
  SpecialistDocumentUploadRequest,
  SpecialistDocumentSummary,
  SpecialistWhitelistCreateRequest,
  SpecialistWhitelistSummary,
  SpecialistManagementSummary,
  SpecialistPaymentCreateRequest,
  SpecialistPaymentSummary,
} from "./management.types";

@Injectable()
export class ManagementService {
  constructor(
    private readonly auditService: AuditService,
    private readonly databaseService: DatabaseService,
    private readonly documentsService: DocumentsService,
    private readonly jobsService: JobsService,
    private readonly ordersService: OrdersService,
  ) {}

  async listCities(): Promise<ManagementCitySummary[]> {
    const result = await this.databaseService.query<CityRow>(
      `
        SELECT
          id::text AS id,
          name,
          country_code,
          timezone,
          is_active
        FROM cities
        ORDER BY is_active DESC, name ASC
      `,
    );

    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      countryCode: row.country_code,
      timezone: row.timezone,
      isActive: row.is_active,
    }));
  }

  async listSpecialists(): Promise<SpecialistManagementSummary[]> {
    const specialists = await this.databaseService.query<SpecialistRow>(
      `
        SELECT
          specialists.id AS specialist_id,
          users.id AS user_id,
          users.full_name,
          users.phone,
          users.city_id::text AS city_id,
          cities.name AS city_name,
          specialists.description,
          specialists.rating,
          specialists.is_approved,
          specialists.is_on_test_period,
          specialists.test_period_end_at,
          specialists.last_seen_at
        FROM specialists
        INNER JOIN users ON users.id = specialists.user_id
        LEFT JOIN cities ON cities.id = users.city_id
        ORDER BY users.full_name ASC
      `,
    );

    return Promise.all(
      specialists.rows.map(async (row) => ({
        specialistId: row.specialist_id,
        userId: row.user_id,
        fullName: row.full_name,
        phone: row.phone,
        cityId: row.city_id,
        cityName: row.city_name,
        description: row.description,
        rating: Number(row.rating),
        isApproved: row.is_approved,
        isOnTestPeriod: row.is_on_test_period,
        testPeriodEndAt: row.test_period_end_at?.toISOString() ?? null,
        lastSeenAt: row.last_seen_at?.toISOString() ?? null,
        categories: await this.listSpecialistCategories(row.specialist_id),
      })),
    );
  }

  async getSpecialist(specialistId: string): Promise<SpecialistManagementSummary> {
    const all = await this.listSpecialists();
    const matched = all.find((item) => item.specialistId === specialistId);

    if (!matched) {
      throw new NotFoundException({
        code: "SPECIALIST_NOT_FOUND",
        specialistId,
      });
    }

    return matched;
  }

  async listSpecialistWhitelist(): Promise<SpecialistWhitelistSummary[]> {
    const result = await this.databaseService.query<WhitelistRow>(
      `
        SELECT
          specialist_phone_whitelist.id,
          specialist_phone_whitelist.phone,
          specialist_phone_whitelist.city_id::text AS city_id,
          cities.name AS city_name,
          specialist_phone_whitelist.added_by_manager_id,
          sales_managers.user_id::text AS added_by_manager_user_id,
          manager_users.full_name AS added_by_manager_name,
          manager_users.phone AS added_by_manager_phone,
          specialist_phone_whitelist.note,
          specialist_phone_whitelist.is_active,
          specialist_phone_whitelist.created_at
        FROM specialist_phone_whitelist
        INNER JOIN sales_managers
          ON sales_managers.id = specialist_phone_whitelist.added_by_manager_id
        INNER JOIN users AS manager_users
          ON manager_users.id = sales_managers.user_id
        LEFT JOIN cities ON cities.id = specialist_phone_whitelist.city_id
        ORDER BY specialist_phone_whitelist.created_at DESC
      `,
    );

    return Promise.all(
      result.rows.map(async (row) => ({
        id: row.id,
        phone: row.phone,
        cityId: row.city_id,
        cityName: row.city_name,
        addedByManagerId: row.added_by_manager_id,
        addedByManagerUserId: row.added_by_manager_user_id,
        addedByManagerName: row.added_by_manager_name,
        addedByManagerPhone: row.added_by_manager_phone,
        note: row.note,
        isActive: row.is_active,
        createdAt: row.created_at.toISOString(),
        categories: await this.listWhitelistCategories(row.id),
      })),
    );
  }

  async createSpecialistWhitelistEntry(
    actorUserId: string,
    actorRole: "sales_manager" | "admin" | null,
    input: SpecialistWhitelistCreateRequest,
  ): Promise<SpecialistWhitelistSummary> {
    const salesManagerId = await this.resolveSalesManagerId(actorUserId);
    const phone = normalizePhone(input.phone);
    const entryId = randomUUID();

    const existing = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM specialist_phone_whitelist
        WHERE phone = $1
        LIMIT 1
      `,
      [phone],
    );

    if (existing.rows[0]) {
      throw new NotFoundException({
        code: "SPECIALIST_WHITELIST_PHONE_ALREADY_EXISTS",
        phone,
      });
    }

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          INSERT INTO specialist_phone_whitelist (
            id,
            phone,
            city_id,
            added_by_manager_id,
            note,
            is_active
          )
          VALUES ($1, $2, $3, $4, $5, TRUE)
        `,
        [entryId, phone, input.cityId ?? null, salesManagerId, input.note?.trim() ?? null],
      );

      for (const category of input.categories) {
        await client.query(
          `
            INSERT INTO specialist_phone_whitelist_categories (
              id,
              whitelist_id,
              category_id,
              monthly_fee_amount,
              lead_share_percent,
              call_share_percent,
              is_test_period,
              test_period_end_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz)
          `,
          [
            randomUUID(),
            entryId,
            category.categoryId,
            category.monthlyFeeAmount ?? 0,
            category.leadSharePercent ?? 0,
            category.callSharePercent ?? 0,
            category.isTestPeriod ?? false,
            category.testPeriodEndAt ?? null,
          ],
        );
      }
    });

    await this.auditService.createLog({
      actorUserId,
      actorRole,
      action: "specialist_whitelist.created",
      entityType: "specialist_phone_whitelist",
      entityId: entryId,
      metadata: {
        phone,
        cityId: input.cityId ?? null,
        categories: input.categories,
      },
    });

    const created = (await this.listSpecialistWhitelist()).find((item) => item.id === entryId);
    if (!created) {
      throw new NotFoundException({
        code: "SPECIALIST_WHITELIST_NOT_FOUND",
        entryId,
      });
    }

    return created;
  }

  async deactivateSpecialistWhitelistEntry(
    entryId: string,
    actorUserId?: string | null,
    actorRole?: "sales_manager" | "admin" | null,
  ): Promise<SpecialistWhitelistSummary> {
    const result = await this.databaseService.query<{ id: string }>(
      `
        UPDATE specialist_phone_whitelist
        SET is_active = FALSE
        WHERE id = $1
        RETURNING id
      `,
      [entryId],
    );

    if (!result.rows[0]) {
      throw new NotFoundException({
        code: "SPECIALIST_WHITELIST_NOT_FOUND",
        entryId,
      });
    }

    await this.auditService.createLog({
      actorUserId: actorUserId ?? null,
      actorRole: actorRole ?? null,
      action: "specialist_whitelist.deactivated",
      entityType: "specialist_phone_whitelist",
      entityId: entryId,
      metadata: {},
    });

    const updated = (await this.listSpecialistWhitelist()).find((item) => item.id === entryId);
    if (!updated) {
      throw new NotFoundException({
        code: "SPECIALIST_WHITELIST_NOT_FOUND",
        entryId,
      });
    }

    return updated;
  }

  async updateSpecialistApproval(
    specialistId: string,
    patch: SpecialistApprovalPatch,
    actorUserId?: string | null,
    actorRole?: "sales_manager" | "admin" | null,
  ): Promise<SpecialistManagementSummary> {
    const result = await this.databaseService.query<{ id: string }>(
      `SELECT id FROM specialists WHERE id = $1 LIMIT 1`,
      [specialistId],
    );

    if (result.rows.length === 0) {
      throw new NotFoundException({
        code: "SPECIALIST_NOT_FOUND",
        specialistId,
      });
    }

    await this.databaseService.query(
      `
        UPDATE specialists
        SET
          is_approved = COALESCE($2, is_approved),
          is_on_test_period = COALESCE($3, is_on_test_period),
          test_period_end_at = CASE
            WHEN $4::timestamptz IS NOT NULL THEN $4::timestamptz
            ELSE test_period_end_at
          END,
          updated_at = NOW()
        WHERE id = $1
      `,
      [
        specialistId,
        patch.isApproved ?? null,
        patch.isOnTestPeriod ?? null,
        patch.testPeriodEndAt ?? null,
      ],
    );

    const specialist = await this.getSpecialist(specialistId);
    await this.auditService.createLog({
      actorUserId: actorUserId ?? null,
      actorRole: actorRole ?? null,
      action: "specialist.approval.updated",
      entityType: "specialist",
      entityId: specialistId,
      metadata: {
        isApproved: specialist.isApproved,
        isOnTestPeriod: specialist.isOnTestPeriod,
        testPeriodEndAt: specialist.testPeriodEndAt,
      },
    });

    return specialist;
  }

  async listSpecialistDocuments(specialistId: string): Promise<SpecialistDocumentSummary[]> {
    await this.ensureSpecialistExists(specialistId);

    const result = await this.databaseService.query<SpecialistDocumentRow>(
      `
        SELECT
          id,
          specialist_id,
          document_type,
          storage_bucket,
          storage_key,
          uploaded_by_manager_id,
          created_at
        FROM specialist_documents
        WHERE specialist_id = $1
        ORDER BY created_at DESC
      `,
      [specialistId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      specialistId: row.specialist_id,
      documentType: row.document_type,
      storageBucket: row.storage_bucket,
      storageKey: row.storage_key,
      uploadedByManagerId: row.uploaded_by_manager_id,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async createSpecialistDocument(
    specialistId: string,
    salesManagerUserId: string,
    actorRole: "sales_manager" | "admin" | null,
    input: SpecialistDocumentCreateRequest,
  ): Promise<SpecialistDocumentSummary> {
    await this.ensureSpecialistExists(specialistId);
    const salesManagerId = await this.resolveSalesManagerId(salesManagerUserId);
    const documentId = randomUUID();

    await this.databaseService.query(
      `
        INSERT INTO specialist_documents (
          id,
          specialist_id,
          document_type,
          storage_bucket,
          storage_key,
          uploaded_by_manager_id
        ) VALUES ($1, $2, $3::document_type, $4, $5, $6)
      `,
      [
        documentId,
        specialistId,
        input.documentType,
        input.storageBucket,
        input.storageKey,
        salesManagerId,
      ],
    );

    const documents = await this.listSpecialistDocuments(specialistId);
    const matched = documents.find((item) => item.id === documentId);
    if (!matched) {
      throw new NotFoundException({
        code: "SPECIALIST_DOCUMENT_NOT_FOUND",
        specialistId,
        documentId,
      });
    }

    await this.auditService.createLog({
      actorUserId: salesManagerUserId,
      actorRole,
      action: "specialist.document.created",
      entityType: "specialist_document",
      entityId: documentId,
      metadata: {
        specialistId,
        documentType: input.documentType,
      },
    });

    return matched;
  }

  async uploadSpecialistDocument(
    specialistId: string,
    salesManagerUserId: string,
    actorRole: "sales_manager" | "admin" | null,
    input: SpecialistDocumentUploadRequest,
  ): Promise<SpecialistDocumentSummary> {
    const uploaded = await this.documentsService.uploadSpecialistDocument(
      specialistId,
      input.fileName,
      {
        fileName: input.fileName,
        contentBase64: input.contentBase64,
        mimeType: input.mimeType,
      },
    );

    return this.createSpecialistDocument(specialistId, salesManagerUserId, actorRole, {
      documentType: input.documentType,
      storageBucket: uploaded.storageBucket,
      storageKey: uploaded.storageKey,
    });
  }

  async getSpecialistDocumentDownload(
    specialistId: string,
    documentId: string,
  ): Promise<{ id: string; downloadUrl: string; storageBucket: string; storageKey: string }> {
    await this.ensureSpecialistExists(specialistId);

    const result = await this.databaseService.query<SpecialistDocumentRow>(
      `
        SELECT
          id,
          specialist_id,
          document_type,
          storage_bucket,
          storage_key,
          uploaded_by_manager_id,
          created_at
        FROM specialist_documents
        WHERE specialist_id = $1 AND id = $2
        LIMIT 1
      `,
      [specialistId, documentId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "SPECIALIST_DOCUMENT_NOT_FOUND",
        specialistId,
        documentId,
      });
    }

    const download = await this.documentsService.getDownloadUrl(
      row.storage_bucket,
      row.storage_key,
    );

    return {
      id: row.id,
      downloadUrl: download.downloadUrl,
      storageBucket: row.storage_bucket,
      storageKey: row.storage_key,
    };
  }

  async listSpecialistPayments(specialistId: string): Promise<SpecialistPaymentSummary[]> {
    await this.ensureSpecialistExists(specialistId);

    const result = await this.databaseService.query<SpecialistPaymentRow>(
      `
        SELECT
          id,
          specialist_id,
          category_id,
          sales_manager_id,
          site_label,
          amount,
          cashbox_label,
          paid_at,
          period_start_at,
          period_end_at,
          created_at
        FROM specialist_payments
        WHERE specialist_id = $1
        ORDER BY paid_at DESC, created_at DESC
      `,
      [specialistId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      specialistId: row.specialist_id,
      categoryId: row.category_id,
      salesManagerId: row.sales_manager_id,
      siteLabel: row.site_label,
      amount: Number(row.amount),
      cashboxLabel: row.cashbox_label,
      paidAt: row.paid_at.toISOString(),
      periodStartAt: row.period_start_at?.toISOString() ?? null,
      periodEndAt: row.period_end_at?.toISOString() ?? null,
      createdAt: row.created_at.toISOString(),
    }));
  }

  async createSpecialistPayment(
    specialistId: string,
    salesManagerUserId: string,
    actorRole: "sales_manager" | "admin" | null,
    input: SpecialistPaymentCreateRequest,
  ): Promise<SpecialistPaymentSummary> {
    await this.ensureSpecialistExists(specialistId);
    const salesManagerId = await this.resolveSalesManagerId(salesManagerUserId);
    const paymentId = randomUUID();

    await this.databaseService.query(
      `
        INSERT INTO specialist_payments (
          id,
          specialist_id,
          category_id,
          sales_manager_id,
          site_label,
          amount,
          cashbox_label,
          paid_at,
          period_start_at,
          period_end_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::timestamptz
        )
      `,
      [
        paymentId,
        specialistId,
        input.categoryId,
        salesManagerId,
        input.siteLabel ?? null,
        input.amount,
        input.cashboxLabel ?? null,
        input.paidAt,
        input.periodStartAt ?? null,
        input.periodEndAt ?? null,
      ],
    );

    const payments = await this.listSpecialistPayments(specialistId);
    const matched = payments.find((item) => item.id === paymentId);
    if (!matched) {
      throw new NotFoundException({
        code: "SPECIALIST_PAYMENT_NOT_FOUND",
        specialistId,
        paymentId,
      });
    }

    if (matched.periodEndAt) {
      const reminderAt = new Date(new Date(matched.periodEndAt).getTime() - 3 * 24 * 60 * 60 * 1000);
      await this.jobsService.schedulePaymentReminder(
        specialistId,
        (await this.getSpecialist(specialistId)).userId,
        matched.amount,
        matched.categoryId,
        reminderAt,
      );
    }

    await this.auditService.createLog({
      actorUserId: salesManagerUserId,
      actorRole,
      action: "specialist.payment.created",
      entityType: "specialist_payment",
      entityId: paymentId,
      metadata: {
        specialistId,
        categoryId: input.categoryId,
        amount: input.amount,
        paidAt: input.paidAt,
        periodStartAt: input.periodStartAt ?? null,
        periodEndAt: input.periodEndAt ?? null,
      },
    });

    return matched;
  }

  async listQualityControlOrders(): Promise<QualityControlOrderSummary[]> {
    const result = await this.databaseService.query<QualityControlOrderRow>(
      `
        SELECT
          orders.id,
          orders.order_number,
          orders.status,
          orders.title,
          orders.description,
          orders.category_id,
          orders.source_channel,
          orders.created_at,
          orders.updated_at,
          orders.current_specialist_id,
          last_assignment.status AS last_assignment_status,
          last_assignment.refusal_reason AS last_refusal_reason
        FROM orders
        LEFT JOIN LATERAL (
          SELECT
            order_assignments.status,
            order_assignments.refusal_reason
          FROM order_assignments
          WHERE order_assignments.order_id = orders.id
          ORDER BY order_assignments.assigned_at DESC
          LIMIT 1
        ) AS last_assignment ON TRUE
        WHERE orders.status IN ('missed', 'refusal', 'canceled')
        ORDER BY orders.updated_at DESC
      `,
    );

    return result.rows.map((row) => ({
      orderId: row.id,
      orderNumber: row.order_number,
      status: row.status,
      title: row.title,
      description: row.description,
      categoryId: row.category_id,
      sourceChannel: row.source_channel,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      currentSpecialistId: row.current_specialist_id,
      lastAssignmentStatus: row.last_assignment_status,
      lastRefusalReason: row.last_refusal_reason,
    }));
  }

  async returnQualityControlOrderToQueue(
    orderId: string,
    actorUserId?: string | null,
    actorRole?: "quality_control" | "admin" | null,
    input?: QualityControlReturnRequest,
  ): Promise<QualityControlActionResult> {
    const order = await this.requireQualityControlOrder(orderId);

    await this.databaseService.query(
      `
        UPDATE orders
        SET
          status = 'new'::order_status,
          current_specialist_id = NULL,
          cancelled_at = NULL,
          updated_at = NOW()
        WHERE id = $1
      `,
      [orderId],
    );

    await this.insertQualityControlMessage(
      orderId,
      actorUserId ?? null,
      actorRole ?? "quality_control",
      input?.comment?.trim() || "QC returned the order back to the active queue.",
    );

    await this.auditService.createLog({
      actorUserId: actorUserId ?? null,
      actorRole: actorRole ?? null,
      action: "quality_control.order.returned_to_queue",
      entityType: "order",
      entityId: orderId,
      metadata: {
        previousStatus: order.status,
        comment: input?.comment ?? null,
      },
    });

    const refreshed = await this.loadOrderStatus(orderId);
    return {
      orderId,
      status: refreshed.status,
      message: "Order returned to queue",
      updatedAt: refreshed.updatedAt,
    };
  }

  async cancelQualityControlOrder(
    orderId: string,
    actorUserId?: string | null,
    actorRole?: "quality_control" | "admin" | null,
    input?: QualityControlCancelRequest,
  ): Promise<QualityControlActionResult> {
    const order = await this.requireQualityControlOrder(orderId);

    await this.databaseService.query(
      `
        UPDATE orders
        SET
          status = 'canceled'::order_status,
          current_specialist_id = NULL,
          cancelled_at = NOW(),
          updated_at = NOW()
        WHERE id = $1
      `,
      [orderId],
    );

    await this.insertQualityControlMessage(
      orderId,
      actorUserId ?? null,
      actorRole ?? "quality_control",
      `QC canceled the order. Reason: ${input?.reason ?? ""}`.trim(),
    );

    await this.auditService.createLog({
      actorUserId: actorUserId ?? null,
      actorRole: actorRole ?? null,
      action: "quality_control.order.canceled",
      entityType: "order",
      entityId: orderId,
      metadata: {
        previousStatus: order.status,
        reason: input?.reason ?? null,
      },
    });

    const refreshed = await this.loadOrderStatus(orderId);
    return {
      orderId,
      status: refreshed.status,
      message: "Order canceled",
      updatedAt: refreshed.updatedAt,
    };
  }

  async reassignQualityControlOrder(
    orderId: string,
    actorUserId?: string | null,
    actorRole?: "quality_control" | "admin" | null,
    input?: QualityControlReassignRequest,
  ): Promise<QualityControlActionResult> {
    const order = await this.requireQualityControlOrder(orderId);

    await this.databaseService.query(
      `
        UPDATE orders
        SET
          status = 'new'::order_status,
          current_specialist_id = NULL,
          cancelled_at = NULL,
          updated_at = NOW()
        WHERE id = $1
      `,
      [orderId],
    );

    await this.insertQualityControlMessage(
      orderId,
      actorUserId ?? null,
      actorRole ?? "quality_control",
      input?.comment?.trim() || `QC reassigned the order to specialist ${input?.specialistId ?? ""}`.trim(),
    );

    const assignment = await this.ordersService.createAssignment(orderId, {
      specialistId: input?.specialistId ?? "",
      assignmentType: "reassignment",
      priority: input?.priority,
    });

    await this.auditService.createLog({
      actorUserId: actorUserId ?? null,
      actorRole: actorRole ?? null,
      action: "quality_control.order.reassigned",
      entityType: "order",
      entityId: orderId,
      metadata: {
        previousStatus: order.status,
        specialistId: input?.specialistId ?? null,
        comment: input?.comment ?? null,
        assignmentId: assignment.id,
      },
    });

    const refreshed = await this.loadOrderStatus(orderId);
    return {
      orderId,
      status: refreshed.status,
      message: "Order reassigned",
      updatedAt: refreshed.updatedAt,
      assignmentId: assignment.id,
      specialistId: assignment.specialistId ?? undefined,
    };
  }

  private async listSpecialistCategories(specialistId: string) {
    const result = await this.databaseService.query<SpecialistCategoryRow>(
      `
        SELECT
          specialist_categories.id,
          specialist_categories.category_id,
          categories.name AS category_name,
          categories.slug AS category_slug,
          specialist_categories.monthly_fee_amount,
          specialist_categories.lead_share_percent,
          specialist_categories.call_share_percent,
          specialist_categories.is_active,
          specialist_categories.approved_at
        FROM specialist_categories
        INNER JOIN categories ON categories.id = specialist_categories.category_id
        WHERE specialist_categories.specialist_id = $1
        ORDER BY categories.name ASC
      `,
      [specialistId],
    );

    return result.rows.map((row) => ({
      specialistCategoryId: row.id,
      categoryId: row.category_id,
      categoryName: row.category_name,
      categorySlug: row.category_slug,
      monthlyFeeAmount: Number(row.monthly_fee_amount),
      leadSharePercent: Number(row.lead_share_percent),
      callSharePercent: Number(row.call_share_percent),
      isActive: row.is_active,
      approvedAt: row.approved_at?.toISOString() ?? null,
    }));
  }

  private async listWhitelistCategories(whitelistId: string) {
    const result = await this.databaseService.query<WhitelistCategoryRow>(
      `
        SELECT
          specialist_phone_whitelist_categories.id,
          specialist_phone_whitelist_categories.category_id,
          categories.name AS category_name,
          specialist_phone_whitelist_categories.monthly_fee_amount,
          specialist_phone_whitelist_categories.lead_share_percent,
          specialist_phone_whitelist_categories.call_share_percent,
          specialist_phone_whitelist_categories.is_test_period,
          specialist_phone_whitelist_categories.test_period_end_at
        FROM specialist_phone_whitelist_categories
        INNER JOIN categories
          ON categories.id = specialist_phone_whitelist_categories.category_id
        WHERE specialist_phone_whitelist_categories.whitelist_id = $1
        ORDER BY categories.name ASC
      `,
      [whitelistId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      categoryId: row.category_id,
      categoryName: row.category_name,
      monthlyFeeAmount: Number(row.monthly_fee_amount),
      leadSharePercent: Number(row.lead_share_percent),
      callSharePercent: Number(row.call_share_percent),
      isTestPeriod: row.is_test_period,
      testPeriodEndAt: row.test_period_end_at?.toISOString() ?? null,
    }));
  }

  private async ensureSpecialistExists(specialistId: string) {
    const result = await this.databaseService.query<{ id: string }>(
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

  private async resolveSalesManagerId(userId: string) {
    const result = await this.databaseService.query<{ id: string }>(
      `SELECT id FROM sales_managers WHERE user_id = $1 LIMIT 1`,
      [userId],
    );

    const managerId = result.rows[0]?.id;
    if (!managerId) {
      throw new NotFoundException({
        code: "SALES_MANAGER_NOT_FOUND",
        userId,
      });
    }

    return managerId;
  }

  private async requireQualityControlOrder(orderId: string) {
    const result = await this.databaseService.query<{
      id: string;
      status: "missed" | "refusal" | "canceled";
    }>(
      `
        SELECT id, status
        FROM orders
        WHERE id = $1
          AND status IN ('missed', 'refusal', 'canceled')
        LIMIT 1
      `,
      [orderId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "QUALITY_CONTROL_ORDER_NOT_FOUND",
        orderId,
      });
    }

    return row;
  }

  private async loadOrderStatus(orderId: string) {
    const result = await this.databaseService.query<{
      status: "new" | "canceled";
      updated_at: Date;
    }>(
      `
        SELECT status, updated_at
        FROM orders
        WHERE id = $1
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

    return {
      status: row.status,
      updatedAt: row.updated_at.toISOString(),
    };
  }

  private async insertQualityControlMessage(
    orderId: string,
    actorUserId: string | null,
    actorRole: "quality_control" | "admin",
    body: string,
  ) {
    await this.databaseService.query(
      `
        INSERT INTO order_messages (
          id,
          order_id,
          author_user_id,
          author_role,
          message_type,
          body
        ) VALUES ($1, $2, $3, $4::author_role, 'system'::message_type, $5)
      `,
      [randomUUID(), orderId, actorUserId, actorRole, body],
    );
  }
}

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return `+${digits}`;
}

type SpecialistRow = {
  specialist_id: string;
  user_id: string;
  full_name: string;
  phone: string;
  city_id: string | null;
  city_name: string | null;
  description: string | null;
  rating: string | number;
  is_approved: boolean;
  is_on_test_period: boolean;
  test_period_end_at: Date | null;
  last_seen_at: Date | null;
};

type CityRow = {
  id: string;
  name: string;
  country_code: string;
  timezone: string;
  is_active: boolean;
};

type SpecialistCategoryRow = {
  id: string;
  category_id: string;
  category_name: string;
  category_slug: string;
  monthly_fee_amount: string | number;
  lead_share_percent: string | number;
  call_share_percent: string | number;
  is_active: boolean;
  approved_at: Date | null;
};

type SpecialistDocumentRow = {
  id: string;
  specialist_id: string;
  document_type: string;
  storage_bucket: string;
  storage_key: string;
  uploaded_by_manager_id: string | null;
  created_at: Date;
};

type SpecialistPaymentRow = {
  id: string;
  specialist_id: string;
  category_id: string;
  sales_manager_id: string | null;
  site_label: string | null;
  amount: string | number;
  cashbox_label: string | null;
  paid_at: Date;
  period_start_at: Date | null;
  period_end_at: Date | null;
  created_at: Date;
};

type QualityControlOrderRow = {
  id: string;
  order_number: string;
  status: "missed" | "refusal" | "canceled";
  title: string;
  description: string;
  category_id: string;
  source_channel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
  created_at: Date;
  updated_at: Date;
  current_specialist_id: string | null;
  last_assignment_status: string | null;
  last_refusal_reason: string | null;
};

type WhitelistRow = {
  id: string;
  phone: string;
  city_id: string | null;
  city_name: string | null;
  added_by_manager_id: string;
  added_by_manager_user_id: string | null;
  added_by_manager_name: string | null;
  added_by_manager_phone: string | null;
  note: string | null;
  is_active: boolean;
  created_at: Date;
};

type WhitelistCategoryRow = {
  id: string;
  category_id: string;
  category_name: string;
  monthly_fee_amount: string | number;
  lead_share_percent: string | number;
  call_share_percent: string | number;
  is_test_period: boolean;
  test_period_end_at: Date | null;
};
