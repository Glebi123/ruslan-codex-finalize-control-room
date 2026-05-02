import { ForbiddenException, Inject, Injectable, Logger } from "@nestjs/common";

import { normalizeMojibakeText } from "../../common/mojibake.util";
import { AppConfigService } from "../../config/app-config.service";
import type {
  WhatsappMessagePreviewRequest,
  WhatsappSendMessageRequest,
} from "./whatsapp.types";
import { WhatsappReliabilityService } from "./whatsapp-reliability.service";
import {
  WhatsappTemplatesService,
  type WhatsappTemplateType,
} from "./whatsapp-templates.service";

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);
  private readonly outboundAttemptTimeoutsMs = [8000, 12000, 18000];
  private readonly outboundRetryDelayMs = 250;

  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
    private readonly templatesService: WhatsappTemplatesService,
    private readonly whatsappReliabilityService: WhatsappReliabilityService,
  ) {}

  async sendByType(input: {
    phone: string;
    type: WhatsappTemplateType;
    bodyParameters?: string[];
    buttonParameters?: string[];
  }) {
    const template = await this.templatesService.getByType(input.type);
    const metaName = template?.metaTemplateName ?? "podryadchikam";
    const langCode = template?.languageCode ?? "ru";

    console.log(
      `[WhatsApp sendByType] type="${input.type}", resolved="${metaName}", phone="${input.phone}"`,
    );

    return this.sendTemplateMessage({
      phone: input.phone,
      templateName: metaName,
      languageCode: langCode,
      bodyParameters: input.bodyParameters,
      buttonParameters: input.buttonParameters,
    });
  }

  verifyWebhookToken(mode?: string, token?: string, challenge?: string) {
    if (
      mode !== "subscribe" ||
      token !== this.appConfigService.whatsappVerifyToken ||
      !challenge
    ) {
      throw new ForbiddenException("WhatsApp webhook verification failed");
    }

    return challenge;
  }

  createMessagePreview(input: WhatsappMessagePreviewRequest) {
    const appLink = input.appLink ?? this.appConfigService.appDownloadUrl;
    const discountLabel = normalizeMojibakeText(input.discountLabel ?? "5000 тг");

    switch (input.scenario) {
      case "order_accepted":
        return {
          scenario: input.scenario,
          targetPhone: input.phone,
          text: normalizeMojibakeText(
            `Здравствуйте, ${input.customerName}. ` +
              `Ваша заявка ${input.orderNumber ?? ""} принята специалистом ${input.specialistName ?? "специалистом ECO-SERVICE"}. ` +
              `Дальше специалист сможет писать вам в этом же WhatsApp-чате.`,
          ),
        };
      case "app_invite":
        return {
          scenario: input.scenario,
          targetPhone: input.phone,
          text: normalizeMojibakeText(
            `Здравствуйте, ${input.customerName}. ` +
              `Скачайте приложение ECO-SERVICE: ${appLink}. ` +
              `В приложении доступны чат со специалистом, статусы заказа, уведомления и документы. ` +
              `Скидка на первый заказ: ${discountLabel}.`,
          ),
        };
      case "call_followup":
        return {
          scenario: input.scenario,
          targetPhone: input.phone,
          text: normalizeMojibakeText(
            `Здравствуйте, ${input.customerName}. ` +
              `После звонка по заказу ${input.orderNumber ?? ""} рекомендуем установить приложение ECO-SERVICE: ${appLink}. ` +
              `Там будут чат со специалистом, статусы, уведомления и гарантийные документы.`,
          ),
        };
      case "qc_escalation":
        return {
          scenario: input.scenario,
          targetPhone: this.appConfigService.qcWhatsappNumber,
          text: normalizeMojibakeText(
            `Эскалация в контроль качества. ` +
              `Заказ ${input.orderNumber ?? ""} не был принят в SLA и требует ручной обработки.`,
          ),
        };
    }
  }

  async sendTextMessage(input: WhatsappSendMessageRequest) {
    const normalizedText = this.ensureSafeReplyText(
      normalizeMojibakeText(input.text),
    );
    const startedAt = Date.now();

    try {
      const response = await this.fetchWithRetry(
        this.buildGraphUrl(`/v23.0/${this.appConfigService.whatsappPhoneNumberId}/messages`),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: input.phone,
            type: "text",
            text: {
              preview_url: false,
              body: normalizedText,
            },
          }),
        },
        {
          attempts:
            input.transport?.attempts ?? this.outboundAttemptTimeoutsMs.length,
          timeoutMs: input.transport?.timeoutMs,
          timeoutMsByAttempt: input.transport?.timeoutMsByAttempt,
          label: `text:${input.phone}`,
          retryDelayMs: input.transport?.retryDelayMs,
        },
      );

      const payload = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        if (this.appConfigService.envName === "development") {
          return {
            development: true,
            delivered: false,
            phone: input.phone,
            text: normalizedText,
            status: response.status,
            payload,
          };
        }

        throw new ForbiddenException({
          code: "WHATSAPP_SEND_FAILED",
          status: response.status,
          payload,
        });
      }

      const providerMessageId = this.extractProviderMessageId(payload);
      if (providerMessageId) {
        void this.whatsappReliabilityService
          .recordOutboundAccepted({
            providerMessageId,
            phone: input.phone,
            kind: input.tracking?.kind ?? "direct_send",
            eventId: input.tracking?.eventId ?? null,
          })
          .catch((trackingError) => {
            this.logger.warn(
              `[WhatsAppTransport] outbound accepted tracking failed phone=${input.phone} providerMessageId=${providerMessageId} reason=${trackingError instanceof Error ? trackingError.message : "unknown"}`,
            );
          });
      }

      this.logger.log(
        `[WhatsAppTransport] outbound text delivered phone=${input.phone} status=${response.status} elapsedMs=${Date.now() - startedAt}`,
      );
      return payload;
    } catch (error) {
      this.logger.warn(
        `[WhatsAppTransport] outbound text failed phone=${input.phone} elapsedMs=${Date.now() - startedAt} reason=${error instanceof Error ? error.message : "unknown"}`,
      );
      if (this.appConfigService.envName === "development") {
        return {
          development: true,
          delivered: false,
          phone: input.phone,
          text: normalizedText,
          reason:
            error instanceof Error
              ? error.message
              : "Unknown WhatsApp transport error",
        };
      }

      throw error;
    }
  }

  private ensureSafeReplyText(text: string) {
    const normalized = text.trim();
    const safeFallback = "Здравствуйте! Подскажите, пожалуйста, какая услуга или товар вам нужны?";
    if (!normalized) {
      return safeFallback;
    }

    const mojibakeMarkers = ["РЎ", "Рџ", "Р ", "СЃ", "С‚", "СЏ"];
    if (
      /\?{3,}/u.test(normalized) ||
      normalized.includes("\uFFFD") ||
      mojibakeMarkers.some((m) => normalized.includes(m))
    ) {
      this.logger.warn(
        `[WhatsAppTransport] suspicious outbound text replaced with safe fallback: ${normalized.slice(0, 200)}`,
      );
      return safeFallback;
    }

    return normalized;
  }

  private extractProviderMessageId(payload: Record<string, unknown>) {
    const messages = Array.isArray(payload.messages) ? payload.messages : [];
    const first = messages[0];
    if (
      first &&
      typeof first === "object" &&
      first !== null &&
      "id" in first &&
      typeof (first as { id?: unknown }).id === "string"
    ) {
      return (first as { id: string }).id;
    }

    return null;
  }

  async markMessageAsRead(messageId: string) {
    const startedAt = Date.now();

    try {
      const response = await this.fetchWithRetry(
        this.buildGraphUrl(`/v23.0/${this.appConfigService.whatsappPhoneNumberId}/messages`),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            status: "read",
            message_id: messageId,
          }),
        },
        {
          attempts: 1,
          timeoutMs: 2500,
          label: `read:${messageId}`,
        },
      );

      if (!response.ok) {
        this.logger.warn(
          `[WhatsAppTransport] mark-read failed messageId=${messageId} status=${response.status} elapsedMs=${Date.now() - startedAt}`,
        );
        return;
      }

      this.logger.log(
        `[WhatsAppTransport] mark-read sent messageId=${messageId} elapsedMs=${Date.now() - startedAt}`,
      );
    } catch (error) {
      this.logger.warn(
        `[WhatsAppTransport] mark-read error messageId=${messageId} elapsedMs=${Date.now() - startedAt} reason=${error instanceof Error ? error.message : "unknown"}`,
      );
    }
  }

  async sendTemplateMessage(input: {
    phone: string;
    templateName: string;
    languageCode?: string;
    bodyParameters?: string[];
    buttonParameters?: string[];
  }) {
    const components: unknown[] = [];
    if (input.bodyParameters && input.bodyParameters.length > 0) {
      components.push({
        type: "body",
        parameters: input.bodyParameters.map((value) => ({
          type: "text",
          text: value,
        })),
      });
    }
    if (input.buttonParameters && input.buttonParameters.length > 0) {
      input.buttonParameters.forEach((value, index) => {
        components.push({
          type: "button",
          sub_type: "url",
          index: String(index),
          parameters: [{ type: "text", text: value }],
        });
      });
    }

    try {
      const startedAt = Date.now();
      const response = await this.fetchWithRetry(
        this.buildGraphUrl(`/v23.0/${this.appConfigService.whatsappPhoneNumberId}/messages`),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: input.phone,
            type: "template",
            template: {
              name: input.templateName,
              language: { code: input.languageCode ?? "ru" },
              ...(components.length > 0 ? { components } : {}),
            },
          }),
        },
        {
          attempts: this.outboundAttemptTimeoutsMs.length,
          label: `template:${input.templateName}:${input.phone}`,
          retryDelayMs: this.outboundRetryDelayMs,
        },
      );

      const payload = (await response.json()) as Record<string, unknown>;
      console.log(
        `[WhatsApp Template] phone="${input.phone}", template="${input.templateName}", status=${response.status}, result=`,
        JSON.stringify(payload),
      );
      this.logger.log(
        `[WhatsAppTransport] outbound template delivered phone=${input.phone} template=${input.templateName} status=${response.status} elapsedMs=${Date.now() - startedAt}`,
      );

      if (!response.ok) {
        throw new ForbiddenException({
          code: "WHATSAPP_TEMPLATE_SEND_FAILED",
          status: response.status,
          payload,
        });
      }

      return payload;
    } catch (error) {
      if (this.appConfigService.envName === "development") {
        return {
          development: true,
          delivered: false,
          phone: input.phone,
          reason: error instanceof Error ? error.message : "Unknown error",
        };
      }
      throw error;
    }
  }

  async listApprovedTemplates() {
    try {
      const response = await fetch(
        this.buildGraphUrl(`/v23.0/${this.appConfigService.whatsappBusinessAccountId}/message_templates?status=APPROVED`),
        {
          headers: {
            Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
          },
        },
      );

      const payload = (await response.json()) as {
        data?: Array<{ name: string; language: string; status: string; components: unknown[] }>;
      };

      return payload.data ?? [];
    } catch {
      return [];
    }
  }

  async sendVoiceMessage(input: {
    phone: string;
    audioBuffer: Buffer;
    mimeType: string;
  }) {
    const startedAt = Date.now();

    try {
      // Step 1: Upload audio to WhatsApp Media API
      const mediaId = await this.uploadMediaToWhatsApp(input.audioBuffer, input.mimeType);

      // Step 2: Send audio message
      const response = await this.fetchWithRetry(
        this.buildGraphUrl(`/v23.0/${this.appConfigService.whatsappPhoneNumberId}/messages`),
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: input.phone,
            type: "audio",
            audio: {
              id: mediaId,
            },
          }),
        },
        {
          attempts: this.outboundAttemptTimeoutsMs.length,
          label: `voice:${input.phone}`,
          retryDelayMs: this.outboundRetryDelayMs,
        },
      );

      const payload = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        if (this.appConfigService.envName === "development") {
          return {
            development: true,
            delivered: false,
            phone: input.phone,
            status: response.status,
            payload,
          };
        }

        throw new ForbiddenException({
          code: "WHATSAPP_VOICE_SEND_FAILED",
          status: response.status,
          payload,
        });
      }

      this.logger.log(
        `[WhatsAppTransport] outbound voice delivered phone=${input.phone} status=${response.status} elapsedMs=${Date.now() - startedAt}`,
      );
      return payload;
    } catch (error) {
      this.logger.warn(
        `[WhatsAppTransport] outbound voice failed phone=${input.phone} elapsedMs=${Date.now() - startedAt} reason=${error instanceof Error ? error.message : "unknown"}`,
      );
      if (this.appConfigService.envName === "development") {
        return {
          development: true,
          delivered: false,
          phone: input.phone,
          reason:
            error instanceof Error
              ? error.message
              : "Unknown WhatsApp voice transport error",
        };
      }

      throw error;
    }
  }

  private async uploadMediaToWhatsApp(
    buffer: Buffer,
    mimeType: string,
  ): Promise<string> {
    const form = new FormData();
    form.set("messaging_product", "whatsapp");
    const audioBytes = new Uint8Array(buffer.byteLength);
    audioBytes.set(buffer);
    form.set(
      "file",
      new Blob([audioBytes.buffer], { type: mimeType }),
      `voice.${this.getFileExtensionByMime(mimeType)}`,
    );

    const response = await this.fetchWithRetry(
      this.buildGraphUrl(`/v23.0/${this.appConfigService.whatsappPhoneNumberId}/media`),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
        },
        body: form,
      },
      {
        attempts: 2,
        timeoutMs: 10_000,
        label: "media_upload",
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`WhatsApp media upload failed: ${response.status} ${errorText}`);
    }

    const payload = (await response.json()) as { id?: string };
    if (!payload.id) {
      throw new Error("WhatsApp media upload response missing id");
    }

    this.logger.log(`[WhatsAppTransport] media uploaded mediaId=${payload.id}`);
    return payload.id;
  }

  async transcribeAudioMedia(mediaId: string, mimeType = "audio/ogg") {
    const mediaUrl = await this.resolveMediaDownloadUrl(mediaId);
    if (!mediaUrl) {
      return null;
    }

    const audioBuffer = await this.downloadMediaBuffer(mediaUrl);
    if (!audioBuffer) {
      return null;
    }

    return this.transcribeAudioBuffer(audioBuffer, mimeType);
  }

  async resolveMediaDownloadUrl(mediaId: string): Promise<string | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    try {
      const response = await fetch(this.buildGraphUrl(`/v23.0/${mediaId}`), {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as {
        url?: string;
      };

      return payload.url?.trim() || null;
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  async downloadMediaBuffer(url: string): Promise<Buffer | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${this.appConfigService.whatsappApiToken}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return null;
      }

      const bytes = await response.arrayBuffer();
      return Buffer.from(bytes);
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  private buildGraphUrl(pathWithQuery: string) {
    const baseUrl = this.appConfigService.whatsappGraphBaseUrl.trim().replace(/\/+$/, "");
    const normalizedPath = pathWithQuery.startsWith("/") ? pathWithQuery : `/${pathWithQuery}`;
    return `${baseUrl}${normalizedPath}`;
  }

  private async transcribeAudioBuffer(
    audioBuffer: Buffer,
    mimeType: string,
  ): Promise<string | null> {
    if (!this.appConfigService.openAiApiKey?.trim()) {
      return null;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const form = new FormData();
      form.set("model", this.appConfigService.openAiWhisperModel);
      const audioBytes = new Uint8Array(audioBuffer.byteLength);
      audioBytes.set(audioBuffer);
      form.set(
        "file",
        new Blob([audioBytes.buffer], { type: mimeType }),
        `voice.${this.getFileExtensionByMime(mimeType)}`,
      );

      const response = await fetch(`${this.appConfigService.openAiBaseUrl}/v1/audio/transcriptions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.appConfigService.openAiApiKey}`,
        },
        body: form,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as { text?: string };
      const transcript = payload.text?.trim();
      return transcript && transcript.length > 0 ? transcript : null;
    } catch {
      clearTimeout(timeout);
      return null;
    }
  }

  private getFileExtensionByMime(mimeType: string) {
    if (mimeType.includes("mpeg")) {
      return "mp3";
    }
    if (mimeType.includes("mp4")) {
      return "mp4";
    }
    if (mimeType.includes("webm")) {
      return "webm";
    }
    if (mimeType.includes("wav")) {
      return "wav";
    }

    return "ogg";
  }

  private async fetchWithRetry(
    url: string,
    init: RequestInit,
    options?: {
      attempts?: number;
      timeoutMs?: number;
      timeoutMsByAttempt?: number[];
      label?: string;
      retryDelayMs?: number;
    },
  ) {
    let lastError: unknown = null;
    const attempts = options?.attempts ?? 3;
    const label = options?.label ?? "request";
    const retryDelayMs = options?.retryDelayMs ?? this.outboundRetryDelayMs;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const timeoutMs = this.resolveAttemptTimeoutMs(
        options?.timeoutMs,
        options?.timeoutMsByAttempt,
        attempt,
      );
      const controller = new AbortController();
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      const attemptStartedAt = Date.now();

      try {
        this.logger.log(
          `[WhatsAppTransport] send_started label=${label} attempt=${attempt}/${attempts} timeoutMs=${timeoutMs}`,
        );

        const headers = new Headers(init.headers ?? {});
        // Force a fresh TLS connection for each WhatsApp request.
        // The current VPS egress path is prone to pooled-socket resets.
        headers.set("Connection", "close");

        const response = await fetch(url, {
          ...init,
          headers,
          signal: controller.signal,
        });
        clearTimeout(timeout);

        if (attempt < attempts && this.isTransientResponseStatus(response.status)) {
          this.logger.warn(
            `[WhatsAppTransport] send_failed label=${label} attempt=${attempt}/${attempts} elapsedMs=${Date.now() - attemptStartedAt} reason=HTTP ${response.status}`,
          );
          await new Promise((resolve) =>
            setTimeout(resolve, retryDelayMs * attempt),
          );
          continue;
        }

        this.logger.log(
          `[WhatsAppTransport] send_finished label=${label} attempt=${attempt}/${attempts} status=${response.status} elapsedMs=${Date.now() - attemptStartedAt}`,
        );

        return response;
      } catch (error) {
        clearTimeout(timeout);
        const normalizedError = this.normalizeFetchError(error, timedOut, timeoutMs);
        lastError = normalizedError;
        this.logger.warn(
          `[WhatsAppTransport] send_failed label=${label} attempt=${attempt}/${attempts} elapsedMs=${Date.now() - attemptStartedAt} reason=${this.describeFetchError(normalizedError)}`,
        );
        if (attempt === attempts || !this.isTransientFetchError(normalizedError)) {
          throw normalizedError;
        }

        await new Promise((resolve) =>
          setTimeout(resolve, retryDelayMs * attempt),
        );
      }
    }

    throw lastError;
  }

  private resolveAttemptTimeoutMs(
    configuredTimeout: number | undefined,
    configuredTimeouts: number[] | undefined,
    attempt: number,
  ) {
    if (
      Array.isArray(configuredTimeouts) &&
      configuredTimeouts.length > 0
    ) {
      return configuredTimeouts[
        Math.min(attempt - 1, configuredTimeouts.length - 1)
      ];
    }

    if (typeof configuredTimeout === "number" && Number.isFinite(configuredTimeout)) {
      return configuredTimeout;
    }

    return this.outboundAttemptTimeoutsMs[
      Math.min(attempt - 1, this.outboundAttemptTimeoutsMs.length - 1)
    ];
  }

  private normalizeFetchError(
    error: unknown,
    timedOut: boolean,
    timeoutMs: number,
  ) {
    if (timedOut) {
      const timeoutError = new Error(
        `WhatsApp transport timeout after ${timeoutMs}ms`,
      );
      timeoutError.name = "AbortError";
      return timeoutError;
    }

    if (error instanceof Error) {
      return error;
    }

    const wrappedError = new Error(
      typeof error === "string" && error.trim().length > 0
        ? error
        : "Unknown fetch error",
    );
    wrappedError.name = "FetchError";
    return wrappedError;
  }

  private isTransientFetchError(error: unknown) {
    if (!(error instanceof Error)) {
      return false;
    }

    const cause = (error as Error & { cause?: { code?: string } }).cause;
    const code = cause?.code;
    return (
      error.name === "AbortError" ||
      code === "UND_ERR_CONNECT_TIMEOUT" ||
      code === "UND_ERR_HEADERS_TIMEOUT" ||
      code === "ETIMEDOUT" ||
      code === "ECONNRESET" ||
      code === "EAI_AGAIN"
    );
  }

  private describeFetchError(error: unknown) {
    if (!(error instanceof Error)) {
      return "unknown";
    }

    const cause = (error as Error & { cause?: { code?: string } }).cause;
    return [error.name, error.message, cause?.code].filter(Boolean).join(" | ");
  }

  private isTransientResponseStatus(status: number) {
    return status === 429 || status >= 500;
  }
}
