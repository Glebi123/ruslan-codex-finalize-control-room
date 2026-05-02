import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Logger,
  Post,
  Query,
  Req,
} from "@nestjs/common";
import type { Request } from "express";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

import { AppConfigService } from "../../config/app-config.service";

import { ConversationStateService } from "./conversation-state.service";
import { MessageProxyService } from "./message-proxy.service";
import { QualifierService } from "./qualifier.service";
import { WhatsappHistoryService } from "./whatsapp-history.service";
import { WhatsappReliabilityService } from "./whatsapp-reliability.service";
import {
  whatsappMessagePreviewSchema,
  whatsappSendMessageSchema,
} from "./whatsapp.schemas";
import { WhatsappService } from "./whatsapp.service";
import { OrdersService } from "../../orders/orders.service";
import { VoiceMessagesService } from "../../orders/voice-messages.service";
import { Public } from "../../auth/public.decorator";
@Controller("integrations/whatsapp")
export class WhatsappController {
  private readonly logger = new Logger(WhatsappController.name);
  private readonly requestAcceptedReply =
    "Я передал вашу заявку специалистам, ожидайте.";

  constructor(
    private readonly whatsappService: WhatsappService,
    private readonly qualifierService: QualifierService,
    private readonly messageProxyService: MessageProxyService,
    private readonly conversationStateService: ConversationStateService,
    private readonly whatsappHistoryService: WhatsappHistoryService,
    private readonly whatsappReliabilityService: WhatsappReliabilityService,
    private readonly ordersService: OrdersService,
    private readonly voiceMessagesService: VoiceMessagesService,
    private readonly appConfigService: AppConfigService,
  ) {}

  /**
   * Verify Meta X-Hub-Signature-256 against WHATSAPP_APP_SECRET.
   * If secret is not configured, verification is skipped (log warn once per call).
   */
  private verifyMetaSignature(
    signatureHeader: string | undefined,
    rawBody: Buffer | undefined,
  ): void {
    const appSecret = this.appConfigService.whatsappAppSecret?.trim();
    if (!appSecret) {
      this.logger.warn(
        "WHATSAPP_APP_SECRET not configured — webhook signature NOT verified.",
      );
      return;
    }
    if (!signatureHeader || !rawBody) {
      throw new ForbiddenException("Missing webhook signature");
    }
    const expected =
      "sha256=" +
      createHmac("sha256", appSecret).update(rawBody).digest("hex");
    const a = Buffer.from(signatureHeader);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new ForbiddenException("Invalid webhook signature");
    }
  }

  @Public()
  @Get("webhook")
  verifyWebhook(
    @Query("hub.mode") mode?: string,
    @Query("hub.verify_token") token?: string,
    @Query("hub.challenge") challenge?: string,
  ) {
    return this.whatsappService.verifyWebhookToken(mode, token, challenge);
  }

  @Public()
  @Post("webhook")
  async receiveWebhook(
    @Body() body: unknown,
    @Headers("x-hub-signature-256") signature: string | undefined,
    @Req() request: Request & { rawBody?: Buffer },
  ) {
    this.verifyMetaSignature(signature, request.rawBody);
    const messages = extractWhatsappMessages(body);
    const statuses = extractWhatsappStatuses(body);
    const ackSentAt = new Date();
    this.logger.log(
      `Incoming webhook received. Parsed messages: ${messages.length}, statuses: ${statuses.length}`,
    );

    void this.whatsappReliabilityService.recordWebhookAccepted(
      messages.map((message) => ({
        eventId: message.eventId,
        providerMessageId: message.messageId,
        phone: message.phone,
        source: message.source,
        receivedAt: ackSentAt,
        ackSentAt,
      })),
    );
    void this.whatsappReliabilityService.recordDeliveryStatuses(statuses);

    if (statuses.length > 0) {
      for (const status of statuses) {
        this.logger.log(
          `WhatsApp delivery status received: providerMessageId=${status.providerMessageId}, status=${status.status}, phone=${status.phone ?? "unknown"}, providerTimestamp=${status.providerTimestamp?.toISOString() ?? "none"}`,
        );
      }
    }

    void Promise.allSettled(
      messages.map((message) => this.processWebhookMessage(message)),
    ).then((results) => {
      const rejected = results.filter(
        (result) => result.status === "rejected",
      ).length;
      if (rejected > 0) {
        this.logger.warn(
          `Background WhatsApp processing finished with ${rejected} rejected task(s).`,
        );
      }
    });

    return {
      accepted: messages.length,
      statuses: statuses.length,
      processed: messages.length,
      handled: messages.length > 0 || statuses.length > 0,
    };
  }

  @Post("message-preview")
  createMessagePreview(@Body() body: unknown) {
    const parsed = whatsappMessagePreviewSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "WHATSAPP_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.whatsappService.createMessagePreview(parsed.data);
  }

  @Post("send-message")
  sendMessage(@Body() body: unknown) {
    const parsed = whatsappSendMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "WHATSAPP_VALIDATION_ERROR",
        issues: parsed.error.flatten(),
      });
    }

    return this.whatsappService.sendTextMessage(parsed.data);
  }

  @Get("templates")
  listTemplates() {
    return this.whatsappService.listApprovedTemplates();
  }

  private async processWebhookMessage(message: ExtractedWhatsappMessage) {
    const startedAt = Date.now();
    const watchdog = setTimeout(() => {
      void this.ensureFallbackReply(message);
    }, 8_000);
    this.logger.log(
      `Webhook message received: eventId=${message.eventId}, phone=${message.phone}, source=${message.source}, messageId=${message.messageId ?? "none"}`,
    );

    await this.whatsappReliabilityService.markProcessingStarted(message.eventId);

    if (message.messageId) {
      const isNewMessage =
        await this.conversationStateService.claimWebhookMessage(
          message.messageId,
        );
      if (!isNewMessage) {
        clearTimeout(watchdog);
        this.logger.warn(
          `Duplicate webhook ignored: phone=${message.phone}, messageId=${message.messageId}`,
        );
        return;
      }

      // Meta "mark as read" is optional. Disable it for now because the extra
      // outbound call can poison the transport path before the actual reply.
    }

    try {
      const existingState =
        await this.conversationStateService.getByPhone(message.phone);
      const pendingRating =
        await this.conversationStateService.getRatingRequest(message.phone);

      const fastAck = buildFastAcknowledgement({
        message,
        existingState,
        hasPendingRating: Boolean(pendingRating),
      });

      let fastAckDelivered = false;
      if (fastAck) {
        const ackStartedAt = Date.now();
        try {
          await this.sendTrackedReply({
            message,
            text: fastAck,
            kind: "fast_ack",
            transport: {
              attempts: 2,
              timeoutMsByAttempt: [1500, 2500],
              retryDelayMs: 150,
            },
          });
          fastAckDelivered = true;
          this.logger.log(
            `Fast acknowledgement sent: phone=${message.phone}, elapsedMs=${Date.now() - ackStartedAt}`,
          );
        } catch (error) {
          this.logger.warn(
            `Fast acknowledgement failed but processing will continue: phone=${message.phone}, elapsedMs=${Date.now() - ackStartedAt}, reason=${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      let inboundText: string | null = null;
      let audioBuffer: Buffer | null = null;
      let audioMimeType: string | null = null;

      if (message.source === "text") {
        inboundText = message.text;
        this.logger.log(
          `Inbound text from ${message.phone}: ${truncateForLog(inboundText)}`,
        );
      } else {
        // Download audio file from WhatsApp
        const mediaUrl = await this.whatsappService.resolveMediaDownloadUrl(message.mediaId);
        if (mediaUrl) {
          audioBuffer = await this.whatsappService.downloadMediaBuffer(mediaUrl);
          audioMimeType = message.mimeType;
        }

        // Transcribe audio
        inboundText = await this.whatsappService.transcribeAudioMedia(
          message.mediaId,
          message.mimeType,
        );

        if (!inboundText) {
          const fallbackReply =
            "Не удалось распознать голосовое. Напишите, пожалуйста, текстом.";
          await this.sendTrackedReply({
            message,
            text: fallbackReply,
            kind: "main_reply",
            transport: {
              attempts: 3,
              timeoutMsByAttempt: [1500, 2500, 3500],
              retryDelayMs: 250,
            },
          });

          this.logger.warn(
            `Audio transcription failed for ${message.phone}. Fallback reply sent.`,
          );

          if (message.messageId) {
            await this.conversationStateService.markWebhookMessageProcessed(
              message.messageId,
            );
          }
          return;
        }

        this.logger.log(
          `Inbound audio transcript from ${message.phone}: ${truncateForLog(inboundText)}`,
        );
      }

      const conversationId = existingState?.conversationId ?? randomUUID();
      const inboundHistoryRow =
        await this.whatsappHistoryService.recordInboundMessage({
          phone: message.phone,
          body: inboundText,
          whatsappMessageId: message.messageId,
          conversationId,
          orderId: existingState?.orderId ?? null,
          source:
            existingState?.step === "bridged"
              ? "bridge_inbound"
              : "qualifier_inbound",
        });

      // Save voice message to MinIO if audio was downloaded
      if (audioBuffer && audioMimeType && existingState?.orderId) {
        try {
          await this.voiceMessagesService.saveVoiceMessage({
            orderId: existingState.orderId,
            authorUserId: null, // Client from WhatsApp
            authorRole: 'client',
            audioBuffer,
            mimeType: audioMimeType,
            durationSeconds: 0, // Duration not available from WhatsApp webhook
            transcription: inboundText,
            direction: 'inbound',
          });
          this.logger.log(
            `Voice message saved to MinIO: orderId=${existingState.orderId}, phone=${message.phone}`,
          );
        } catch (error) {
          this.logger.error(
            `Failed to save voice message to MinIO: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      if (pendingRating && /^[1-5]$/.test(inboundText.trim())) {
        const rating = parseInt(inboundText.trim(), 10);
        try {
          await this.ordersService.submitWhatsappRating({
            orderId: pendingRating.orderId,
            clientId: pendingRating.clientId,
            specialistId: pendingRating.specialistId,
            rating,
          });
          await this.conversationStateService.clearRatingRequest(message.phone);

          const thankYou =
            rating >= 4
              ? `Спасибо за оценку ${rating}/5. Мы рады, что специалист вам понравился.`
              : rating === 3
                ? `Спасибо за оценку ${rating}/5. Мы приняли её к сведению и постараемся стать лучше.`
                : `Спасибо за вашу оценку ${rating}/5. Нам жаль, что что-то пошло не так. Мы разберёмся.`;

          await this.sendTrackedReply({
            message,
            text: thankYou,
            kind: "rating_reply",
          });
          await this.whatsappHistoryService.recordOutboundBotReply({
            phone: message.phone,
            body: thankYou,
            conversationId,
            orderId: pendingRating.orderId,
            source: "rating_reply",
          });
          await this.whatsappHistoryService.syncConversationToOrder({
            orderId: pendingRating.orderId,
            messageIds: [inboundHistoryRow.id],
          });
          this.logger.log(
            `[Rating] Saved rating=${rating} for orderId=${pendingRating.orderId} from ${message.phone}`,
          );

          if (message.messageId) {
            await this.conversationStateService.markWebhookMessageProcessed(
              message.messageId,
            );
          }
          return;
        } catch (error) {
          this.logger.error(
            `[Rating] Failed to save rating for ${message.phone}: ${String(error)}`,
          );
        }
      }

      const qualificationStartedAt = Date.now();
      const qualification = await this.qualifierService.handleInboundText(
        message.phone,
        inboundText,
        { conversationId },
      );

      if (qualification.mode === "bridge") {
        const proxied =
          await this.messageProxyService.proxyInboundWhatsappMessage(
            message.phone,
            inboundText,
            {
              historyMessageId: inboundHistoryRow.id,
            },
          );
        if (proxied.proxied) {
          this.logger.log(
            `Message bridged into order chat: phone=${message.phone}, orderId=${proxied.orderId}`,
          );

          if (message.messageId) {
            await this.conversationStateService.markWebhookMessageProcessed(
              message.messageId,
            );
          }
          return;
        }

        this.logger.warn(
          `Bridge was requested but active order was not found anymore: phone=${message.phone}`,
        );
      }

      this.logger.log(
        `Qualifier completed: phone=${message.phone}, replies=${qualification.replies.length}, orderId=${qualification.orderId ?? "none"}, qualifierElapsedMs=${Date.now() - qualificationStartedAt}`,
      );

      let mergedReplies = filterRepliesAfterAck(
        mergeRepliesForDelivery(qualification.replies),
        fastAckDelivered ? fastAck : null,
      );
      if (
        message.source === "text" &&
        startsWithGreetingAndHasIntent(message.text) &&
        qualification.orderId
      ) {
        mergedReplies = [this.requestAcceptedReply];
      }
      if (mergedReplies.length === 0 && fastAck && !fastAckDelivered) {
        mergedReplies = [fastAck];
        this.logger.warn(
          `No qualifier reply remained after processing; falling back to fast acknowledgement content for ${message.phone}.`,
        );
      }
      if (mergedReplies.length === 0 && !fastAckDelivered) {
        mergedReplies = [buildFallbackAcknowledgement(message)];
        this.logger.warn(
          `All reply paths exhausted with no delivery; using guaranteed fallback for ${message.phone}.`,
        );
      }
      for (const reply of mergedReplies) {
        const sendStartedAt = Date.now();
        this.logger.log(
          `Outbound reply started for ${message.phone}: replyLength=${reply.length}`,
        );
        const sendResult = await this.sendTrackedReply({
          message,
          text: reply,
          kind: "main_reply",
          transport: {
            attempts: 3,
            timeoutMsByAttempt: [2500, 4500, 6500],
            retryDelayMs: 250,
          },
        });
        this.logger.log(
          `Outbound reply finished for ${message.phone}: elapsedMs=${Date.now() - sendStartedAt}, result=${safeJsonStringify(sendResult)}`,
        );
        const outboundRow =
          await this.whatsappHistoryService.recordOutboundBotReply({
            phone: message.phone,
            body: reply,
            conversationId,
            orderId: qualification.orderId,
            source: "qualifier_reply",
          });
        if (qualification.orderId) {
          await this.whatsappHistoryService.syncConversationToOrder({
            orderId: qualification.orderId,
            messageIds: [outboundRow.id],
          });
        }
      }

      this.logger.log(
        `Webhook message finished: phone=${message.phone}, source=${message.source}, totalElapsedMs=${Date.now() - startedAt}`,
      );
      await this.whatsappReliabilityService.markProcessingFinished(
        message.eventId,
        "done",
      );

      if (message.messageId) {
        await this.conversationStateService.markWebhookMessageProcessed(
          message.messageId,
        );
      }
    } catch (error) {
      if (message.messageId) {
        await this.conversationStateService.releaseWebhookMessage(
          message.messageId,
        );
      }

      const hadFirstReply = await this.conversationStateService.hasFirstReplySent(
        message.eventId,
      );
      if (!hadFirstReply) {
        await this.conversationStateService.clearFirstReplyDispatchStarted(
          message.eventId,
        );
        await this.ensureFallbackReply(message);
      }

      this.logger.error(
        `Webhook message failed: phone=${message.phone}, source=${message.source}, reason=${error instanceof Error ? error.message : String(error)}`,
      );
      await this.whatsappReliabilityService.markProcessingFinished(
        message.eventId,
        "failed",
      );
    } finally {
      clearTimeout(watchdog);
    }
  }

  private async sendTrackedReply(input: {
    message: ExtractedWhatsappMessage;
    text: string;
    kind: "fast_ack" | "main_reply" | "rating_reply" | "watchdog_fallback";
    transport?: {
      attempts?: number;
      timeoutMs?: number;
      timeoutMsByAttempt?: number[];
      retryDelayMs?: number;
    };
  }) {
    const hadFirstReply =
      await this.conversationStateService.hasFirstReplySent(input.message.eventId);
    await this.conversationStateService.markFirstReplyDispatchStarted(
      input.message.eventId,
    );
    if (!hadFirstReply) {
      await this.whatsappReliabilityService.markFirstReplyCreated(
        input.message.eventId,
      );
    }
    await this.whatsappReliabilityService.markSendStarted(
      input.message.eventId,
      input.kind,
    );

    try {
      const result = await this.whatsappService.sendTextMessage({
        phone: input.message.phone,
        text: input.text,
        transport: input.transport,
        tracking: {
          eventId: input.message.eventId,
          kind: input.kind,
        },
      });
      await this.whatsappReliabilityService.markSendFinished(
        input.message.eventId,
        input.kind,
        "sent",
      );
      if (!hadFirstReply) {
        await this.conversationStateService.markFirstReplySent(
          input.message.eventId,
        );
      }
      return result;
    } catch (error) {
      await this.whatsappReliabilityService.markSendFinished(
        input.message.eventId,
        input.kind,
        "failed",
      );
      if (!hadFirstReply) {
        await this.conversationStateService.clearFirstReplyDispatchStarted(
          input.message.eventId,
        );
      }
      throw error;
    }
  }

  private async ensureFallbackReply(message: ExtractedWhatsappMessage) {
    const alreadyStarted =
      await this.conversationStateService.hasFirstReplyDispatchStarted(
        message.eventId,
      );
    if (alreadyStarted) {
      return;
    }

    const claimed = await this.conversationStateService.claimFallbackDispatch(
      message.eventId,
    );
    if (!claimed) {
      return;
    }

    const fallbackText = buildFallbackAcknowledgement(message);

    try {
      await this.whatsappReliabilityService.markFallbackUsed(message.eventId);
      await this.sendTrackedReply({
        message,
        text: fallbackText,
        kind: "watchdog_fallback",
        transport: {
          attempts: 3,
          timeoutMsByAttempt: [1500, 2500, 4000],
          retryDelayMs: 250,
        },
      });
      this.logger.warn(
        `Watchdog fallback reply sent: eventId=${message.eventId}, phone=${message.phone}`,
      );
    } catch (error) {
      await this.conversationStateService.releaseFallbackDispatch(
        message.eventId,
      );
      this.logger.error(
        `Watchdog fallback failed: eventId=${message.eventId}, phone=${message.phone}, reason=${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}

type ExtractedWhatsappMessage =
  | {
      eventId: string;
      messageId: string | null;
      phone: string;
      source: "text";
      text: string;
    }
  | {
      eventId: string;
      messageId: string | null;
      phone: string;
      source: "audio";
      mediaId: string;
      mimeType: string;
    };

type ExtractedWhatsappStatus = {
  providerMessageId: string;
  phone: string | null;
  status: "sent" | "delivered" | "read" | "failed";
  providerTimestamp: Date | null;
  payload: unknown;
};

function extractWhatsappMessages(body: unknown): ExtractedWhatsappMessage[] {
  const payload = body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
            audio?: { id?: string; mime_type?: string };
          }>;
        };
      }>;
    }>;
  };

  return (payload.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .flatMap((change) => change.value?.messages ?? [])
    .flatMap((message): ExtractedWhatsappMessage[] => {
      if (typeof message.from !== "string") {
        return [];
      }

      const normalizedPhone = `+${message.from.replace(/\D/g, "")}`;
      const messageId = typeof message.id === "string" ? message.id : null;
      const eventId = messageId ?? randomUUID();

      if (
        message.type === "text" &&
        typeof message.text?.body === "string" &&
        message.text.body.trim().length > 0
      ) {
        return [
          {
            eventId,
            messageId,
            phone: normalizedPhone,
            source: "text",
            text: message.text.body.trim(),
          },
        ];
      }

      if (message.type === "audio" && typeof message.audio?.id === "string") {
        return [
          {
            eventId,
            messageId,
            phone: normalizedPhone,
            source: "audio",
            mediaId: message.audio.id,
            mimeType: message.audio.mime_type ?? "audio/ogg",
          },
        ];
      }

      return [];
    });
}

function extractWhatsappStatuses(body: unknown): ExtractedWhatsappStatus[] {
  const payload = body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          statuses?: Array<{
            id?: string;
            recipient_id?: string;
            status?: string;
            timestamp?: string;
          }>;
        };
      }>;
    }>;
  };

  return (payload.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .flatMap((change) => change.value?.statuses ?? [])
    .flatMap((status): ExtractedWhatsappStatus[] => {
      if (typeof status.id !== "string") {
        return [];
      }

      if (
        status.status !== "sent" &&
        status.status !== "delivered" &&
        status.status !== "read" &&
        status.status !== "failed"
      ) {
        return [];
      }

      return [
        {
          providerMessageId: status.id,
          phone:
            typeof status.recipient_id === "string"
              ? `+${status.recipient_id.replace(/\D/g, "")}`
              : null,
          status: status.status,
          providerTimestamp: parseWhatsappTimestamp(status.timestamp),
          payload: status,
        },
      ];
    });
}

function parseWhatsappTimestamp(value: unknown) {
  if (typeof value !== "string" || value.trim().length === 0) {
    return null;
  }

  const asNumber = Number(value);
  if (!Number.isNaN(asNumber)) {
    return new Date(asNumber * 1000);
  }

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function buildFastAcknowledgement(input: {
  message: ExtractedWhatsappMessage;
  existingState: Awaited<
    ReturnType<ConversationStateService["getByPhone"]>
  >;
  hasPendingRating: boolean;
}) {
  if (input.hasPendingRating || input.existingState) {
    return null;
  }

  if (input.message.source === "audio") {
    return "Получил голосовое сообщение.";
  }

  if (isSimpleGreeting(input.message.text)) {
    return "Здравствуйте. Вас приветствует компания Eco Service. Какая услуга или товар вас интересует?";
  }

  return null;
}

function buildFallbackAcknowledgement(message: ExtractedWhatsappMessage) {
  if (message.source === "text" && startsWithGreeting(message.text)) {
    return "Здравствуйте. Вас приветствует компания Eco Service. Какая услуга или товар вас интересует?";
  }

  if (message.source === "audio") {
    return "Получил голосовое сообщение.";
  }

  return "Здравствуйте. Вас приветствует компания Eco Service. Какая услуга или товар вас интересует?";
}

function filterRepliesAfterAck(replies: string[], fastAck: string | null) {
  if (!fastAck) {
    return replies;
  }

  const normalizedAck = normalizeReplyText(fastAck);
  return replies.filter((reply) => normalizeReplyText(reply) !== normalizedAck);
}

function mergeRepliesForDelivery(replies: string[]) {
  const normalized = replies
    .map((reply) => reply.trim())
    .filter((reply) => reply.length > 0);

  if (normalized.length === 0) {
    return [];
  }

  return [normalized.join("\n\n")];
}

function normalizeReplyText(value: string) {
  return value
    .replace(/\//g, " или ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isSimpleGreeting(text: string) {
  const normalized = text.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  return [
    "привет",
    "здравствуйте",
    "здрасьте",
    "добрый день",
    "добрый вечер",
    "доброе утро",
    "салам",
    "hello",
    "hi",
  ].includes(normalized);
}

function startsWithGreeting(text: string) {
  const normalized = text.trim().toLowerCase();
  if (!normalized) {
    return false;
  }

  return [
    "здравствуйте",
    "здрасьте",
    "привет",
    "добрый день",
    "добрый вечер",
    "доброе утро",
    "салам",
    "hello",
    "hi",
  ].some(
    (greeting) =>
      normalized === greeting ||
      normalized.startsWith(`${greeting} `) ||
      normalized.startsWith(`${greeting},`) ||
      normalized.startsWith(`${greeting}!`) ||
      normalized.startsWith(`${greeting}.`),
  );
}

function isGreetingOnly(text: string) {
  return isSimpleGreeting(text);
}

function startsWithGreetingAndHasIntent(text: string) {
  return startsWithGreeting(text) && !isGreetingOnly(text);
}

function looksLikeGreetingReply(text: string) {
  const normalized = text.trim().toLowerCase();
  return (
    normalized.startsWith("здравствуйте") ||
    normalized.startsWith("добрый день") ||
    normalized.startsWith("добрый вечер") ||
    normalized.startsWith("доброе утро") ||
    normalized.startsWith("привет")
  );
}

function truncateForLog(value: string, maxLength = 120) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength)}...`;
}

function safeJsonStringify(value: unknown) {
  try {
    return JSON.stringify(value);
  } catch {
    return "[unserializable]";
  }
}



