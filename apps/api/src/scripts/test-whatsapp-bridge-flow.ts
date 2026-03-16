import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { OrdersService } from "../orders/orders.service";
import { WhatsappController } from "../integrations/whatsapp/whatsapp.controller";
import { WhatsappService } from "../integrations/whatsapp/whatsapp.service";

type TestContext = {
  cityId: string;
  categoryId: string;
  clientUserId: string | null;
  specialistUserId: string | null;
  specialistId: string | null;
  orderId: string | null;
  clientPhone: string;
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

async function createTestData(database: DatabaseService, ordersService: OrdersService): Promise<TestContext> {
  const cityResult = await database.query<{ id: string }>(
    `
      SELECT id
      FROM cities
      ORDER BY name ASC
      LIMIT 1
    `,
  );

  const cityId = cityResult.rows[0]?.id;
  if (!cityId) {
    throw new Error("No city found in cities table");
  }

  const categoryId = randomUUID();
  const specialistUserId = randomUUID();
  const specialistId = randomUUID();
  const clientPhone = `+7707${Math.floor(Math.random() * 10_000_000)
    .toString()
    .padStart(7, "0")}`;
  const specialistPhone = `+7707${Math.floor(Math.random() * 10_000_000)
    .toString()
    .padStart(7, "0")}`;

  // ТЗ раздел 2.1.4: тестовая категория для WhatsApp fallback-моста
  await database.query(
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
    [categoryId, `WhatsApp Bridge ${categoryId.slice(0, 8)}`, `wa-bridge-${categoryId.slice(0, 8)}`],
  );

  // ТЗ раздел 2.1.4: специалист пишет клиенту из приложения, поэтому нужен активный специалист в категории
  await database.query(
    `
      INSERT INTO users (
        id,
        role,
        phone,
        full_name,
        city_id,
        is_active
      ) VALUES (
        $1,
        'specialist'::user_role,
        $2,
        $3,
        $4,
        TRUE
      )
    `,
    [specialistUserId, specialistPhone, "WhatsApp Bridge Specialist", cityId],
  );

  await database.query(
    `
      INSERT INTO specialists (
        id,
        user_id,
        description,
        rating,
        is_approved,
        is_on_test_period,
        bonus_balance,
        last_seen_at
      ) VALUES (
        $1,
        $2,
        $3,
        4.9,
        TRUE,
        FALSE,
        0,
        NOW()
      )
    `,
    [specialistId, specialistUserId, "WhatsApp Bridge Specialist"],
  );

  await database.query(
    `
      INSERT INTO specialist_categories (
        id,
        specialist_id,
        category_id,
        monthly_fee_amount,
        lead_share_percent,
        call_share_percent,
        is_active,
        approved_at
      ) VALUES (
        $1,
        $2,
        $3,
        0,
        100,
        100,
        TRUE,
        NOW()
      )
    `,
    [randomUUID(), specialistId, categoryId],
  );

  // ТЗ раздел 2.1.4: создаем WhatsApp-заказ через существующий OrdersService
  const order = await ordersService.createOrder({
    clientId: await ensureClient(database, clientPhone, cityId),
    categoryId,
    cityId,
    channel: "site_whatsapp",
    title: "WhatsApp bridge test order",
    description: "Проверка моста WhatsApp ↔ чат",
    street: "улица Абая",
    fullAddress: "Алматы, улица Абая, дом 10",
    preferredVisitAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    bonusReward: 0,
    firstOrderDiscountApplied: true,
  });

  await database.query(
    `
      UPDATE orders
      SET status = 'awaiting_confirmation'::order_status
      WHERE id = $1
    `,
    [order.id],
  );

  return {
    cityId,
    categoryId,
    clientUserId: order.clientId,
    specialistUserId,
    specialistId,
    orderId: order.id,
    clientPhone,
  };
}

async function ensureClient(database: DatabaseService, phone: string, cityId: string) {
  const userId = randomUUID();

  await database.query(
    `
      INSERT INTO users (
        id,
        role,
        phone,
        full_name,
        city_id,
        is_active
      ) VALUES (
        $1,
        'client'::user_role,
        $2,
        $3,
        $4,
        TRUE
      )
    `,
    [userId, phone, "WhatsApp Bridge Client", cityId],
  );

  await database.query(
    `
      INSERT INTO bonus_accounts (id, user_id, balance)
      VALUES ($1, $2, 0)
    `,
    [randomUUID(), userId],
  );

  return userId;
}

async function cleanup(database: DatabaseService, context: TestContext | null) {
  if (!context) {
    return;
  }

  if (context.orderId) {
    await database.query(`DELETE FROM order_messages WHERE order_id = $1`, [context.orderId]);
    await database.query(`DELETE FROM order_assignments WHERE order_id = $1`, [context.orderId]);
    await database.query(`DELETE FROM notifications WHERE body ILIKE $1`, [`%${context.orderId}%`]);
    await database.query(`DELETE FROM audit_logs WHERE entity_id = $1`, [context.orderId]);
    await database.query(`DELETE FROM orders WHERE id = $1`, [context.orderId]);
  }

  if (context.clientUserId) {
    await database.query(`DELETE FROM notifications WHERE user_id = $1`, [context.clientUserId]);
    await database.query(`DELETE FROM bonus_accounts WHERE user_id = $1`, [context.clientUserId]);
    await database.query(`DELETE FROM audit_logs WHERE actor_user_id = $1`, [context.clientUserId]);
    await database.query(`DELETE FROM users WHERE id = $1`, [context.clientUserId]);
  }

  if (context.specialistId) {
    await database.query(`DELETE FROM specialist_categories WHERE specialist_id = $1`, [
      context.specialistId,
    ]);
    await database.query(`DELETE FROM specialists WHERE id = $1`, [context.specialistId]);
  }

  if (context.specialistUserId) {
    await database.query(`DELETE FROM audit_logs WHERE actor_user_id = $1`, [
      context.specialistUserId,
    ]);
    await database.query(`DELETE FROM notifications WHERE user_id = $1`, [
      context.specialistUserId,
    ]);
    await database.query(`DELETE FROM users WHERE id = $1`, [context.specialistUserId]);
  }

  await database.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
}

function buildWebhookBody(phone: string, text: string) {
  return {
    entry: [
      {
        changes: [
          {
            value: {
              messages: [
                {
                  from: phone.replace(/\D/g, ""),
                  type: "text",
                  text: {
                    body: text,
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  };
}

async function main() {
  writeLine("Starting WhatsApp bridge flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const databaseService = app.get(DatabaseService);
  const ordersService = app.get(OrdersService);
  const whatsappController = app.get(WhatsappController);
  const whatsappService = app.get(WhatsappService);

  const originalSendTextMessage = whatsappService.sendTextMessage.bind(whatsappService);
  const outboundMessages: Array<{ phone: string; text: string }> = [];
  let context: TestContext | null = null;
  let hasFailures = false;

  try {
    whatsappService.sendTextMessage = (async (request: { phone: string; text: string }) => {
      outboundMessages.push(request);
      return {
        messageId: `bridge-test-${outboundMessages.length}`,
        provider: "development",
        deliveryChannel: "development",
        status: "queued",
      };
    }) as typeof whatsappService.sendTextMessage;

    context = await createTestData(databaseService, ordersService);
    writeLine(`Order ID: ${context.orderId}`);
    writeLine(`Client phone: ${context.clientPhone}`);

    // ТЗ раздел 2.1.4: входящее сообщение клиента из WhatsApp должно попасть в чат заказа
    const inboundText = "Клиент продолжает диалог в WhatsApp без установки приложения.";
    const webhookResult = await whatsappController.receiveWebhook(
      buildWebhookBody(context.clientPhone, inboundText),
    );
    await sleep(100);

    assertCondition(webhookResult.processed === 1, "Webhook must process one inbound message");
    assertCondition(
      webhookResult.handled[0]?.mode === "bridge",
      "Inbound WhatsApp message must be routed through bridge mode",
    );

    const inboundMessageResult = await databaseService.query<{ body: string }>(
      `
        SELECT body
        FROM order_messages
        WHERE order_id = $1
          AND author_role = 'client'::author_role
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [context.orderId],
    );

    assertCondition(
      inboundMessageResult.rows[0]?.body === inboundText,
      "Inbound WhatsApp text must be persisted in order_messages",
    );
    writeLine("[PASS] TEST 1: Inbound WhatsApp message proxied to order chat");

    // ТЗ раздел 2.1.4: сообщение специалиста из приложения должно быть отправлено клиенту в WhatsApp
    const outboundText = "Специалист ответил из приложения. Подтверждаем время визита.";
    await ordersService.createOrderMessage(context.orderId!, {
      authorUserId: context.specialistUserId!,
      authorRole: "specialist",
      messageType: "text",
      body: outboundText,
    });
    await sleep(100);

    const specialistMessageResult = await databaseService.query<{ body: string }>(
      `
        SELECT body
        FROM order_messages
        WHERE order_id = $1
          AND author_role = 'specialist'::author_role
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [context.orderId],
    );

    assertCondition(
      specialistMessageResult.rows[0]?.body === outboundText,
      "Specialist message must be saved in order chat",
    );
    assertCondition(
      outboundMessages.some(
        (message) => message.phone === context!.clientPhone && message.text === outboundText,
      ),
      "Outbound specialist message must be proxied to WhatsApp",
    );
    writeLine("[PASS] TEST 2: Outbound specialist message proxied to WhatsApp");

    writeLine("✅ All tests passed");
  } catch (error) {
    hasFailures = true;
    writeError(
      `[FAIL] ${error instanceof Error ? error.message : "Unknown WhatsApp bridge flow error"}`,
    );
  } finally {
    whatsappService.sendTextMessage = originalSendTextMessage;
    await cleanup(databaseService, context);
    await app.close();
    process.exitCode = hasFailures ? 1 : 0;
  }
}

const keepAliveTimer = setInterval(() => undefined, 1000);

main()
  .catch((error) => {
    writeError(`[FATAL] ${error instanceof Error ? error.message : "Unexpected fatal error"}`);
    process.exitCode = 1;
  })
  .finally(() => {
    clearInterval(keepAliveTimer);
    setTimeout(() => {
      process.exit(process.exitCode ?? 0);
    }, 50);
  });
