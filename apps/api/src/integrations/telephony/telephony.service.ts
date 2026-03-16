import { forwardRef, Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AppConfigService } from "../../config/app-config.service";
import { DatabaseService } from "../../database/database.service";
import { OrdersService } from "../../orders/orders.service";
import { AiService } from "../ai/ai.service";
import { SmsService } from "../sms/sms.service";
import { WhatsappService } from "../whatsapp/whatsapp.service";
import type {
  CompletedCallWebhookPayload,
  CompletedCallWebhookResult,
  CreateOrderFromCallRequest,
  CreateOrderFromCallResult,
  MaskedCallPreviewRequest,
  TelephonyEscalationRequest,
} from "./telephony.types";

@Injectable()
export class TelephonyService {
  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
    private readonly aiService: AiService,
    private readonly databaseService: DatabaseService,
    @Inject(forwardRef(() => OrdersService))
    private readonly ordersService: OrdersService,
    private readonly whatsappService: WhatsappService,
    private readonly smsService: SmsService,
  ) {}

  evaluateEscalation(input: TelephonyEscalationRequest) {
    const shouldEscalate = input.missedAttempts >= 3;

    return {
      orderId: input.orderId,
      missedAttempts: input.missedAttempts,
      shouldEscalate,
      escalationTarget: shouldEscalate ? this.appConfigService.callCenterNumber : null,
      provider: "binotel",
      providerApiUrl: this.appConfigService.binotelApiUrl,
    };
  }

  createMaskedCallPreview(input: MaskedCallPreviewRequest) {
    return {
      orderId: input.orderId,
      specialistId: input.specialistId,
      clientId: input.clientId,
      provider: "binotel",
      maskedNumber: input.specialistPhoneMasked,
      // ТЗ раздел 7.1 пункт 2: реальные номера скрыты, звонок идет через виртуальную телефонию.
      note: "Реальные номера клиента и специалиста скрыты. Соединение должно идти через виртуальную телефонию.",
    };
  }

  async handleCompletedCallWebhook(
    payload: CompletedCallWebhookPayload,
  ): Promise<CompletedCallWebhookResult> {
    // ТЗ раздел 2.2 пункт 2.2.1: после завершения звонка backend принимает данные провайдера
    // и создает заявку через существующий сценарий order-from-call.
    const result = await this.createOrderFromCall({
      clientPhone: payload.clientPhone,
      clientName: payload.clientName,
      categoryId: payload.categoryId,
      cityId: payload.cityId,
      transcript: payload.transcript,
      specialistId: payload.specialistId,
      provider: payload.provider ?? "binotel",
      providerCallId: payload.providerCallId,
      maskedNumber: payload.maskedNumber,
      recordingUrl: payload.recordingUrl,
      startedAt: payload.startedAt,
      endedAt: payload.endedAt,
      durationSeconds: payload.durationSeconds,
      useOpenAi: payload.useOpenAi,
    });

    return {
      received: true,
      provider: payload.provider ?? "binotel",
      providerCallId: payload.providerCallId ?? null,
      orderId: result.orderId,
      orderNumber: result.orderNumber,
      callId: result.callId,
      deliveryChannel: result.followUp.deliveryChannel,
      delivered: result.followUp.delivered,
      revealClientPhoneToSpecialist: result.followUp.revealClientPhoneToSpecialist,
      clientPhoneVisibleToSpecialist: result.followUp.clientPhoneVisibleToSpecialist,
    };
  }

  async createOrderFromCall(
    input: CreateOrderFromCallRequest,
  ): Promise<CreateOrderFromCallResult> {
    // ТЗ раздел 2.2.1: после разговора текст звонка проходит через ИИ и из него формируется заявка.
    const summary = await this.aiService.summarizeTranscript({
      transcript: input.transcript,
      sourceChannel: "direct_call",
      useOpenAi: input.useOpenAi ?? true,
    });

    const client = await this.findOrCreateClient(input.clientPhone, input.clientName);
    const preferredVisitAt = input.startedAt ?? new Date().toISOString();
    const address =
      summary.extractedAddress === "Address not found"
        ? "Адрес уточняется"
        : summary.extractedAddress;
    const task =
      summary.extractedTask === "Task not found" ? "Заявка по звонку" : summary.extractedTask;

    const order = await this.ordersService.createOrder({
      clientId: client.id,
      categoryId: input.categoryId,
      channel: "direct_call",
      cityId: input.cityId,
      title: task,
      description: input.transcript,
      street: address,
      fullAddress: address,
      preferredVisitAt,
    });

    const callId = await this.persistCall({
      input,
      orderId: order.id,
      clientId: client.id,
      transcriptSummary: summary,
    });

    const followUp = await this.sendCallFollowUp(client.phone);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      clientId: client.id,
      callId,
      transcriptSummary: {
        summary: summary.summary,
        extractedAddress: summary.extractedAddress,
        extractedTask: summary.extractedTask,
        extractedNotes: summary.extractedNotes,
        provider: summary.provider,
        model: summary.model,
      },
      followUp,
    };
  }

  private async findOrCreateClient(phone: string, clientName?: string) {
    const normalizedPhone = this.normalizePhone(phone);
    const existing = await this.databaseService.query<{
      id: string;
      phone: string;
    }>(
      `
        SELECT id, phone
        FROM users
        WHERE role = 'client'::user_role
          AND phone = $1
        LIMIT 1
      `,
      [normalizedPhone],
    );

    if (existing.rows[0]) {
      return existing.rows[0];
    }

    const userId = randomUUID();
    await this.databaseService.query(
      `
        INSERT INTO users (
          id,
          role,
          phone,
          full_name,
          is_active
        ) VALUES ($1, 'client'::user_role, $2, $3, TRUE)
      `,
      [userId, normalizedPhone, clientName?.trim() || "Клиент по звонку"],
    );

    await this.databaseService.query(
      `
        INSERT INTO bonus_accounts (
          id,
          user_id,
          balance,
          updated_at
        ) VALUES ($1, $2, 0, NOW())
      `,
      [randomUUID(), userId],
    );

    return {
      id: userId,
      phone: normalizedPhone,
    };
  }

  private async persistCall(input: {
    input: CreateOrderFromCallRequest;
    orderId: string;
    clientId: string;
    transcriptSummary: Awaited<ReturnType<AiService["summarizeTranscript"]>>;
  }) {
    const callId = randomUUID();
    const startedAt = input.input.startedAt ? new Date(input.input.startedAt) : new Date();
    const endedAt = input.input.endedAt ? new Date(input.input.endedAt) : null;

    await this.databaseService.query(
      `
        INSERT INTO calls (
          id,
          order_id,
          specialist_id,
          client_id,
          provider,
          provider_call_id,
          direction,
          status,
          masked_number,
          recording_url,
          started_at,
          ended_at,
          duration_seconds
        ) VALUES (
          $1,
          $2,
          $3,
          $4,
          $5,
          $6,
          'incoming'::call_direction,
          'completed'::call_status,
          $7,
          $8,
          $9,
          $10,
          $11
        )
      `,
      [
        callId,
        input.orderId,
        input.input.specialistId ?? null,
        input.clientId,
        input.input.provider ?? "binotel",
        input.input.providerCallId ?? null,
        input.input.maskedNumber ?? null,
        input.input.recordingUrl ?? null,
        startedAt.toISOString(),
        endedAt?.toISOString() ?? null,
        input.input.durationSeconds ?? null,
      ],
    );

    await this.databaseService.query(
      `
        INSERT INTO call_transcripts (
          id,
          call_id,
          transcript_text,
          summary_text,
          extracted_address,
          extracted_task,
          extracted_notes,
          model_name
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `,
      [
        randomUUID(),
        callId,
        input.input.transcript,
        input.transcriptSummary.summary,
        input.transcriptSummary.extractedAddress,
        input.transcriptSummary.extractedTask,
        input.transcriptSummary.extractedNotes,
        input.transcriptSummary.model,
      ],
    );

    return callId;
  }

  private async sendCallFollowUp(phone: string): Promise<CreateOrderFromCallResult["followUp"]> {
    // ТЗ раздел 2.2 пункт 2.2.2: после звонка клиенту отправляется WhatsApp, если недоступен — SMS, иначе номер открывается специалисту.
    const followUpMessage = [
      "Спасибо за звонок в ECO-SERVICE.",
      `Скачайте приложение: ${this.appConfigService.appDownloadUrl}`,
      "На первый заказ действует скидка 5000 тг.",
    ].join(" ");
    const normalizedPhone = this.normalizePhone(phone);

    try {
      await this.whatsappService.sendTextMessage({
        phone: normalizedPhone,
        text: followUpMessage,
      });

      return {
        deliveryChannel: "whatsapp",
        delivered: true,
        revealClientPhoneToSpecialist: false,
        clientPhoneVisibleToSpecialist: null,
      };
    } catch {
      const smsResult = await this.smsService.sendTextMessage({
        phone: normalizedPhone,
        text: followUpMessage,
      });

      return {
        deliveryChannel: smsResult.deliveryChannel,
        delivered: smsResult.delivered,
        revealClientPhoneToSpecialist: !smsResult.delivered,
        clientPhoneVisibleToSpecialist: smsResult.delivered ? null : normalizedPhone,
      };
    }
  }

  private normalizePhone(phone: string) {
    return phone.replace(/[^\d+]/g, "");
  }
}
