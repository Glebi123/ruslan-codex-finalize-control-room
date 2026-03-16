import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { NotificationsService } from "../notifications/notifications.service";

type TestContext = {
  categoryId: string | null;
  clientUserId: string | null;
  specialistUserId: string | null;
  specialistId: string | null;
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
  await databaseService.query(
    `
      DELETE FROM audit_logs
      WHERE actor_user_id = ANY($1::uuid[])
    `,
    [[context.clientUserId, context.specialistUserId].filter(Boolean)],
  );

  await databaseService.query(
    `DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`,
    [[context.clientUserId, context.specialistUserId].filter(Boolean)],
  );

  if (context.specialistUserId) {
    await databaseService.query(`DELETE FROM device_tokens WHERE user_id = $1`, [
      context.specialistUserId,
    ]);
  }

  if (context.specialistId) {
    await databaseService.query(`DELETE FROM specialist_categories WHERE specialist_id = $1`, [
      context.specialistId,
    ]);
    await databaseService.query(`DELETE FROM specialists WHERE id = $1`, [context.specialistId]);
  }

  await databaseService.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [
    [context.clientUserId, context.specialistUserId].filter(Boolean),
  ]);

  if (context.categoryId) {
    await databaseService.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
  }
}

async function main() {
  writeLine("Starting notifications flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const notificationsService = app.get(NotificationsService);
  const databaseService = app.get(DatabaseService);

  const context: TestContext = {
    categoryId: null,
    clientUserId: null,
    specialistUserId: null,
    specialistId: null,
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
    assertCondition(cityId, "No city found for notifications flow test");

    context.categoryId = randomUUID();
    context.clientUserId = randomUUID();
    context.specialistUserId = randomUUID();
    context.specialistId = randomUUID();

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
        `Broadcast Category ${context.categoryId.slice(0, 8)}`,
        `broadcast-${context.categoryId.slice(0, 8)}`,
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
        ) VALUES
          ($1, 'client'::user_role, $2, $3, $4::uuid, TRUE),
          ($5, 'specialist'::user_role, $6, $7, $4::uuid, TRUE)
      `,
      [
        context.clientUserId,
        `+7707${Math.floor(1000000 + Math.random() * 8999999)}`,
        "Notification Client",
        cityId,
        context.specialistUserId,
        `+7707${Math.floor(1000000 + Math.random() * 8999999)}`,
        "Notification Specialist",
      ],
    );

    await databaseService.query(
      `
        INSERT INTO specialists (
          id,
          user_id,
          description,
          is_approved
        ) VALUES ($1, $2, 'Notification Specialist', TRUE)
      `,
      [context.specialistId, context.specialistUserId],
    );

    await databaseService.query(
      `
        INSERT INTO specialist_categories (
          id,
          specialist_id,
          category_id,
          monthly_fee_amount,
          lead_share_percent,
          call_share_percent,
          is_active
        ) VALUES ($1, $2, $3, 5000, 100, 100, TRUE)
      `,
      [randomUUID(), context.specialistId, context.categoryId],
    );

    // ТЗ раздел 7.2: хранение device token для push-уведомлений
    const registered = await notificationsService.registerDeviceToken({
      userId: context.specialistUserId,
      devicePlatform: "android",
      deviceToken: `expo-test-${randomUUID()}`,
    });

    assertCondition(
      Boolean(registered.id) && registered.userId === context.specialistUserId,
      "Device token must be registered",
    );
    writeLine("[PASS] TEST 1: Device token registered");

    // ТЗ раздел 7.2: создание и отправка сервисного уведомления
    const created = await notificationsService.createNotification({
      userId: context.clientUserId,
      notificationType: "order_status_changed",
      title: "Статус заявки изменился",
      body: "Проверка уведомления",
      deliveryChannel: "in_app",
    });

    assertCondition(
      Boolean(created.id) && created.status === "pending",
      "Notification must be created in pending state",
    );
    writeLine("[PASS] TEST 2: Notification created");

    const sent = await notificationsService.sendNotification(created.id);
    assertCondition(sent.status === "sent", "In-app notification must be sent");
    writeLine("[PASS] TEST 3: Notification sent");

    // ТЗ раздел 6 пункт 6 и раздел 7.2: массовая рассылка по выборкам
    const broadcast = await notificationsService.broadcastNotification({
      notificationType: "promo",
      title: "Тестовая рассылка",
      body: "Проверка массовой рассылки",
      deliveryChannel: "in_app",
      role: "specialist",
      categoryId: context.categoryId,
      isActive: true,
    });

    assertCondition(
      broadcast.targetUserIds.length === 1 &&
        broadcast.targetUserIds.includes(context.specialistUserId),
      "Broadcast must target the specialist in selected category",
    );
    assertCondition(
      broadcast.notifications.length === 1 &&
        broadcast.notifications[0]?.userId === context.specialistUserId,
      "Broadcast must create notification for selected specialist",
    );
    writeLine("[PASS] TEST 4: Broadcast targeted specialist selection");
  } catch (error) {
    hasFailures = true;
    writeError(
      `[FAIL] ${error instanceof Error ? error.message : "Unknown notifications flow error"}`,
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
