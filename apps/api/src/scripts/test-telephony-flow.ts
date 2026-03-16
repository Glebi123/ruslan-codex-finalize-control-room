import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { NestFactory } from "@nestjs/core";
import { config as loadEnv } from "dotenv";

import { AppModule } from "../app.module";
import { DatabaseService } from "../database/database.service";
import { OrdersService } from "../orders/orders.service";
import { SmsService } from "../integrations/sms/sms.service";
import { TelephonyService } from "../integrations/telephony/telephony.service";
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

  writeLine("Starting telephony flow test...");

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  const databaseService = app.get(DatabaseService);
  const ordersService = app.get(OrdersService);
  const telephonyService = app.get(TelephonyService);
  const whatsappService = app.get(WhatsappService);
  const smsService = app.get(SmsService);

  const cityId = randomUUID();
  const categoryId = randomUUID();
  const clientUserId = randomUUID();
  const specialistUserId = randomUUID();
  const specialistId = randomUUID();
  const specialistCategoryId = randomUUID();
  let orderId = "";
  let callId = "";
  const clientPhoneForCall = `+7707${Math.floor(1000000 + Math.random() * 8999999)}`;

  const originalWhatsappSend = whatsappService.sendTextMessage.bind(whatsappService);
  const originalSmsSend = smsService.sendTextMessage.bind(smsService);

  try {
    await databaseService.query(
      `INSERT INTO cities (id, name, country_code, timezone, is_active)
       VALUES ($1, $2, $3, $4, TRUE)`,
      [cityId, `Telephony Test City ${cityId.slice(0, 8)}`, "KZ", "Asia/Almaty"],
    );

    await databaseService.query(
      `INSERT INTO categories (id, parent_id, name, slug, kind, is_active)
       VALUES ($1, NULL, $2, $3, 'service', TRUE)`,
      [
        categoryId,
        `Telephony Flow ${categoryId.slice(0, 8)}`,
        `telephony-flow-${categoryId.slice(0, 8)}`,
      ],
    );

    await databaseService.query(
      `INSERT INTO users (id, role, phone, email, full_name, avatar_url, city_id, is_active)
       VALUES ($1, 'specialist', $2, NULL, $3, NULL, $4, TRUE)`,
      [specialistUserId, `+7707${categoryId.slice(0, 7)}`, "Telephony Specialist", cityId],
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
         4.9,
         TRUE,
         FALSE,
         NULL,
         NOW(),
         0,
         NOW(),
         NOW()
       )`,
      [specialistId, specialistUserId, "Telephony specialist"],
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

    writeLine("Test data created.");

    whatsappService.sendTextMessage = async () => {
      throw new Error("WhatsApp unavailable in telephony fallback test");
    };
    smsService.sendTextMessage = async () => ({
      deliveryChannel: "sms_placeholder",
      delivered: false,
      provider: "not_configured",
    });

    const result = await telephonyService.createOrderFromCall({
      categoryId,
      cityId,
      clientPhone: clientPhoneForCall,
      specialistId,
      transcript:
        "Клиент звонит. Адрес: Алматы, улица Абая 10. Нужно сделать клининг квартиры завтра после 15:00.",
      useOpenAi: false,
      provider: "binotel",
      providerCallId: `binotel-${randomUUID()}`,
      maskedNumber: "+77000000000",
      recordingUrl: "https://example.com/recording.mp3",
      startedAt: new Date().toISOString(),
      endedAt: new Date(Date.now() + 120000).toISOString(),
      durationSeconds: 120,
    });

    orderId = result.orderId;
    callId = result.callId;

    const order = await databaseService.query(
      "SELECT id, order_number, client_id, status, source_channel, category_id FROM orders WHERE id = $1",
      [orderId],
    );
    if (order.rowCount !== 1) {
      throw new Error("Telephony order was not created");
    }

    const call = await databaseService.query(
      "SELECT id, status, masked_number, recording_url FROM calls WHERE id = $1",
      [callId],
    );
    if (call.rowCount !== 1 || call.rows[0]?.status !== "completed") {
      throw new Error("Call record was not persisted as completed");
    }

    const transcript = await databaseService.query(
      "SELECT transcript_text, summary_text, extracted_address, extracted_task FROM call_transcripts WHERE call_id = $1",
      [callId],
    );
    if (transcript.rowCount !== 1) {
      throw new Error("Call transcript was not saved");
    }

    const assignments = await databaseService.query(
      "SELECT id, specialist_id, status FROM order_assignments WHERE order_id = $1",
      [orderId],
    );
    if (assignments.rowCount !== 1 || assignments.rows[0]?.specialist_id !== specialistId) {
      throw new Error("Telephony order was not assigned to the provided specialist");
    }

    if (result.followUp.deliveryChannel !== "sms_placeholder") {
      throw new Error("Telephony fallback must use SMS placeholder when WhatsApp is unavailable");
    }
    if (result.followUp.delivered !== false) {
      throw new Error("SMS placeholder must report delivered=false");
    }
    if (result.followUp.revealClientPhoneToSpecialist !== true) {
      throw new Error("Client phone must be revealed to specialist when WhatsApp and SMS are unavailable");
    }
    if (result.followUp.clientPhoneVisibleToSpecialist !== clientPhoneForCall) {
      throw new Error("Returned visible client phone must match original call phone");
    }

    writeLine(`Order ID: ${orderId}`);
    writeLine(`Order Number: ${order.rows[0]?.order_number}`);
    writeLine(`Client ID: ${order.rows[0]?.client_id}`);
    writeLine(`Call ID: ${callId}`);
    writeLine(`Follow-up channel: ${result.followUp.deliveryChannel}`);
    writeLine(`Follow-up delivered: ${String(result.followUp.delivered)}`);
    writeLine(
      `Reveal client phone to specialist: ${String(result.followUp.revealClientPhoneToSpecialist)}`,
    );
    writeLine(
      `Visible client phone: ${String(result.followUp.clientPhoneVisibleToSpecialist)}`,
    );
    writeLine(
      `Transcript summary: ${JSON.stringify({
        summary: transcript.rows[0]?.summary_text,
        extractedAddress: transcript.rows[0]?.extracted_address,
        extractedTask: transcript.rows[0]?.extracted_task,
      })}`,
    );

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
      await databaseService.query("DELETE FROM bonus_accounts WHERE user_id = $1", [clientUserId]);
      await databaseService.query("DELETE FROM client_addresses WHERE client_id = $1", [clientUserId]);
      await databaseService.query("DELETE FROM users WHERE id = $1", [clientUserId]);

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
