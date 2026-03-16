import "reflect-metadata";

import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

import { AppModule } from "./src/app.module.ts";
import { DatabaseService } from "./src/database/database.service.ts";
import { OrdersService } from "./src/orders/orders.service.ts";
import { RedisService } from "./src/redis/redis.service.ts";

function loadLocalEnv() {
  const currentDir = resolve(fileURLToPath(new URL(".", import.meta.url)));
  const envPath = resolve(currentDir, ".env");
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

const JOBS_ZSET_KEY = "eco-service:jobs";
const JOB_PREFIX = "eco-service:job:";

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const database = app.get(DatabaseService);
  const ordersService = app.get(OrdersService);
  const redisService = app.get(RedisService);

  const ids = {
    cityId: randomUUID(),
    clientUserId: randomUUID(),
    categoryId: randomUUID(),
    specialistAUserId: randomUUID(),
    specialistBUserId: randomUUID(),
    specialistCUserId: randomUUID(),
    specialistAId: randomUUID(),
    specialistBId: randomUUID(),
    specialistCId: randomUUID(),
    ruleId: randomUUID(),
  };

  const createdOrderIds: string[] = [];
  const createdAssignmentIds: string[] = [];

  try {
    await database.query(
      `
        INSERT INTO cities (
          id,
          name,
          country_code,
          timezone,
          is_active,
          center_latitude,
          center_longitude
        ) VALUES ($1, $2, 'KZ', 'Asia/Almaty', TRUE, $3, $4)
      `,
      [ids.cityId, `Test City ${ids.cityId.slice(0, 8)}`, 43.222, 76.8512],
    );

    await database.query(
      `
        INSERT INTO categories (
          id,
          parent_id,
          name,
          slug,
          kind,
          is_active
        ) VALUES ($1, NULL, $2, $3, 'service'::category_kind, TRUE)
      `,
      [ids.categoryId, "Test Distribution Category", `test-distribution-${ids.categoryId.slice(0, 8)}`],
    );

    await database.query(
      `
        INSERT INTO users (
          id, role, phone, email, full_name, avatar_url, city_id, is_active
        ) VALUES
          ($1, 'client'::user_role, $2, $3, $4, NULL, $5, TRUE),
          ($6, 'specialist'::user_role, $7, $8, $9, NULL, $5, TRUE),
          ($10, 'specialist'::user_role, $11, $12, $13, NULL, $5, TRUE),
          ($14, 'specialist'::user_role, $15, $16, $17, NULL, $5, TRUE)
      `,
      [
        ids.clientUserId,
        `+7701${Math.floor(Math.random() * 1_000_0000).toString().padStart(7, "0")}`,
        `client-${ids.clientUserId}@local.test`,
        "Distribution Test Client",
        ids.cityId,
        ids.specialistAUserId,
        `+7702${Math.floor(Math.random() * 1_000_0000).toString().padStart(7, "0")}`,
        `specialist-a-${ids.specialistAUserId}@local.test`,
        "Distribution Specialist A",
        ids.specialistBUserId,
        `+7703${Math.floor(Math.random() * 1_000_0000).toString().padStart(7, "0")}`,
        `specialist-b-${ids.specialistBUserId}@local.test`,
        "Distribution Specialist B",
        ids.specialistCUserId,
        `+7704${Math.floor(Math.random() * 1_000_0000).toString().padStart(7, "0")}`,
        `specialist-c-${ids.specialistCUserId}@local.test`,
        "Distribution Specialist C",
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
          ($1, $2, 'A', 4.5, TRUE, FALSE, NULL, NOW(), 0, NULL, NULL),
          ($3, $4, 'B', 4.7, TRUE, FALSE, NULL, NOW(), 0, NULL, NULL),
          ($5, $6, 'C', 4.9, TRUE, FALSE, NULL, NOW(), 0, NULL, NULL)
      `,
      [
        ids.specialistAId,
        ids.specialistAUserId,
        ids.specialistBId,
        ids.specialistBUserId,
        ids.specialistCId,
        ids.specialistCUserId,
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
        ids.specialistAId,
        ids.categoryId,
        randomUUID(),
        ids.specialistBId,
        randomUUID(),
        ids.specialistCId,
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
        ) VALUES ($1, $2, 'whatsapp'::channel_type, 'quota_share', 1, 1, TRUE, '{}'::jsonb, NOW())
      `,
      [ids.ruleId, ids.categoryId],
    );

    // История нужна, чтобы quota_share по текущей формуле выбрала специалиста A (10%).
    // У B и C уже есть принятые заявки, у A — нет.
    for (let index = 0; index < 5; index += 1) {
      const historicalOrderId = randomUUID();
      const historicalAssignmentId = randomUUID();
      createdOrderIds.push(historicalOrderId);
      createdAssignmentIds.push(historicalAssignmentId);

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
            'Historical order B',
            'Seed for quota share',
            'Test street',
            'Test full address',
            NOW(),
            NULL,
            0,
            NOW(),
            NOW()
          )
        `,
        [
          historicalOrderId,
          `B-HIST-${index}-${Date.now()}`,
          ids.clientUserId,
          ids.specialistBId,
          ids.categoryId,
          ids.cityId,
        ],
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
            NOW() - INTERVAL '1 hour',
            NOW() - INTERVAL '59 minutes'
          )
        `,
        [historicalAssignmentId, historicalOrderId, ids.specialistBId],
      );
    }

    for (let index = 0; index < 10; index += 1) {
      const historicalOrderId = randomUUID();
      const historicalAssignmentId = randomUUID();
      createdOrderIds.push(historicalOrderId);
      createdAssignmentIds.push(historicalAssignmentId);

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
            'Historical order C',
            'Seed for quota share',
            'Test street',
            'Test full address',
            NOW(),
            NULL,
            0,
            NOW(),
            NOW()
          )
        `,
        [
          historicalOrderId,
          `C-HIST-${index}-${Date.now()}`,
          ids.clientUserId,
          ids.specialistCId,
          ids.categoryId,
          ids.cityId,
        ],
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
            NOW() - INTERVAL '1 hour',
            NOW() - INTERVAL '59 minutes'
          )
        `,
        [historicalAssignmentId, historicalOrderId, ids.specialistCId],
      );
    }

    const order = await ordersService.createOrder({
      clientId: ids.clientUserId,
      categoryId: ids.categoryId,
      channel: "site_whatsapp",
      title: "Distribution test order",
      description: "Verify auto distribution",
      cityId: ids.cityId,
      street: "Test Street",
      fullAddress: "Test Street 1",
      latitude: 43.25,
      longitude: 76.95,
    });
    createdOrderIds.push(order.id);

    await sleep(1000);

    const assignmentResult = await database.query<{
      id: string;
      specialist_id: string | null;
      respond_by_at: Date | null;
    }>(
      `
        SELECT id, specialist_id, respond_by_at
        FROM order_assignments
        WHERE order_id = $1
        ORDER BY assigned_at ASC, priority ASC
      `,
      [order.id],
    );

    const assignment = assignmentResult.rows[0];
    if (!assignment) {
      throw new Error("Assignment was not created");
    }

    if (assignment.specialist_id !== ids.specialistAId) {
      throw new Error(
        `Unexpected specialist selected. Expected ${ids.specialistAId}, got ${assignment.specialist_id}`,
      );
    }

    createdAssignmentIds.push(...assignmentResult.rows.map((row) => row.id));

    const redis = await redisService.getClient();
    const jobIds = await redis.zRange(JOBS_ZSET_KEY, 0, -1);
    let timeoutJobFound = false;

    for (const jobId of jobIds) {
      const rawJob = await redis.get(`${JOB_PREFIX}${jobId}`);
      if (!rawJob) {
        continue;
      }

      const job = JSON.parse(rawJob) as {
        payload?: { jobType?: string; orderId?: string; assignmentId?: string };
      };

      if (
        job.payload?.jobType === "assignment_timeout" &&
        job.payload.orderId === order.id &&
        job.payload.assignmentId === assignment.id
      ) {
        timeoutJobFound = true;
        break;
      }
    }

    if (!timeoutJobFound) {
      throw new Error("assignment_timeout job was not scheduled");
    }

    console.log("Order ID:", order.id);
    console.log("Assignment ID:", assignment.id);
    console.log("Specialist ID:", assignment.specialist_id);
    console.log("respond_by_at:", assignment.respond_by_at?.toISOString() ?? null);
  } finally {
    const redis = await redisService.getClient().catch(() => null);

    if (redis) {
      const jobIds = await redis.zRange(JOBS_ZSET_KEY, 0, -1);
      for (const jobId of jobIds) {
        const rawJob = await redis.get(`${JOB_PREFIX}${jobId}`);
        if (!rawJob) {
          continue;
        }

        const job = JSON.parse(rawJob) as {
          payload?: { orderId?: string };
        };

        if (createdOrderIds.includes(job.payload?.orderId ?? "")) {
          await redis.del(`${JOB_PREFIX}${jobId}`);
          await redis.zRem(JOBS_ZSET_KEY, jobId);
        }
      }
    }

    if (createdOrderIds.length > 0) {
      await database.query(`DELETE FROM order_messages WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM order_completion_items WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM order_documents WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM order_attachments WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM reviews WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM bonus_operations WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM calls WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM notifications WHERE user_id = $1`, [ids.clientUserId]);
      await database.query(`DELETE FROM order_assignments WHERE order_id = ANY($1::uuid[])`, [createdOrderIds]);
      await database.query(`DELETE FROM orders WHERE id = ANY($1::uuid[])`, [createdOrderIds]);
    }

    await database.query(`DELETE FROM routing_rules WHERE id = $1`, [ids.ruleId]);
    await database.query(`DELETE FROM specialist_categories WHERE specialist_id = ANY($1::uuid[])`, [[ids.specialistAId, ids.specialistBId, ids.specialistCId]]);
    await database.query(`DELETE FROM specialists WHERE id = ANY($1::uuid[])`, [[ids.specialistAId, ids.specialistBId, ids.specialistCId]]);
    await database.query(`DELETE FROM bonus_accounts WHERE user_id = ANY($1::uuid[])`, [[ids.clientUserId, ids.specialistAUserId, ids.specialistBUserId, ids.specialistCUserId]]);
    await database.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [[ids.clientUserId, ids.specialistAUserId, ids.specialistBUserId, ids.specialistCUserId]]);
    await database.query(`DELETE FROM categories WHERE id = $1`, [ids.categoryId]);
    await database.query(`DELETE FROM cities WHERE id = $1`, [ids.cityId]);

    await app.close();
  }
}

main()
  .then(() => {
    process.exit(0);
  })
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
