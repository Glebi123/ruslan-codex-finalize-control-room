import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { AppModule } from "../app.module";
import { AuthService } from "../auth/auth.service";
import { DatabaseService } from "../database/database.service";

type TestContext = {
  categoryId: string | null;
  managerUserId: string | null;
  managerId: string | null;
  whitelistId: string | null;
  phone: string | null;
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
  if (context.phone) {
    await databaseService.query(`DELETE FROM auth_otp_codes WHERE phone = $1`, [context.phone]);

    await databaseService.query(
      `
        DELETE FROM audit_logs
        WHERE actor_user_id IN (
          SELECT id
          FROM users
          WHERE phone = $1
        )
      `,
      [context.phone],
    );

    await databaseService.query(
      `
        DELETE FROM specialist_categories
        WHERE specialist_id IN (
          SELECT id
          FROM specialists
          WHERE user_id IN (
            SELECT id
            FROM users
            WHERE phone = $1
          )
        )
      `,
      [context.phone],
    );

    await databaseService.query(
      `
        DELETE FROM specialists
        WHERE user_id IN (
          SELECT id
          FROM users
          WHERE phone = $1
        )
      `,
      [context.phone],
    );

    await databaseService.query(`DELETE FROM users WHERE phone = $1`, [context.phone]);
  }

  if (context.whitelistId) {
    await databaseService.query(
      `DELETE FROM specialist_phone_whitelist_categories WHERE whitelist_entry_id = $1`,
      [context.whitelistId],
    );
    await databaseService.query(`DELETE FROM specialist_phone_whitelist WHERE id = $1`, [
      context.whitelistId,
    ]);
  }

  if (context.managerId) {
    await databaseService.query(`DELETE FROM sales_manager_categories WHERE sales_manager_id = $1`, [
      context.managerId,
    ]);
    await databaseService.query(`DELETE FROM sales_managers WHERE id = $1`, [context.managerId]);
  }

  if (context.managerUserId) {
    await databaseService.query(`DELETE FROM audit_logs WHERE actor_user_id = $1`, [
      context.managerUserId,
    ]);
    await databaseService.query(`DELETE FROM users WHERE id = $1`, [context.managerUserId]);
  }

  if (context.categoryId) {
    await databaseService.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
  }
}

async function main() {
  writeLine("Starting specialist auth flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const authService = app.get(AuthService);
  const databaseService = app.get(DatabaseService);

  const context: TestContext = {
    categoryId: null,
    managerUserId: null,
    managerId: null,
    whitelistId: null,
    phone: null,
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
    assertCondition(cityId, "No city found for specialist auth flow test");

    context.categoryId = randomUUID();
    context.managerUserId = randomUUID();
    context.managerId = randomUUID();
    context.whitelistId = randomUUID();
    context.phone = `+7707${Math.floor(1000000 + Math.random() * 8999999)}`;
    const password = "StrongPass123!";

    // ТЗ раздел 5 пункт 2: регистрация специалиста только через whitelist от менеджера продаж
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
          $2,
          $3,
          'service'::category_kind,
          TRUE
        )
      `,
      [
        context.categoryId,
        `Auth Flow ${context.categoryId.slice(0, 8)}`,
        `auth-flow-${context.categoryId.slice(0, 8)}`,
      ],
    );

    await databaseService.query(
      `
        INSERT INTO users (
          id,
          role,
          phone,
          full_name,
          city_id,
          is_active
        ) VALUES ($1, 'sales_manager'::user_role, $2, $3, $4::uuid, TRUE)
      `,
      [
        context.managerUserId,
        `+7717${Math.floor(1000000 + Math.random() * 8999999)}`,
        "Auth Manager",
        cityId,
      ],
    );

    await databaseService.query(
      `
        INSERT INTO sales_managers (
          id,
          user_id,
          city_id
        ) VALUES ($1, $2, $3::uuid)
      `,
      [context.managerId, context.managerUserId, cityId],
    );

    await databaseService.query(
      `
        INSERT INTO sales_manager_categories (
          id,
          sales_manager_id,
          category_id
        ) VALUES ($1, $2, $3)
      `,
      [randomUUID(), context.managerId, context.categoryId],
    );

    await databaseService.query(
      `
        INSERT INTO specialist_phone_whitelist (
          id,
          phone,
          city_id,
          added_by_manager_id,
          note,
          is_active
        ) VALUES ($1, $2, $3::uuid, $4, $5, TRUE)
      `,
      [context.whitelistId, context.phone, cityId, context.managerId, "Auth flow test"],
    );

    await databaseService.query(
      `
        INSERT INTO specialist_phone_whitelist_categories (
          id,
          whitelist_id,
          category_id,
          monthly_fee_amount,
          lead_share_percent,
          call_share_percent,
          is_test_period
        ) VALUES ($1, $2, $3, 10000, 50, 50, TRUE)
      `,
      [randomUUID(), context.whitelistId, context.categoryId],
    );

    // ТЗ раздел 4.1 пункт 2: первый вход арендатора через SMS/TG код
    const otpRequest = await authService.requestSmsCode({
      phone: context.phone,
      role: "specialist",
      fullName: "Auth Specialist",
      cityId,
    });

    assertCondition(
      "testCode" in otpRequest && Boolean(otpRequest.testCode),
      "SMS OTP request must return testCode in placeholder mode",
    );
    writeLine("[PASS] TEST 1: Specialist SMS OTP requested");

    // ТЗ раздел 4.1 пункт 1: установка пароля после первого OTP-входа
    const setupSession = await authService.setSpecialistPassword({
      phone: context.phone,
      code: otpRequest.testCode!,
      password,
    });

    assertCondition(
      Boolean(setupSession.accessToken) && setupSession.user.role === "specialist",
      "Specialist password setup must issue a specialist session",
    );
    writeLine("[PASS] TEST 2: Specialist password set and session issued");

    // ТЗ раздел 4.1 пункт 1: последующие входы по телефону и паролю
    const loginSession = await authService.loginSpecialistWithPassword({
      phone: context.phone,
      password,
    });

    assertCondition(
      Boolean(loginSession.accessToken) && loginSession.user.role === "specialist",
      "Specialist password login must issue a specialist session",
    );
    writeLine("[PASS] TEST 3: Specialist password login works");
  } catch (error) {
    hasFailures = true;
    writeError(
      `[FAIL] ${error instanceof Error ? error.message : "Unknown specialist auth flow error"}`,
    );
  } finally {
    await cleanup(databaseService, context);
    await app.close();
    writeLine(hasFailures ? "❌ Tests failed" : "✅ All tests passed");
    process.exitCode = hasFailures ? 1 : 0;
  }
}

main().catch((error) => {
  writeError(
    `[FATAL] ${error instanceof Error ? error.message : "Unexpected fatal error"}`,
  );
  process.exit(1);
});
