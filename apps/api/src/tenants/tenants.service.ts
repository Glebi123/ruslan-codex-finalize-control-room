import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { DatabaseService } from "../database/database.service";
import type {
  CreateTenantRequest,
  TenantSummary,
  UpdateTenantRequest,
} from "./tenants.types";

type TenantRow = {
  id: string;
  user_id: string;
  full_name: string;
  phone: string;
  email: string | null;
  city_id: string | null;
  description: string | null;
  rating: string | number;
  is_approved: boolean;
  is_on_test_period: boolean;
  test_period_end_at: Date | null;
  last_seen_at: Date | null;
  is_active: boolean;
};

@Injectable()
export class TenantsService {
  constructor(private readonly databaseService: DatabaseService) {}

  // ТЗ раздел 4.2: список арендаторов
  async listTenants(): Promise<TenantSummary[]> {
    const result = await this.databaseService.query<TenantRow>(
      `
        SELECT
          specialists.id,
          specialists.user_id,
          users.full_name,
          users.phone,
          users.email,
          users.city_id::text,
          specialists.description,
          specialists.rating,
          specialists.is_approved,
          specialists.is_on_test_period,
          specialists.test_period_end_at,
          specialists.last_seen_at,
          users.is_active
        FROM specialists
        INNER JOIN users ON users.id = specialists.user_id
        ORDER BY users.full_name ASC
      `,
    );

    return result.rows.map(mapTenantRow);
  }

  // ТЗ раздел 4.2: получение арендатора
  async getTenantById(tenantId: string): Promise<TenantSummary> {
    const result = await this.databaseService.query<TenantRow>(
      `
        SELECT
          specialists.id,
          specialists.user_id,
          users.full_name,
          users.phone,
          users.email,
          users.city_id::text,
          specialists.description,
          specialists.rating,
          specialists.is_approved,
          specialists.is_on_test_period,
          specialists.test_period_end_at,
          specialists.last_seen_at,
          users.is_active
        FROM specialists
        INNER JOIN users ON users.id = specialists.user_id
        WHERE specialists.id = $1
        LIMIT 1
      `,
      [tenantId],
    );

    const row = result.rows[0];
    if (!row) {
      throw new NotFoundException({
        code: "TENANT_NOT_FOUND",
        tenantId,
      });
    }

    return mapTenantRow(row);
  }

  // ТЗ раздел 4.2: создание арендатора
  async createTenant(input: CreateTenantRequest): Promise<TenantSummary> {
    const userId = randomUUID();
    const tenantId = randomUUID();
    const normalizedPhone = input.phone.trim();

    // ТЗ раздел 4.2: повторное создание арендатора с тем же телефоном не должно приводить к 500
    const existingUser = await this.databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM users
        WHERE phone = $1
        LIMIT 1
      `,
      [normalizedPhone],
    );

    if (existingUser.rows[0]) {
      throw new ConflictException({
        code: "TENANT_PHONE_ALREADY_EXISTS",
        phone: normalizedPhone,
      });
    }

    // ТЗ раздел 4.2: city_id должен ссылаться на существующий город
    if (input.cityId) {
      const cityResult = await this.databaseService.query<{ id: string }>(
        `
          SELECT id
          FROM cities
          WHERE id = $1
          LIMIT 1
        `,
        [input.cityId],
      );

      if (!cityResult.rows[0]) {
        throw new NotFoundException({
          code: "TENANT_CITY_NOT_FOUND",
          cityId: input.cityId,
        });
      }
    }

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          INSERT INTO users (
            id,
            role,
            phone,
            email,
            full_name,
            city_id,
            is_active
          ) VALUES ($1, 'specialist'::user_role, $2, $3, $4, $5, TRUE)
        `,
        [
          userId,
          normalizedPhone,
          input.email?.trim() ?? null,
          input.fullName.trim(),
          input.cityId ?? null,
        ],
      );

      await client.query(
        `
          INSERT INTO specialists (
            id,
            user_id,
            description,
            rating,
            is_approved,
            is_on_test_period,
            test_period_end_at
          ) VALUES ($1, $2, $3, 0, $4, $5, $6)
        `,
        [
          tenantId,
          userId,
          input.description?.trim() ?? null,
          input.isApproved ?? false,
          input.isOnTestPeriod ?? false,
          input.testPeriodEndAt ? new Date(input.testPeriodEndAt) : null,
        ],
      );
    });

    return this.getTenantById(tenantId);
  }

  // ТЗ раздел 4.2: обновление арендатора
  async updateTenant(
    tenantId: string,
    patch: UpdateTenantRequest,
  ): Promise<TenantSummary> {
    const current = await this.getTenantById(tenantId);

    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          UPDATE users
          SET
            full_name = COALESCE($2, full_name),
            phone = COALESCE($3, phone),
            email = COALESCE($4, email),
            city_id = COALESCE($5, city_id),
            is_active = COALESCE($6, is_active)
          WHERE id = $1
        `,
        [
          current.userId,
          patch.fullName?.trim() ?? null,
          patch.phone?.trim() ?? null,
          patch.email?.trim() ?? null,
          patch.cityId ?? null,
          patch.isActive ?? null,
        ],
      );

      await client.query(
        `
          UPDATE specialists
          SET
            description = COALESCE($2, description),
            is_approved = COALESCE($3, is_approved),
            is_on_test_period = COALESCE($4, is_on_test_period),
            test_period_end_at = COALESCE($5, test_period_end_at),
            updated_at = NOW()
          WHERE id = $1
        `,
        [
          tenantId,
          patch.description?.trim() ?? null,
          patch.isApproved ?? null,
          patch.isOnTestPeriod ?? null,
          patch.testPeriodEndAt ? new Date(patch.testPeriodEndAt) : null,
        ],
      );
    });

    return this.getTenantById(tenantId);
  }

  // ТЗ раздел 4.2: блокировка арендатора
  async deactivateTenant(tenantId: string): Promise<TenantSummary> {
    const current = await this.getTenantById(tenantId);

    await this.databaseService.query(
      `
        UPDATE users
        SET is_active = FALSE
        WHERE id = $1
      `,
      [current.userId],
    );

    return this.getTenantById(tenantId);
  }
}

function mapTenantRow(row: TenantRow): TenantSummary {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    cityId: row.city_id,
    description: row.description,
    rating: Number(row.rating),
    isApproved: row.is_approved,
    isOnTestPeriod: row.is_on_test_period,
    testPeriodEndAt: row.test_period_end_at?.toISOString() ?? null,
    lastSeenAt: row.last_seen_at?.toISOString() ?? null,
    isActive: row.is_active,
  };
}
