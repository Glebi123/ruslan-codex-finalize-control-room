import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { NestFactory } from "@nestjs/core";
import { config as loadEnv } from "dotenv";

import { AppModule } from "../app.module";
import { AppConfigService } from "../config/app-config.service";
import { DatabaseService } from "../database/database.service";
import { SmsService } from "../integrations/sms/sms.service";
import { WhatsappService } from "../integrations/whatsapp/whatsapp.service";

function loadEnvironment() {
  const envPath = resolve(process.cwd(), "apps/api/.env");
  if (existsSync(envPath)) {
    loadEnv({ path: envPath });
  }
}

function writeLine(message: string) {
  process.stdout.write(`${message}\n`);
}

async function cleanupRows(databaseService: DatabaseService, ids: string[]) {
  const uniqueIds = ids.filter(Boolean);
  if (uniqueIds.length === 0) {
    return;
  }

  await databaseService.query(
    "DELETE FROM notifications WHERE user_id = ANY($1::uuid[])",
    [uniqueIds],
  );
  await databaseService.query(
    "DELETE FROM audit_logs WHERE actor_user_id = ANY($1::uuid[])",
    [uniqueIds],
  );
}

async function main() {
  loadEnvironment();
  writeLine("Starting telephony webhook flow test...");

  const app = await NestFactory.create(AppModule, { logger: false });
  const databaseService = app.get(DatabaseService);
  const appConfigService = app.get(AppConfigService);
  const whatsappService = app.get(WhatsappService);
  const smsService = app.get(SmsService);

  const cityId = randomUUID();
  const categoryId = randomUUID();
  const specialistUserId = randomUUID();
  const specialistId = randomUUID();
  const specialistCategoryId = randomUUID();
  let orderId = "";
  let callId = "";
  let clientUserId = "";
  const clientPhoneForCall = `+7707${Math.floor(1000000 + Math.random() * 8999999)}`;

  const originalWhatsappSend = whatsappService.sendTextMessage.bind(whatsappService);
  const originalSmsSend = smsService.sendTextMessage.bind(smsService);

  try {
    await databaseService.query(
      `INSERT INTO cities (id, name, country_code, timezone, is_active)
       VALUES ($1, $2, $3, $4, TRUE)`,
      [cityId, `Telephony Webhook City ${cityId.slice(0, 8)}`, "KZ", "Asia/Almaty"],
    );

    await databaseService.query(
      `INSERT INTO categories (id, parent_id, name, slug, kind, is_active)
       VALUES ($1, NULL, $2, $3, 'service', TRUE)`,
      [
        categoryId,
        `Telephony Webhook ${categoryId.slice(0, 8)}`,
        `telephony-webhook-${categoryId.slice(0, 8)}`,
      ],
    );

    await databaseService.query(
      `INSERT INTO users (id, role, phone, email, full_name, avatar_url, city_id, is_active)
       VALUES ($1, 'specialist'::user_role, $2, NULL, $3, NULL, $4, TRUE)`,
      [specialistUserId, `+7707${categoryId.slice(0, 7)}`, "Webhook Specialist", cityId],
    );

    await databaseService.query(
      `INSERT INTO specialists (
         id,
         user_id,
         description,
         rating,
         is_approved,
         is_on_test_period,
         test_period_end_at,
         last_seen_at,
         bonus_balance,
         created_at,
         updated_at
       )
       VALUES (
         $1,
         $2,
         $3,
         4.8,
         TRUE,
         FALSE,
         NULL,
         NOW(),
         0,
         NOW(),
         NOW()
       )`,
      [specialistId, specialistUserId, "Telephony webhook specialist"],
    );

    await databaseService.query(
      `INSERT INTO specialist_categories (
         id,
         specialist_id,
         category_id,
         monthly_fee_amount,
         lead_share_percent,
         call_share_percent,
         is_active,
         approved_at
       )
       VALUES ($1, $2, $3, 15000, 100, 100, TRUE, NOW())`,
      [specialistCategoryId, specialistId, categoryId],
    );

    whatsappService.sendTextMessage = async () => {
      throw new Error("WhatsApp unavailable in webhook test");
    };
    smsService.sendTextMessage = async () => ({
      deliveryChannel: "sms_placeholder",
      delivered: false,
      provider: "not_configured",
    });

    app.setGlobalPrefix(appConfigService.apiPrefix);
    await app.listen(0);
    const server = app.getHttpServer() as { address(): { port: number } };
    const port = server.address().port;

    const response = await fetch(
      `http://127.0.0.1:${port}/api/v1/integrations/telephony/webhook/call-completed`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify({
          provider: "binotel",
          providerCallId: `binotel-${randomUUID()}`,
          clientPhone: clientPhoneForCall,
          clientName: "Webhook Caller",
          categoryId,
          cityId,
          transcript:
            "Клиент звонит. Адрес: Алматы, улица Абая 10. Нужно сделать клининг квартиры завтра после 15:00.",
          specialistId,
          maskedNumber: "+77000000000",
          recordingUrl: "https://example.com/recording.mp3",
          startedAt: new Date().toISOString(),
          endedAt: new Date(Date.now() + 120000).toISOString(),
          durationSeconds: 120,
          useOpenAi: false,
        }),
      },
    );

    if (!response.ok) {
      throw new Error(`Webhook request failed with status ${response.status}`);
    }

    const result = (await response.json()) as {
      orderId: string;
      callId: string;
      deliveryChannel: string;
      delivered: boolean;
      revealClientPhoneToSpecialist: boolean;
      clientPhoneVisibleToSpecialist: string | null;
    };

    orderId = result.orderId;
    callId = result.callId;

    const order = await databaseService.query(
      "SELECT id, order_number, client_id, status, source_channel FROM orders WHERE id = $1",
      [orderId],
    );
    if (order.rowCount !== 1 || order.rows[0]?.source_channel !== "direct_call") {
      throw new Error("Webhook must create a direct_call order");
    }
    clientUserId = String(order.rows[0]?.client_id ?? "");

    const call = await databaseService.query(
      "SELECT id, status, masked_number FROM calls WHERE id = $1",
      [callId],
    );
    if (call.rowCount !== 1 || call.rows[0]?.status !== "completed") {
      throw new Error("Webhook must persist a completed call");
    }

    const transcript = await databaseService.query(
      "SELECT transcript_text, summary_text FROM call_transcripts WHERE call_id = $1",
      [callId],
    );
    if (transcript.rowCount !== 1) {
      throw new Error("Webhook must persist call transcript");
    }

    const assignments = await databaseService.query(
      "SELECT specialist_id, status FROM order_assignments WHERE order_id = $1",
      [orderId],
    );
    if (assignments.rowCount !== 1 || assignments.rows[0]?.specialist_id !== specialistId) {
      throw new Error("Webhook-created order must be assigned to the specialist");
    }

    if (result.revealClientPhoneToSpecialist !== true) {
      throw new Error("Client phone must be revealed when follow-up delivery fails");
    }

    writeLine(`Order ID: ${orderId}`);
    writeLine(`Call ID: ${callId}`);
    writeLine("[PASS] TEST 1: Webhook accepted completed call payload");
    writeLine("[PASS] TEST 2: Webhook created order, call and transcript");
    writeLine("[PASS] TEST 3: Webhook triggered follow-up fallback logic");
    writeLine("✅ All tests passed");
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    writeLine(`[FATAL] ${message}`);
    process.exitCode = 1;
  } finally {
    whatsappService.sendTextMessage = originalWhatsappSend;
    smsService.sendTextMessage = originalSmsSend;

    try {
      if (callId) {
        await databaseService.query("DELETE FROM call_transcripts WHERE call_id = $1", [callId]);
        await databaseService.query("DELETE FROM calls WHERE id = $1", [callId]);
      }

      if (orderId) {
        await databaseService.query("DELETE FROM order_assignments WHERE order_id = $1", [orderId]);
        await databaseService.query("DELETE FROM order_messages WHERE order_id = $1", [orderId]);
        await databaseService.query("DELETE FROM orders WHERE id = $1", [orderId]);
      }

      await cleanupRows(databaseService, [clientUserId, specialistUserId]);
      if (clientUserId) {
        await databaseService.query("DELETE FROM bonus_accounts WHERE user_id = $1", [clientUserId]);
        await databaseService.query("DELETE FROM client_addresses WHERE client_id = $1", [clientUserId]);
        await databaseService.query("DELETE FROM users WHERE id = $1", [clientUserId]);
      }

      await databaseService.query(
        "DELETE FROM specialist_categories WHERE specialist_id = $1",
        [specialistId],
      );
      await databaseService.query("DELETE FROM specialists WHERE id = $1", [specialistId]);
      await databaseService.query("DELETE FROM users WHERE id = $1", [specialistUserId]);
      await databaseService.query("DELETE FROM categories WHERE id = $1", [categoryId]);
      await databaseService.query("DELETE FROM cities WHERE id = $1", [cityId]);
    } catch (cleanupError) {
      const message =
        cleanupError instanceof Error ? cleanupError.message : String(cleanupError);
      writeLine(`[CLEANUP FAILED] ${message}`);
      process.exitCode = 1;
    } finally {
      await app.close();
    }
  }
}

void main();
