import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, randomInt, randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import { SmsService } from "../integrations/sms/sms.service";
import { MinioService } from "../storage/minio.service";
import type {
  ClientSelfProfile,
  ConfirmClientPhoneChangeRequest,
  RequestClientPhoneChangeRequest,
  SalesManagerSelfProfile,
  SpecialistSelfProfile,
  UpdateClientProfileRequest,
} from "./profile.types";

@Injectable()
export class ProfileService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly smsService: SmsService,
    private readonly minioService: MinioService,
  ) {}

  async getClientProfile(userId: string): Promise<ClientSelfProfile> {
    const result = await this.databaseService.query<ClientProfileRow>(
      `
        SELECT
          users.id AS user_id,
          users.full_name,
          users.phone,
          users.email,
          cities.name AS city_name,
          bonus_accounts.balance AS bonus_balance,
          (
            SELECT client_addresses.address_line
            FROM client_addresses
            WHERE client_addresses.client_id = users.id
            ORDER BY client_addresses.is_default DESC, client_addresses.created_at DESC
            LIMIT 1
          ) AS default_address,
          (
            SELECT COUNT(*)
            FROM orders
            WHERE orders.client_id = users.id
              AND orders.status IN ('new', 'in_progress', 'awaiting_confirmation')
          ) AS active_orders_count,
          (
            SELECT COUNT(*)
            FROM orders
            WHERE orders.client_id = users.id
              AND orders.status IN ('completed', 'canceled', 'missed', 'refusal')
          ) AS archived_orders_count
        FROM users
        LEFT JOIN cities ON cities.id = users.city_id
        LEFT JOIN bonus_accounts ON bonus_accounts.user_id = users.id
        WHERE users.id = $1
          AND users.role = 'client'::user_role
        LIMIT 1
      `,
      [userId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({ code: "CLIENT_PROFILE_NOT_FOUND", userId });
    }

    return {
      userId: row.user_id,
      fullName: row.full_name,
      phone: row.phone,
      email: row.email,
      cityName: row.city_name,
      defaultAddress: row.default_address,
      bonusBalance: Number(row.bonus_balance ?? 0),
      activeOrdersCount: Number(row.active_orders_count ?? 0),
      archivedOrdersCount: Number(row.archived_orders_count ?? 0),
    };
  }

  async updateClientProfile(
    userId: string,
    input: UpdateClientProfileRequest,
  ): Promise<ClientSelfProfile> {
    // ТЗ раздел 3.2 пункт 1: клиент может редактировать ФИО и контактные данные.
    const existing = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM users
        WHERE id = $1
          AND role = 'client'::user_role
        LIMIT 1
      `,
      [userId],
    );

    if (!existing.rows[0]) {
      throw new NotFoundException({ code: "CLIENT_PROFILE_NOT_FOUND", userId });
    }

    if (input.cityId !== undefined && input.cityId !== null) {
      await this.ensureCityExists(input.cityId, "CLIENT_PROFILE_CITY_NOT_FOUND");
    }

    await this.databaseService.withTransaction(async (client) => {
      if (
        input.fullName !== undefined ||
        input.email !== undefined ||
        input.cityId !== undefined
      ) {
        await client.query(
          `
            UPDATE users
            SET
              full_name = COALESCE($2, full_name),
              email = CASE
                WHEN $3::text IS NULL THEN email
                ELSE $3
              END,
              city_id = CASE
                WHEN $4::uuid IS NULL THEN city_id
                ELSE $4
              END,
              updated_at = NOW()
            WHERE id = $1
          `,
          [
            userId,
            input.fullName ?? null,
            input.email === undefined ? null : input.email,
            input.cityId === undefined ? null : input.cityId,
          ],
        );
      }

      if (input.defaultAddress !== undefined) {
        await client.query(
          `
            UPDATE client_addresses
            SET is_default = FALSE
            WHERE client_id = $1
          `,
          [userId],
        );

        if (input.defaultAddress !== null) {
          await client.query(
            `
              INSERT INTO client_addresses (
                id,
                client_id,
                city_id,
                address_line,
                is_default
              )
              VALUES (
                $1,
                $2,
                (
                  SELECT city_id
                  FROM users
                  WHERE id = $2
                  LIMIT 1
                ),
                $3,
                TRUE
              )
            `,
            [randomUUID(), userId, input.defaultAddress],
          );
        }
      }
    });

    return this.getClientProfile(userId);
  }

  async requestClientPhoneChange(
    userId: string,
    input: RequestClientPhoneChangeRequest,
  ) {
    // ТЗ раздел 3.2 пункт 4: смена номера телефона через подтверждение.
    const client = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM users
        WHERE id = $1
          AND role = 'client'::user_role
        LIMIT 1
      `,
      [userId],
    );

    if (!client.rows[0]) {
      throw new NotFoundException({ code: "CLIENT_PROFILE_NOT_FOUND", userId });
    }

    const newPhone = normalizePhone(input.newPhone);
    const duplicate = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM users
        WHERE phone = $1
          AND id <> $2
        LIMIT 1
      `,
      [newPhone, userId],
    );

    if (duplicate.rows[0]) {
      throw new BadRequestException({
        code: "CLIENT_PHONE_ALREADY_IN_USE",
        phone: newPhone,
      });
    }

    const code = String(randomInt(100000, 1000000));
    const codeHash = hashOtp(code);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.databaseService.query(
      `
        INSERT INTO auth_otp_codes (
          id,
          phone,
          role,
          code_hash,
          expires_at
        )
        VALUES ($1, $2, 'client'::user_role, $3, $4)
      `,
      [randomUUID(), newPhone, codeHash, expiresAt.toISOString()],
    );

    const delivery = await this.smsService.sendTextMessage({
      phone: newPhone,
      text: `ECO-SERVICE code: ${code}. Valid for 10 minutes.`,
    });

    return {
      phone: newPhone,
      expiresAt: expiresAt.toISOString(),
      ...delivery,
      ...(delivery.delivered ? {} : { testCode: code }),
    };
  }

  async confirmClientPhoneChange(
    userId: string,
    input: ConfirmClientPhoneChangeRequest,
  ): Promise<ClientSelfProfile> {
    // ТЗ раздел 3.2 пункт 4: номер меняется только после подтверждения кода.
    const newPhone = normalizePhone(input.newPhone);
    const codeHash = hashOtp(input.code);

    const otp = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM auth_otp_codes
        WHERE phone = $1
          AND role = 'client'::user_role
          AND code_hash = $2
          AND used_at IS NULL
          AND expires_at > NOW()
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [newPhone, codeHash],
    );

    if (!otp.rows[0]) {
      throw new UnauthorizedException("Неверный или истекший код.");
    }

    const duplicate = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM users
        WHERE phone = $1
          AND id <> $2
        LIMIT 1
      `,
      [newPhone, userId],
    );

    if (duplicate.rows[0]) {
      throw new BadRequestException({
        code: "CLIENT_PHONE_ALREADY_IN_USE",
        phone: newPhone,
      });
    }

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          UPDATE auth_otp_codes
          SET used_at = NOW()
          WHERE id = $1
        `,
        [otp.rows[0].id],
      );

      await client.query(
        `
          UPDATE users
          SET phone = $2, updated_at = NOW()
          WHERE id = $1
            AND role = 'client'::user_role
        `,
        [userId, newPhone],
      );
    });

    return this.getClientProfile(userId);
  }

  async getSpecialistProfile(userId: string): Promise<SpecialistSelfProfile> {
    const result = await this.databaseService.query<SpecialistProfileRow>(
      `
        SELECT
          specialists.id AS specialist_id,
          users.id AS user_id,
          users.full_name,
          users.phone,
          cities.name AS city_name,
          specialists.description,
          specialists.rating,
          specialists.is_approved,
          specialists.is_on_test_period,
          specialists.test_period_end_at,
          specialists.bonus_balance,
          (
            SELECT COUNT(*)
            FROM order_assignments
            WHERE order_assignments.specialist_id = specialists.id
              AND order_assignments.assigned_at >= NOW() - INTERVAL '30 days'
          ) AS leads_last_30_days,
          (
            SELECT COALESCE(SUM(order_completion_items.price_amount), 0)
            FROM order_completion_items
            INNER JOIN orders ON orders.id = order_completion_items.order_id
            WHERE orders.current_specialist_id = specialists.id
              AND orders.completed_at >= NOW() - INTERVAL '30 days'
          ) AS completed_revenue_last_30_days
        FROM specialists
        INNER JOIN users ON users.id = specialists.user_id
        LEFT JOIN cities ON cities.id = users.city_id
        WHERE users.id = $1
        LIMIT 1
      `,
      [userId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({ code: "SPECIALIST_PROFILE_NOT_FOUND", userId });
    }

    const categories = await this.databaseService.query<SpecialistCategoryRow>(
      `
        SELECT
          specialist_categories.id,
          specialist_categories.category_id,
          categories.name AS category_name,
          specialist_categories.monthly_fee_amount,
          specialist_categories.lead_share_percent,
          specialist_categories.call_share_percent,
          specialist_categories.is_active,
          payments.paid_at AS last_paid_at,
          payments.period_end_at AS payment_period_end_at
        FROM specialist_categories
        INNER JOIN categories ON categories.id = specialist_categories.category_id
        LEFT JOIN LATERAL (
          SELECT
            specialist_payments.paid_at,
            specialist_payments.period_end_at
          FROM specialist_payments
          WHERE specialist_payments.specialist_id = specialist_categories.specialist_id
            AND specialist_payments.category_id = specialist_categories.category_id
          ORDER BY specialist_payments.paid_at DESC, specialist_payments.created_at DESC
          LIMIT 1
        ) AS payments ON TRUE
        WHERE specialist_categories.specialist_id = $1
        ORDER BY categories.name ASC
      `,
      [row.specialist_id],
    );

    const documents = await this.databaseService.query<SpecialistDocumentRow>(
      `
        SELECT
          id,
          document_type,
          storage_bucket,
          storage_key,
          created_at
        FROM specialist_documents
        WHERE specialist_id = $1
        ORDER BY created_at DESC
      `,
      [row.specialist_id],
    );

    const documentRows = await Promise.all(
      documents.rows.map(async (document) => ({
        id: document.id,
        documentType: document.document_type,
        storageBucket: document.storage_bucket,
        storageKey: document.storage_key,
        downloadUrl: await this.minioService.getDocumentDownloadUrl(
          document.storage_bucket,
          document.storage_key,
        ),
        createdAt: document.created_at.toISOString(),
      })),
    );

    return {
      specialistId: row.specialist_id,
      userId: row.user_id,
      fullName: row.full_name,
      phone: row.phone,
      cityName: row.city_name,
      description: row.description,
      rating: Number(row.rating),
      isApproved: row.is_approved,
      isOnTestPeriod: row.is_on_test_period,
      testPeriodEndAt: row.test_period_end_at?.toISOString() ?? null,
      bonusBalance: Number(row.bonus_balance ?? 0),
      categories: categories.rows.map((category) => ({
        specialistCategoryId: category.id,
        categoryId: category.category_id,
        categoryName: category.category_name,
        monthlyFeeAmount: Number(category.monthly_fee_amount),
        leadSharePercent: Number(category.lead_share_percent),
        callSharePercent: Number(category.call_share_percent),
        isActive: category.is_active,
        lastPaidAt: category.last_paid_at?.toISOString() ?? null,
        paymentPeriodEndAt: category.payment_period_end_at?.toISOString() ?? null,
      })),
      metrics: {
        leadsLast30Days: Number(row.leads_last_30_days ?? 0),
        completedRevenueLast30Days: Number(row.completed_revenue_last_30_days ?? 0),
      },
      paymentWarning: this.buildSpecialistPaymentWarning(row, categories.rows),
      documents: documentRows,
    };
  }

  async getSalesManagerProfile(userId: string): Promise<SalesManagerSelfProfile> {
    const result = await this.databaseService.query<SalesManagerProfileRow>(
      `
        SELECT
          sales_managers.id AS sales_manager_id,
          users.id AS user_id,
          users.full_name,
          users.phone,
          cities.name AS city_name,
          (
            SELECT COUNT(*)
            FROM sales_manager_categories
            WHERE sales_manager_categories.sales_manager_id = sales_managers.id
          ) AS categories_count,
          (
            SELECT COUNT(DISTINCT specialist_categories.specialist_id)
            FROM sales_manager_categories
            INNER JOIN specialist_categories
              ON specialist_categories.category_id = sales_manager_categories.category_id
            WHERE sales_manager_categories.sales_manager_id = sales_managers.id
          ) AS specialists_count
        FROM sales_managers
        INNER JOIN users ON users.id = sales_managers.user_id
        LEFT JOIN cities ON cities.id = users.city_id
        WHERE users.id = $1
        LIMIT 1
      `,
      [userId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({ code: "SALES_MANAGER_PROFILE_NOT_FOUND", userId });
    }

    return {
      salesManagerId: row.sales_manager_id,
      userId: row.user_id,
      fullName: row.full_name,
      phone: row.phone,
      cityName: row.city_name,
      categoriesCount: Number(row.categories_count ?? 0),
      specialistsCount: Number(row.specialists_count ?? 0),
    };
  }

  private async ensureCityExists(cityId: string, code: string) {
    const city = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM cities
        WHERE id = $1
        LIMIT 1
      `,
      [cityId],
    );

    if (!city.rows[0]) {
      throw new BadRequestException({
        code,
        cityId,
      });
    }
  }

  private buildSpecialistPaymentWarning(
    specialist: SpecialistProfileRow,
    categories: SpecialistCategoryRow[],
  ) {
    // ТЗ раздел 4.2 пункты 1, 8, 9: профиль должен показывать дату оплаты и предупреждение о необходимости оплаты.
    const paymentDates = categories
      .map((category) => category.payment_period_end_at)
      .filter((value): value is Date => Boolean(value))
      .sort((left, right) => left.getTime() - right.getTime());

    const nextPaymentDate = paymentDates[0] ?? null;
    if (!nextPaymentDate) {
      return {
        show: false,
        message: null,
        nextPaymentDate: null,
        overdueDays: null,
      };
    }

    const diffDays = Math.ceil(
      (nextPaymentDate.getTime() - Date.now()) / (24 * 60 * 60 * 1000),
    );

    if (diffDays < 0) {
      return {
        show: true,
        message: `Оплата просрочена на ${Math.abs(diffDays)} дн.`,
        nextPaymentDate: nextPaymentDate.toISOString(),
        overdueDays: Math.abs(diffDays),
      };
    }

    if (specialist.is_on_test_period) {
      return {
        show: true,
        message: `Тестовый период активен до ${
          specialist.test_period_end_at?.toISOString() ?? nextPaymentDate.toISOString()
        }.`,
        nextPaymentDate: nextPaymentDate.toISOString(),
        overdueDays: 0,
      };
    }

    if (diffDays <= 3) {
      return {
        show: true,
        message: `Следующая дата оплаты: ${nextPaymentDate.toISOString()}.`,
        nextPaymentDate: nextPaymentDate.toISOString(),
        overdueDays: 0,
      };
    }

    return {
      show: false,
      message: null,
      nextPaymentDate: nextPaymentDate.toISOString(),
      overdueDays: 0,
    };
  }
}

type ClientProfileRow = {
  user_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  city_name: string | null;
  bonus_balance: string | number | null;
  default_address: string | null;
  active_orders_count: string | number | null;
  archived_orders_count: string | number | null;
};

type SpecialistProfileRow = {
  specialist_id: string;
  user_id: string;
  full_name: string;
  phone: string;
  city_name: string | null;
  description: string | null;
  rating: string | number;
  is_approved: boolean;
  is_on_test_period: boolean;
  test_period_end_at: Date | null;
  bonus_balance: string | number | null;
  leads_last_30_days: string | number | null;
  completed_revenue_last_30_days: string | number | null;
};

type SpecialistCategoryRow = {
  id: string;
  category_id: string;
  category_name: string;
  monthly_fee_amount: string | number;
  lead_share_percent: string | number;
  call_share_percent: string | number;
  is_active: boolean;
  last_paid_at: Date | null;
  payment_period_end_at: Date | null;
};

type SpecialistDocumentRow = {
  id: string;
  document_type:
    | "completion_act"
    | "warranty_card"
    | "contract"
    | "supplementary_agreement"
    | "other";
  storage_bucket: string;
  storage_key: string;
  created_at: Date;
};

type SalesManagerProfileRow = {
  sales_manager_id: string;
  user_id: string;
  full_name: string;
  phone: string;
  city_name: string | null;
  categories_count: string | number | null;
  specialists_count: string | number | null;
};

function hashOtp(code: string) {
  return createHash("sha256").update(code.trim()).digest("hex");
}

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  const normalized = `+${digits}`;
  if (normalized.length < 8) {
    throw new BadRequestException("Некорректный номер телефона.");
  }
  return normalized;
}
