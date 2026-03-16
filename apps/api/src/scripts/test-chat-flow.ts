import "reflect-metadata";

import { io, type Socket } from "socket.io-client";
import { NestFactory } from "@nestjs/core";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { JwtService } from "../auth/jwt.service";
import { OrdersService } from "../orders/orders.service";

type TestContext = {
  cityId: string;
  categoryId: string;
  clientUserId: string;
  specialistUserId: string;
  specialistId: string;
  orderId: string;
  assignmentId: string;
};

type EventResult<T> = {
  name: string;
  payload: T;
};

const BACKEND_URL = process.env.ECO_SERVICE_BACKEND_URL ?? "http://localhost:3020";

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
  const response = await fetch(`${BACKEND_URL}/api/v1/health`);
  if (!response.ok) {
    throw new Error(`Backend health check failed with status ${response.status}`);
  }
}

async function createTestData(
  database: DatabaseService,
  ordersService: OrdersService,
): Promise<TestContext> {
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
  const specialistUserId = randomUUID();
  const specialistId = randomUUID();

  // ТЗ раздел 3.4 пункт 1: тестовый order для realtime-чата создается на реальных сервисах проекта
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
    [categoryId, "Chat Flow Test Category", `chat-flow-${categoryId.slice(0, 8)}`],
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
      ($6, 'specialist'::user_role, $7, $8, $9, NULL, $5, TRUE)
    `,
    [
      clientUserId,
      `+7707${Date.now().toString().slice(-7)}`,
      `client-${clientUserId.slice(0, 8)}@example.com`,
      "Chat Flow Client",
      cityId,
      specialistUserId,
      `+7708${Date.now().toString().slice(-7)}`,
      `specialist-${specialistUserId.slice(0, 8)}@example.com`,
      "Chat Flow Specialist",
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
        bonus_balance
      ) VALUES (
        $1,
        $2,
        $3,
        4.9,
        TRUE,
        FALSE,
        NULL,
        NOW(),
        0
      )
    `,
    [specialistId, specialistUserId, "Realtime chat test specialist"],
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

  const order = await ordersService.createOrder({
    clientId: clientUserId,
    categoryId,
    cityId,
    channel: "mobile_app",
    title: "Realtime chat test order",
    description: "Order created for websocket chat verification.",
    street: "Test street",
    fullAddress: "Test street 1",
    priceType: "range",
    priceFrom: 1000,
    priceTo: 2000,
    bonusReward: 0,
  });

  const assignments = await ordersService.listAssignments(order.id);
  const assignment = assignments[0];

  assertCondition(assignment, "No assignment created for chat flow test");
  assertCondition(
    assignment.specialistId === specialistId,
    "Chat flow assignment was not created for the seeded specialist",
  );

  return {
    cityId,
    categoryId,
    clientUserId,
    specialistUserId,
    specialistId,
    orderId: order.id,
    assignmentId: assignment.id,
  };
}

async function cleanup(database: DatabaseService, context: TestContext | null) {
  if (!context) {
    return;
  }

  await database.query(
    `
      DELETE FROM audit_logs
      WHERE entity_id = ANY($1::text[])
         OR actor_user_id = ANY($2::uuid[])
    `,
    [
      [context.orderId, context.assignmentId, context.categoryId, context.specialistId],
      [context.clientUserId, context.specialistUserId],
    ],
  );

  await database.query(`DELETE FROM notifications WHERE user_id = ANY($1::uuid[])`, [
    [context.clientUserId, context.specialistUserId],
  ]);
  await database.query(`DELETE FROM order_messages WHERE order_id = $1`, [context.orderId]);
  await database.query(`DELETE FROM order_assignments WHERE order_id = $1`, [context.orderId]);
  await database.query(`DELETE FROM orders WHERE id = $1`, [context.orderId]);
  await database.query(`DELETE FROM specialist_categories WHERE specialist_id = $1`, [
    context.specialistId,
  ]);
  await database.query(`DELETE FROM specialists WHERE id = $1`, [context.specialistId]);
  await database.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [
    [context.clientUserId, context.specialistUserId],
  ]);
  await database.query(`DELETE FROM categories WHERE id = $1`, [context.categoryId]);
}

function connectSocket(token: string) {
  return io(BACKEND_URL, {
    transports: ["websocket"],
    auth: {
      token: `Bearer ${token}`,
    },
    forceNew: true,
    reconnection: false,
  });
}

async function waitForSocketConnect(socket: Socket) {
  if (socket.connected) {
    return;
  }

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const timeout = setTimeout(() => {
      socket.off("connect", handleConnect);
      socket.off("connect_error", handleError);
      rejectPromise(new Error("Socket connection timeout"));
    }, 5_000);

    const handleConnect = () => {
      clearTimeout(timeout);
      socket.off("connect_error", handleError);
      resolvePromise();
    };

    const handleError = (error: Error) => {
      clearTimeout(timeout);
      socket.off("connect", handleConnect);
      rejectPromise(error);
    };

    socket.once("connect", handleConnect);
    socket.once("connect_error", handleError);
  });
}

async function joinOrderRoom(socket: Socket, orderId: string) {
  return new Promise<{ orderId: string; joined: boolean }>((resolvePromise, rejectPromise) => {
    socket.timeout(5_000).emit("chat:join", { orderId }, (error: Error | null, response: { orderId: string; joined: boolean }) => {
      if (error) {
        rejectPromise(error);
        return;
      }

      resolvePromise(response);
    });
  });
}

async function emitTyping(socket: Socket, orderId: string, isTyping: boolean) {
  return new Promise<{ orderId: string; isTyping: boolean }>((resolvePromise, rejectPromise) => {
    socket.timeout(5_000).emit("typing", { orderId, isTyping }, (error: Error | null, response: { orderId: string; isTyping: boolean }) => {
      if (error) {
        rejectPromise(error);
        return;
      }

      resolvePromise(response);
    });
  });
}

async function emitMessage(
  socket: Socket,
  orderId: string,
  body: string,
  messageType: "text" | "file" | "image" | "video" = "text",
) {
  return new Promise<Record<string, unknown>>((resolvePromise, rejectPromise) => {
    socket.timeout(5_000).emit(
      "message:send",
      { orderId, body, messageType },
      (error: Error | null, response: Record<string, unknown>) => {
        if (error) {
          rejectPromise(error);
          return;
        }

        resolvePromise(response);
      },
    );
  });
}

async function waitForEvent<T>(
  socket: Socket,
  eventName: string,
  predicate: (payload: T) => boolean,
  timeoutMs = 5_000,
): Promise<EventResult<T>> {
  return new Promise<EventResult<T>>((resolvePromise, rejectPromise) => {
    const timeout = setTimeout(() => {
      socket.off(eventName, handleEvent);
      rejectPromise(new Error(`Timed out waiting for ${eventName}`));
    }, timeoutMs);

    const handleEvent = (payload: T) => {
      if (!predicate(payload)) {
        return;
      }

      clearTimeout(timeout);
      socket.off(eventName, handleEvent);
      resolvePromise({
        name: eventName,
        payload,
      });
    };

    socket.on(eventName, handleEvent);
  });
}

async function main() {
  writeLine("Starting websocket chat flow test...");
  await ensureBackendReachable();

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const databaseService = app.get(DatabaseService);
  const jwtService = app.get(JwtService);
  const ordersService = app.get(OrdersService);

  let context: TestContext | null = null;
  let clientSocket: Socket | null = null;
  let specialistSocket: Socket | null = null;
  let hasFailures = false;

  try {
    context = await createTestData(databaseService, ordersService);
    writeLine(`Order ID: ${context.orderId}`);
    writeLine(`Assignment ID: ${context.assignmentId}`);

    const clientToken = jwtService.issueTokens({
      userId: context.clientUserId,
      role: "client",
      phone: "+77070000010",
      fullName: "Chat Flow Client",
    }).accessToken;

    const specialistToken = jwtService.issueTokens({
      userId: context.specialistUserId,
      role: "specialist",
      phone: "+77070000011",
      fullName: "Chat Flow Specialist",
    }).accessToken;

    clientSocket = connectSocket(clientToken);
    specialistSocket = connectSocket(specialistToken);

    await waitForSocketConnect(clientSocket);
    await waitForSocketConnect(specialistSocket);
    writeLine("[PASS] TEST 1: Socket connections established");

    const clientJoin = await joinOrderRoom(clientSocket, context.orderId);
    const specialistJoin = await joinOrderRoom(specialistSocket, context.orderId);
    assertCondition(clientJoin.joined, "Client failed to join order room");
    assertCondition(specialistJoin.joined, "Specialist failed to join order room");
    writeLine("[PASS] TEST 2: Both participants joined order room");

    const clientTypingPromise = waitForEvent<{ userId: string; role: string; isTyping: boolean }>(
      clientSocket,
      "typing",
      (payload) =>
        payload.userId === context?.specialistUserId &&
        payload.role === "specialist" &&
        payload.isTyping === true,
    );

    await emitTyping(specialistSocket, context.orderId, true);
    const clientTyping = await clientTypingPromise;
    assertCondition(clientTyping.payload.isTyping === true, "Client did not receive typing event");
    writeLine("[PASS] TEST 3: Typing event delivered");

    const clientMessagePromise = waitForEvent<{ orderId: string; authorUserId: string | null; body: string }>(
      clientSocket,
      "message:received",
      (payload) =>
        payload.orderId === context?.orderId &&
        payload.authorUserId === context?.specialistUserId &&
        payload.body === "Specialist realtime message",
    );

    const sendMessageAck = await emitMessage(
      specialistSocket,
      context.orderId,
      "Specialist realtime message",
    );
    const receivedByClient = await clientMessagePromise;
    assertCondition(
      sendMessageAck.orderId === context.orderId,
      "Specialist send ack did not return the expected orderId",
    );
    assertCondition(
      receivedByClient.payload.body === "Specialist realtime message",
      "Client did not receive specialist message",
    );
    writeLine("[PASS] TEST 4: Specialist message delivered to client");

    const specialistMessagePromise = waitForEvent<{ orderId: string; authorUserId: string | null; body: string }>(
      specialistSocket,
      "message:received",
      (payload) =>
        payload.orderId === context?.orderId &&
        payload.authorUserId === context?.clientUserId &&
        payload.body === "Client realtime reply",
    );

    await emitMessage(clientSocket, context.orderId, "Client realtime reply");
    const receivedBySpecialist = await specialistMessagePromise;
    assertCondition(
      receivedBySpecialist.payload.body === "Client realtime reply",
      "Specialist did not receive client reply",
    );
    writeLine("[PASS] TEST 5: Client message delivered to specialist");

    const messages = await ordersService.listOrderMessages(context.orderId);
    assertCondition(
      messages.some(
        (message) =>
          message.authorUserId === context?.specialistUserId &&
          message.body === "Specialist realtime message",
      ),
      "Specialist realtime message was not persisted",
    );
    assertCondition(
      messages.some(
        (message) =>
          message.authorUserId === context?.clientUserId &&
          message.body === "Client realtime reply",
      ),
      "Client realtime reply was not persisted",
    );
    writeLine("[PASS] TEST 6: Realtime messages persisted in database");
  } catch (error) {
    hasFailures = true;
    writeError(`[FAIL] ${error instanceof Error ? error.message : "Unknown chat flow error"}`);
  } finally {
    clientSocket?.disconnect();
    specialistSocket?.disconnect();
    await sleep(100);
    await cleanup(databaseService, context);
    await app.close();
    writeLine(hasFailures ? "❌ Tests failed" : "✅ All tests passed");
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
