import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { OrdersService } from "../orders/orders.service";
import { RedisService } from "../redis/redis.service";
import type { OrderAssignmentSummary } from "../orders/orders.types";

const JOBS_ZSET_KEY = "eco-service:jobs";
const JOB_PREFIX = "eco-service:job:";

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

type TestContext = {
  cityId: string;
  categoryId: string;
  clientUserId: string;
  specialistAId: string;
  specialistBId: string;
  specialistCId: string;
  specialistAUserId: string;
  specialistBUserId: string;
  specialistCUserId: string;
  routingRuleId: string;
  createdOrderIds: string[];
  historicalOrderIds: string[];
  createdNotificationUserIds: string[];
};

function assertCondition(condition: unknown, message: string) {
  if (!condition) {
    throw new Error(message);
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
  const clientUserId = randomUUID();
  const specialistAUserId = randomUUID();
  const specialistBUserId = randomUUID();
  const specialistCUserId = randomUUID();
  const specialistAId = randomUUID();
  const specialistBId = randomUUID();
  const specialistCId = randomUUID();
  const routingRuleId = randomUUID();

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
    [categoryId, "Distribution Flow Test Category", `distribution-flow-${categoryId.slice(0, 8)}`],
  );

  await database.query(
    `
      INSERT INTO users (
        id,
        role,
        phone,
        email,
        full_name,
        avatar_url,
        city_id,
        is_active
      ) VALUES
        ($1, 'client'::user_role, $2, $3, $4, NULL, $5, TRUE),
        ($6, 'specialist'::user_role, $7, $8, $9, NULL, $5, TRUE),
        ($10, 'specialist'::user_role, $11, $12, $13, NULL, $5, TRUE),
        ($14, 'specialist'::user_role, $15, $16, $17, NULL, $5, TRUE)
    `,
    [
      clientUserId,
      `+7717${Math.floor(Math.random() * 10_000_000).toString().padStart(7, "0")}`,
      `client-${clientUserId}@distribution.test`,
      "Distribution Flow Client",
      cityId,
      specialistAUserId,
      `+7727${Math.floor(Math.random() * 10_000_000).toString().padStart(7, "0")}`,
      `specialist-a-${specialistAUserId}@distribution.test`,
      "Specialist A",
      specialistBUserId,
      `+7737${Math.floor(Math.random() * 10_000_000).toString().padStart(7, "0")}`,
      `specialist-b-${specialistBUserId}@distribution.test`,
      "Specialist B",
      specialistCUserId,
      `+7747${Math.floor(Math.random() * 10_000_000).toString().padStart(7, "0")}`,
      `specialist-c-${specialistCUserId}@distribution.test`,
      "Specialist C",
    ],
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
        test_period_end_at,
        last_seen_at,
        bonus_balance,
        latitude,
        longitude
      ) VALUES
        ($1, $2, 'Specialist A', 4.50, TRUE, FALSE, NULL, NOW(), 0, NULL, NULL),
        ($3, $4, 'Specialist B', 4.70, TRUE, FALSE, NULL, NOW(), 0, NULL, NULL),
        ($5, $6, 'Specialist C', 4.90, TRUE, FALSE, NULL, NOW(), 0, NULL, NULL)
    `,
    [
      specialistAId,
      specialistAUserId,
      specialistBId,
      specialistBUserId,
      specialistCId,
      specialistCUserId,
    ],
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
      ) VALUES
        ($1, $2, $3, 0, 10, 10, TRUE, NOW()),
        ($4, $5, $3, 0, 30, 30, TRUE, NOW()),
        ($6, $7, $3, 0, 60, 60, TRUE, NOW())
    `,
    [
      randomUUID(),
      specialistAId,
      categoryId,
      randomUUID(),
      specialistBId,
      randomUUID(),
      specialistCId,
    ],
  );

  await database.query(
    `
      INSERT INTO routing_rules (
        id,
        category_id,
        channel_type,
        strategy_code,
        priority_order,
        weight,
        is_active,
        settings_json,
        created_at
      ) VALUES (
        $1,
        $2,
        'whatsapp'::channel_type,
        'quota_share',
        1,
        100,
        TRUE,
        '{}'::jsonb,
        NOW()
      )
    `,
    [routingRuleId, categoryId],
  );

  const historicalOrderIds: string[] = [];
  for (let index = 0; index < 5; index += 1) {
    const orderId = randomUUID();
    const assignmentId = randomUUID();
    historicalOrderIds.push(orderId);

    await database.query(
      `
        INSERT INTO orders (
          id,
          order_number,
          client_id,
          current_specialist_id,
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
          bonus_reward,
          created_at,
          updated_at
        ) VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          'site_whatsapp'::source_channel,
          'completed'::order_status,
          'Historical B',
          'Historical order for quota_share',
          'Test street',
          'Test full address',
          NOW(),
          NULL,
          0,
          NOW(),
          NOW()
        )
      `,
      [orderId, `HF-B-${index}-${Date.now()}`, clientUserId, specialistBId, categoryId, cityId],
    );

    await database.query(
      `
        INSERT INTO order_assignments (
          id,
          order_id,
          specialist_id,
          assignment_type,
          status,
          priority,
          assigned_at,
          accepted_at
        ) VALUES (
          $1,
          $2,
          $3,
          'lead'::assignment_type,
          'completed'::assignment_status,
          0,
          NOW() - INTERVAL '2 hours',
          NOW() - INTERVAL '119 minutes'
        )
      `,
      [assignmentId, orderId, specialistBId],
    );
  }

  for (let index = 0; index < 10; index += 1) {
    const orderId = randomUUID();
    const assignmentId = randomUUID();
    historicalOrderIds.push(orderId);

    await database.query(
      `
        INSERT INTO orders (
          id,
          order_number,
          client_id,
          current_specialist_id,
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
          bonus_reward,
          created_at,
          updated_at
        ) VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          'site_whatsapp'::source_channel,
          'completed'::order_status,
          'Historical C',
          'Historical order for quota_share',
          'Test street',
          'Test full address',
          NOW(),
          NULL,
          0,
          NOW(),
          NOW()
        )
      `,
      [orderId, `HF-C-${index}-${Date.now()}`, clientUserId, specialistCId, categoryId, cityId],
    );

    await database.query(
      `
        INSERT INTO order_assignments (
          id,
          order_id,
          specialist_id,
          assignment_type,
          status,
          priority,
          assigned_at,
          accepted_at
        ) VALUES (
          $1,
          $2,
          $3,
          'lead'::assignment_type,
          'completed'::assignment_status,
          0,
          NOW() - INTERVAL '2 hours',
          NOW() - INTERVAL '119 minutes'
        )
      `,
      [assignmentId, orderId, specialistCId],
    );
  }

  return {
    cityId,
    categoryId,
    clientUserId,
    specialistAId,
    specialistBId,
    specialistCId,
    specialistAUserId,
    specialistBUserId,
    specialistCUserId,
    routingRuleId,
    createdOrderIds: [],
    historicalOrderIds,
    createdNotificationUserIds: [clientUserId],
  };
}

async function cleanupRedisJobs(redisService: RedisService, orderIds: string[]) {
  const redis = await redisService.getClient();
  const jobIds = await redis.sendCommand<string[]>(["ZRANGE", JOBS_ZSET_KEY, "0", "-1"]);

  for (const jobId of jobIds) {
    const rawJob = await redis.get(`${JOB_PREFIX}${jobId}`);
    if (!rawJob) {
      continue;
    }

    const job = JSON.parse(rawJob) as { payload?: { orderId?: string } };
    if (orderIds.includes(job.payload?.orderId ?? "")) {
      await redis.del(`${JOB_PREFIX}${jobId}`);
      await redis.zRem(JOBS_ZSET_KEY, jobId);
    }
  }
}

async function cleanupTestData(
  database: DatabaseService,
  redisService: RedisService,
  context: TestContext,
) {
  const allOrderIds = [...context.createdOrderIds, ...context.historicalOrderIds];

  if (allOrderIds.length > 0) {
    await cleanupRedisJobs(redisService, allOrderIds);
    await database.query(`DELETE FROM order_messages WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM order_completion_items WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM order_documents WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM order_attachments WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM reviews WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM bonus_operations WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM calls WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM order_assignments WHERE order_id = ANY($1::uuid[])`, [allOrderIds]);
    await database.query(`DELETE FROM orders WHERE id = ANY($1::uuid[])`, [allOrderIds]);
  }

  await database.query(
    `DELETE FROM audit_logs WHERE actor_user_id = ANY($1::uuid[])`,
    [[context.clientUserId, context.specialistAUserId, context.specialistBUserId, context.specialistCUserId]],
  );
  await database.query(
    `DELETE FROM audit_logs WHERE entity_id = ANY($1::text[])`,
    [[
      ...allOrderIds,
      context.categoryId,
      context.routingRuleId,
      context.specialistAId,
      context.specialistBId,
      context.specialistCId,
    ]],
  );
  await database.query(`DELETE FROM notifications WHERE user_id = $1`, [context.clientUserId]);
  await database.query(`DELETE FROM routing_rules WHERE id = $1`, [context.routingRuleId]);
  await database.query(
    `DELETE FROM specialist_categories WHERE specialist_id = ANY($1::uuid[])`,
    [[context.specialistAId, context.specialistBId, context.specialistCId]],
  );
  await database.query(
    `DELETE FROM specialists WHERE id = ANY($1::uuid[])`,
    [[context.specialistAId, context.specialistBId, context.specialistCId]],
  );
  await database.query(
    `DELETE FROM bonus_accounts WHERE user_id = ANY($1::uuid[])`,
    [[context.clientUserId, context.specialistAUserId, context.specialistBUserId, context.specialistCUserId]],
  );
  await database.query(
    `DELETE FROM users WHERE id = ANY($1::uuid[])`,
    [[context.clientUserId, context.specialistAUserId, context.specialistBUserId, context.specialistCUserId]],
  );
  await database.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
}

async function listAssignments(
  database: DatabaseService,
  orderId: string,
): Promise<Array<Pick<OrderAssignmentSummary, "id" | "specialistId" | "assignmentType" | "status" | "respondByAt">>> {
  const result = await database.query<{
    id: string;
    specialist_id: string | null;
    assignment_type: OrderAssignmentSummary["assignmentType"];
    status: OrderAssignmentSummary["status"];
    respond_by_at: Date | null;
  }>(
    `
      SELECT
        id,
        specialist_id,
        assignment_type,
        status,
        respond_by_at
      FROM order_assignments
      WHERE order_id = $1
      ORDER BY assigned_at ASC, priority ASC, id ASC
    `,
    [orderId],
  );

  return result.rows.map((row) => ({
    id: row.id,
    specialistId: row.specialist_id,
    assignmentType: row.assignment_type,
    status: row.status,
    respondByAt: row.respond_by_at?.toISOString() ?? null,
  }));
}

async function main() {
  process.stdout.write("Starting distribution flow test...\n");

  const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
  process.stdout.write("Application context created.\n");
  const database = app.get(DatabaseService);
  const ordersService = app.get(OrdersService);
  const redisService = app.get(RedisService);

  const context = await createTestData(database);
  process.stdout.write("Test data created.\n");
  const failures: string[] = [];

  const runTest = async (name: string, callback: () => Promise<void>) => {
    try {
      await callback();
      process.stdout.write(`[PASS] ${name}\n`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      failures.push(`${name}: ${message}`);
      process.stderr.write(`[FAIL] ${name}: ${message}\n`);
    }
  };

  try {
    await runTest("TEST 1: Sequential distribution", async () => {
      const order = await ordersService.createOrder({
        clientId: context.clientUserId,
        categoryId: context.categoryId,
        channel: "site_whatsapp",
        title: "Sequential distribution order",
        description: "Sequential flow test",
        cityId: context.cityId,
        street: "Test street",
        fullAddress: "Test street 1",
      });
      context.createdOrderIds.push(order.id);

      await sleep(500);

      const orderResult = await database.query<{ status: string }>(
        `SELECT status FROM orders WHERE id = $1 LIMIT 1`,
        [order.id],
      );
      const assignments = await listAssignments(database, order.id);
      const assignment = assignments[0];

      assertCondition(orderResult.rows[0]?.status === "new", "order.status must be new");
      assertCondition(assignments.length === 1, `expected 1 assignment, got ${assignments.length}`);
      assertCondition(assignment.specialistId === context.specialistAId, "first assignment must go to Specialist A");
      assertCondition(assignment.assignmentType === "lead", `expected assignment_type=lead, got ${assignment.assignmentType}`);
      assertCondition(assignment.status === "new", `expected assignment.status=new, got ${assignment.status}`);
      assertCondition(Boolean(assignment.respondByAt), "respond_by_at must be set");

      process.stdout.write(`Order ID: ${order.id}\n`);
      process.stdout.write(`Assignment ID: ${assignment.id}\n`);
      process.stdout.write(`Specialist ID: ${assignment.specialistId}\n`);
      process.stdout.write(`respond_by_at: ${assignment.respondByAt ?? "null"}\n`);
    });

    await runTest("TEST 2: Broadcast distribution", async () => {
      await database.query(
        `
          UPDATE routing_rules
          SET
            strategy_code = 'fastest_response'::strategy_code,
            weight = 100,
            is_active = TRUE
          WHERE id = $1
        `,
        [context.routingRuleId],
      );

      const order = await ordersService.createOrder({
        clientId: context.clientUserId,
        categoryId: context.categoryId,
        channel: "site_whatsapp",
        title: "Broadcast distribution order",
        description: "Broadcast flow test",
        cityId: context.cityId,
        street: "Broadcast street",
        fullAddress: "Broadcast street 2",
      });
      context.createdOrderIds.push(order.id);

      await sleep(500);

      const assignments = await listAssignments(database, order.id);
      assertCondition(assignments.length === 3, `expected 3 assignments, got ${assignments.length}`);
      assertCondition(
        assignments.every((assignment) => assignment.assignmentType === "broadcast"),
        "all assignments must have assignment_type=broadcast",
      );
      assertCondition(
        assignments.every((assignment) => assignment.status === "new"),
        "all broadcast assignments must have status=new",
      );

      process.stdout.write(`Broadcast assignments created: ${assignments.length}\n`);

      await runTest("TEST 3: Accept and cancel others", async () => {
        const firstAssignment = assignments[0];
        await ordersService.acceptAssignment(order.id, firstAssignment.id);
        await sleep(500);

        const refreshedAssignments = await listAssignments(database, order.id);
        const accepted = refreshedAssignments.find((assignment) => assignment.id === firstAssignment.id);
        const cancelled = refreshedAssignments.filter((assignment) => assignment.id !== firstAssignment.id);

        assertCondition(accepted?.status === "accepted", "first assignment must be accepted");
        assertCondition(
          cancelled.every((assignment) => assignment.status === "cancelled"),
          "remaining assignments must be cancelled",
        );

        process.stdout.write(
          `Assignment statuses: ${JSON.stringify(
            refreshedAssignments.map((assignment) => ({
              id: assignment.id,
              status: assignment.status,
            })),
          )}\n`,
        );
      });
    });
  } finally {
    await cleanupTestData(database, redisService, context);
    await app.close();
    process.stdout.write("Cleanup completed.\n");
  }

  if (failures.length > 0) {
    process.stderr.write("[FAIL] Tests failed\n");
    for (const failure of failures) {
      process.stderr.write(`- ${failure}\n`);
    }
    process.exitCode = 1;
    return;
  }

  process.stdout.write("[PASS] All tests passed\n");
}

const keepAliveTimer = setInterval(() => undefined, 1000);

main()
  .catch((error) => {
    const message = error instanceof Error ? error.stack ?? error.message : String(error);
    process.stderr.write(`[FAIL] Unhandled error: ${message}\n`);
    process.exitCode = 1;
  })
  .finally(() => {
    clearInterval(keepAliveTimer);
    setTimeout(() => {
      process.exit(process.exitCode ?? 0);
    }, 50);
  });
