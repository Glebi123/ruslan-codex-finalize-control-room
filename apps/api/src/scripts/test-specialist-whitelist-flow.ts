import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { AppModule } from "../app.module";
import { AuthService } from "../auth/auth.service";
import { DatabaseService } from "../database/database.service";
import { ManagementService } from "../management/management.service";

type TestContext = {
  categoryId: string | null;
  salesManagerUserId: string | null;
  salesManagerId: string | null;
  whitelistEntryId: string | null;
  specialistUserId: string | null;
  specialistId: string | null;
  specialistPhone: string | null;
};

function loadLocalEnv() {
  const envPath = resolve(__dirname, "../../.env");
  const envContent = readFileSync(envPath, "utf8");

  for (const rawLine of envContent.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const key = line.slice(0, separatorIndex).trim();
    const rawValue = line.slice(separatorIndex + 1).trim();
    const value = rawValue.replace(/^"(.*)"$/, "$1");

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

loadLocalEnv();

function writeLine(message: string) {
  process.stdout.write(`${message}\n`);
}

function writeError(message: string) {
  process.stderr.write(`${message}\n`);
}

function assertCondition(condition: unknown, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

async function cleanup(databaseService: DatabaseService, context: TestContext) {
  if (context.specialistPhone) {
    await databaseService.query(`DELETE FROM auth_otp_codes WHERE phone = $1`, [
      context.specialistPhone,
    ]);
  }

  await databaseService.query(
    `
      DELETE FROM notifications
      WHERE user_id = ANY($1::uuid[])
    `,
    [[context.salesManagerUserId, context.specialistUserId].filter(Boolean)],
  );

  await databaseService.query(
    `
      DELETE FROM audit_logs
      WHERE actor_user_id = ANY($1::uuid[])
    `,
    [[context.salesManagerUserId, context.specialistUserId].filter(Boolean)],
  );

  if (context.specialistId) {
    await databaseService.query(`DELETE FROM specialist_categories WHERE specialist_id = $1`, [
      context.specialistId,
    ]);
    await databaseService.query(`DELETE FROM specialists WHERE id = $1`, [context.specialistId]);
  }

  await databaseService.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [
    [context.specialistUserId, context.salesManagerUserId].filter(Boolean),
  ]);

  if (context.whitelistEntryId) {
    await databaseService.query(
      `DELETE FROM specialist_phone_whitelist_categories WHERE whitelist_id = $1`,
      [context.whitelistEntryId],
    );
    await databaseService.query(`DELETE FROM specialist_phone_whitelist WHERE id = $1`, [
      context.whitelistEntryId,
    ]);
  }

  if (context.salesManagerId) {
    await databaseService.query(
      `DELETE FROM sales_manager_categories WHERE sales_manager_id = $1`,
      [context.salesManagerId],
    );
    await databaseService.query(`DELETE FROM sales_managers WHERE id = $1`, [
      context.salesManagerId,
    ]);
  }

  if (context.categoryId) {
    await databaseService.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
  }
}

async function main() {
  writeLine("Starting specialist whitelist flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const authService = app.get(AuthService);
  const databaseService = app.get(DatabaseService);
  const managementService = app.get(ManagementService);

  const context: TestContext = {
    categoryId: null,
    salesManagerUserId: null,
    salesManagerId: null,
    whitelistEntryId: null,
    specialistUserId: null,
    specialistId: null,
    specialistPhone: null,
  };

  let hasFailures = false;

  try {
    const cityResult = await databaseService.query<{ id: string }>(
      `
        SELECT id
        FROM cities
        ORDER BY name ASC
        LIMIT 1
      `,
    );
    const cityId = cityResult.rows[0]?.id;
    assertCondition(cityId, "No city found for whitelist flow test");

    context.categoryId = randomUUID();
    context.salesManagerUserId = randomUUID();
    context.salesManagerId = randomUUID();
    context.specialistPhone = `+7707${Math.floor(1000000 + Math.random() * 8999999)}`;

    await databaseService.query(
      `
        INSERT INTO categories (
          id,
          parent_id,
          name,
          slug,
          kind,
          is_active
        ) VALUES (
          $1,
          NULL,
          'Whitelist Test Category',
          $2,
          'service',
          TRUE
        )
      `,
      [context.categoryId, `whitelist-${randomUUID().slice(0, 8)}`],
    );

    await databaseService.query(
      `
        INSERT INTO users (id, role, phone, full_name, city_id, is_active)
        VALUES ($1, 'sales_manager'::user_role, $2, 'Whitelist Manager', $3, TRUE)
      `,
      [
        context.salesManagerUserId,
        `+7706${Math.floor(1000000 + Math.random() * 8999999)}`,
        cityId,
      ],
    );

    await databaseService.query(
      `
        INSERT INTO sales_managers (id, user_id, city_id, created_at)
        VALUES ($1, $2, $3, NOW())
      `,
      [context.salesManagerId, context.salesManagerUserId, cityId],
    );

    await databaseService.query(
      `
        INSERT INTO sales_manager_categories (id, sales_manager_id, category_id)
        VALUES ($1, $2, $3)
      `,
      [randomUUID(), context.salesManagerId, context.categoryId],
    );

    // ТЗ раздел 5 пункты 1, 2, 3, 4: МП заводит whitelist запись со связанной категорией и тестовым периодом
    const whitelistEntry = await managementService.createSpecialistWhitelistEntry(
      context.salesManagerUserId,
      "sales_manager",
      {
        phone: context.specialistPhone,
        cityId,
        note: "Whitelist Specialist",
        categories: [
          {
            categoryId: context.categoryId,
            monthlyFeeAmount: 12000,
            leadSharePercent: 30,
            callSharePercent: 30,
            isTestPeriod: true,
            testPeriodEndAt: "2026-04-01T12:00:00.000Z",
          },
        ],
      },
    );
    context.whitelistEntryId = whitelistEntry.id;

    const otpRequest = await authService.requestWhatsappCode({
      phone: context.specialistPhone,
      role: "specialist",
      fullName: "Whitelist Specialist",
      cityId,
    });

    assertCondition(Boolean(otpRequest.phone), "Specialist OTP request was not created");

    const createdUser = await databaseService.query<{ id: string }>(
      `
        SELECT id::text AS id
        FROM users
        WHERE phone = $1
          AND role = 'specialist'::user_role
        LIMIT 1
      `,
      [context.specialistPhone],
    );
    context.specialistUserId = createdUser.rows[0]?.id ?? null;
    assertCondition(context.specialistUserId, "Specialist user was not created from whitelist");

    const createdSpecialist = await databaseService.query<{
      id: string;
      is_on_test_period: boolean;
    }>(
      `
        SELECT specialists.id::text AS id, specialists.is_on_test_period
        FROM specialists
        INNER JOIN users ON users.id = specialists.user_id
        WHERE users.id = $1
        LIMIT 1
      `,
      [context.specialistUserId],
    );
    context.specialistId = createdSpecialist.rows[0]?.id ?? null;
    assertCondition(context.specialistId, "Specialist profile was not created from whitelist");
    assertCondition(
      createdSpecialist.rows[0]?.is_on_test_period === true,
      "Specialist test period flag was not copied from whitelist",
    );
    writeLine("[PASS] TEST 1: Whitelisted specialist auto-created on OTP request");

    const specialistCategories = await databaseService.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM specialist_categories
        WHERE specialist_id = $1
      `,
      [context.specialistId],
    );
    assertCondition(
      Number(specialistCategories.rows[0]?.count ?? 0) === 1,
      "Whitelist categories were not copied to specialist profile",
    );
    writeLine("[PASS] TEST 2: Specialist categories copied from whitelist");

    let whitelistBlocked = false;
    try {
      await authService.requestWhatsappCode({
        phone: `+7707${Math.floor(1000000 + Math.random() * 8999999)}`,
        role: "specialist",
        cityId,
      });
    } catch (error) {
      const payload = (
        error as { response?: { code?: string; managerContacts?: unknown[] } }
      ).response;
      whitelistBlocked =
        payload?.code === "SPECIALIST_WHITELIST_REQUIRED" &&
        Array.isArray(payload.managerContacts) &&
        payload.managerContacts.length > 0;
    }

    assertCondition(
      whitelistBlocked,
      "Unlisted specialist phone must be rejected with manager contacts",
    );
    writeLine("[PASS] TEST 3: Unlisted specialist phone blocked with manager contacts");
  } catch (error) {
    hasFailures = true;
    writeError(
      `[FAIL] ${error instanceof Error ? error.message : "Unknown whitelist flow error"}`,
    );
  } finally {
    await cleanup(databaseService, context);
    writeLine(hasFailures ? "❌ Tests failed" : "✅ All tests passed");
    void app.close();
    process.exit(hasFailures ? 1 : 0);
  }
}

main().catch((error) => {
  writeError(
    `[FATAL] ${error instanceof Error ? error.message : "Unexpected fatal error"}`,
  );
  process.exit(1);
});
