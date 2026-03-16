import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { ConversationStateService } from "../integrations/whatsapp/conversation-state.service";
import { WhatsappController } from "../integrations/whatsapp/whatsapp.controller";

type TestContext = {
  phone: string;
  cityId: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  specialistUserId: string | null;
  specialistId: string | null;
  clientId: string | null;
  orderId: string | null;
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

async function ensureBackendReachable() {
  const response = await fetch("http://localhost:3020/api/v1/health");
  if (!response.ok) {
    throw new Error(`Backend health check failed with status ${response.status}`);
  }
}

async function createTestData(database: DatabaseService): Promise<TestContext> {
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
  const categorySlug = `wa-qualifier-${categoryId.slice(0, 8)}`;
  const categoryName = `WhatsApp Qualifier ${categoryId.slice(0, 8)}`;
  const specialistUserId = randomUUID();
  const specialistId = randomUUID();
  const phone = `+7707${Math.floor(Math.random() * 10_000_000)
    .toString()
    .padStart(7, "0")}`;
  const specialistPhone = `+7707${Math.floor(Math.random() * 10_000_000)
    .toString()
    .padStart(7, "0")}`;

  // ТЗ раздел 2.1.1: тестовая категория для WhatsApp-квалификатора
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
    [categoryId, categoryName, categorySlug],
  );

  // ТЗ раздел 2.1.2 пункт 2: для создания assignment нужен активный специалист в той же категории и городе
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
    [specialistUserId, specialistPhone, "WhatsApp Flow Specialist", cityId],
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
        4.8,
        TRUE,
        FALSE,
        0,
        NOW()
      )
    `,
    [specialistId, specialistUserId, "WhatsApp Flow Specialist"],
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

  return {
    phone,
    cityId,
    categoryId,
    categoryName,
    categorySlug,
    specialistUserId,
    specialistId,
    clientId: null,
    orderId: null,
  };
}

async function cleanup(
  database: DatabaseService,
  conversationStateService: ConversationStateService,
  context: TestContext | null,
) {
  if (!context) {
    return;
  }

  await conversationStateService.clear(context.phone);

  if (!context.clientId) {
    const clientResult = await database.query<{ id: string }>(
      `
        SELECT id
        FROM users
        WHERE phone = $1
          AND role = 'client'::user_role
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [context.phone],
    );
    context.clientId = clientResult.rows[0]?.id ?? null;
  }

  if (!context.orderId && context.clientId) {
    const orderResult = await database.query<{ id: string }>(
      `
        SELECT id
        FROM orders
        WHERE client_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [context.clientId],
    );
    context.orderId = orderResult.rows[0]?.id ?? null;
  }

  if (context.orderId) {
    await database.query(`DELETE FROM order_messages WHERE order_id = $1`, [
      context.orderId,
    ]);
    await database.query(`DELETE FROM order_assignments WHERE order_id = $1`, [
      context.orderId,
    ]);
    await database.query(`DELETE FROM notifications WHERE body ILIKE $1`, [
      `%${context.orderId}%`,
    ]);
    await database.query(`DELETE FROM audit_logs WHERE entity_id = $1`, [
      context.orderId,
    ]);
    await database.query(`DELETE FROM orders WHERE id = $1`, [context.orderId]);
  }

  if (context.clientId) {
    await database.query(`DELETE FROM notifications WHERE user_id = $1`, [
      context.clientId,
    ]);
    await database.query(`DELETE FROM bonus_accounts WHERE user_id = $1`, [
      context.clientId,
    ]);
    await database.query(`DELETE FROM audit_logs WHERE actor_user_id = $1`, [
      context.clientId,
    ]);
    await database.query(`DELETE FROM users WHERE id = $1`, [context.clientId]);
  }

  if (context.specialistId) {
    await database.query(`DELETE FROM order_assignments WHERE specialist_id = $1`, [
      context.specialistId,
    ]);
    await database.query(`DELETE FROM specialist_categories WHERE specialist_id = $1`, [
      context.specialistId,
    ]);
    await database.query(`DELETE FROM reviews WHERE specialist_id = $1`, [
      context.specialistId,
    ]);
    await database.query(`DELETE FROM specialists WHERE id = $1`, [
      context.specialistId,
    ]);
  }

  if (context.specialistUserId) {
    await database.query(`DELETE FROM users WHERE id = $1`, [
      context.specialistUserId,
    ]);
  }

  await database.query(`DELETE FROM categories WHERE id = $1`, [
    context.categoryId,
  ]);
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
  writeLine("Starting WhatsApp qualifier flow test...");
  await ensureBackendReachable();

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const databaseService = app.get(DatabaseService);
  const conversationStateService = app.get(ConversationStateService);
  const whatsappController = app.get(WhatsappController);

  let context: TestContext | null = null;
  let hasFailures = false;

  try {
    context = await createTestData(databaseService);
    writeLine(`Test phone: ${context.phone}`);

    // ТЗ раздел 2.1.1: первое сообщение запускает квалификатор и сохраняет state в Redis
    const firstResponse = await whatsappController.receiveWebhook(
      buildWebhookBody(
        context.phone,
        `Нужна услуга ${context.categorySlug}. Категория ${context.categoryName}.`,
      ),
    );
    await sleep(100);

    const firstState = await conversationStateService.getByPhone(context.phone);
    assertCondition(firstResponse.processed === 1, "First webhook must process one message");
    assertCondition(
      firstState?.step === "collect_description" ||
        firstState?.step === "collect_visit_time",
      "First state must request description or visit time",
    );
    assertCondition(
      firstState?.categoryId === context.categoryId,
      "Category must be resolved by qualifier",
    );
    writeLine("[PASS] TEST 1: Initial message classified and state saved");

    let stateBeforeVisitTime = firstState;

    if (firstState?.step === "collect_description") {
      // ТЗ раздел 2.1.1: второе сообщение собирает описание задачи
      const secondResponse = await whatsappController.receiveWebhook(
        buildWebhookBody(
          context.phone,
          "Нужно полностью убрать квартиру после ремонта и вывести строительную пыль.",
        ),
      );
      await sleep(100);

      const secondState = await conversationStateService.getByPhone(context.phone);
      assertCondition(secondResponse.processed === 1, "Second webhook must process one message");
      assertCondition(
        secondState?.step === "collect_visit_time",
        "Second state must request visit time",
      );
      assertCondition(
        Boolean(secondState?.summary?.includes("убрать квартиру")),
        "Detailed description must be persisted in state",
      );
      stateBeforeVisitTime = secondState;
      writeLine("[PASS] TEST 2: Description collected");
    } else {
      writeLine(
        "[PASS] TEST 2: Description step skipped because classifier had enough context",
      );
    }

    // ТЗ раздел 2.1.2: после времени визита создается заказ и запускается распределение
    const thirdResponse = await whatsappController.receiveWebhook(
      buildWebhookBody(context.phone, "Завтра после 15:00"),
    );
    await sleep(250);

    const bridgedState = await conversationStateService.getByPhone(context.phone);
    const orderResult = await databaseService.query<{
      id: string;
      client_id: string;
      source_channel: string;
      status: string;
      title: string;
    }>(
      `
        SELECT id, client_id, source_channel::text, status::text, title
        FROM orders
        WHERE client_id = $1
        ORDER BY created_at DESC
        LIMIT 1
      `,
      [stateBeforeVisitTime?.clientId ?? null],
    );

    const order = orderResult.rows[0];
    assertCondition(thirdResponse.processed === 1, "Third webhook must process one message");
    assertCondition(Boolean(order?.id), "Order must be created after visit time");
    assertCondition(
      order?.source_channel === "site_whatsapp",
      "Order source must be site_whatsapp for first contact",
    );
    assertCondition(order?.status === "new", "Created WhatsApp order must be new");
    assertCondition(
      bridgedState?.step === "bridged" && bridgedState.orderId === order?.id,
      "Conversation state must move to bridged with created order id",
    );

    context.clientId = order.client_id;
    context.orderId = order.id;

    const assignmentResult = await databaseService.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM order_assignments
        WHERE order_id = $1
      `,
      [order.id],
    );
    assertCondition(
      Number(assignmentResult.rows[0]?.count ?? 0) >= 1,
      "At least one assignment must be created for WhatsApp order",
    );

    writeLine(`Order ID: ${order.id}`);
    writeLine(`Client ID: ${order.client_id}`);
    writeLine(`Order title: ${order.title}`);
    writeLine("[PASS] TEST 3: Visit time collected and order created");
    writeLine("✅ All tests passed");
  } catch (error) {
    hasFailures = true;
    writeError(
      `[FAIL] ${
        error instanceof Error ? error.message : "Unknown WhatsApp qualifier flow error"
      }`,
    );
  } finally {
    await cleanup(databaseService, conversationStateService, context);
    await app.close();
    process.exitCode = hasFailures ? 1 : 0;
  }
}

const keepAliveTimer = setInterval(() => undefined, 1000);

main()
  .catch((error) => {
    writeError(
      `[FATAL] ${error instanceof Error ? error.message : "Unexpected fatal error"}`,
    );
    process.exitCode = 1;
  })
  .finally(() => {
    clearInterval(keepAliveTimer);
    setTimeout(() => {
      process.exit(process.exitCode ?? 0);
    }, 50);
  });
