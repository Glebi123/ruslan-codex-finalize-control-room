import { ForbiddenException, Inject, Injectable } from "@nestjs/common";

import { AppConfigService } from "../../config/app-config.service";
import type {
  WhatsappMessagePreviewRequest,
  WhatsappSendMessageRequest,
} from "./whatsapp.types";

@Injectable()
export class WhatsappService {
  constructor(
    @Inject(AppConfigService)
    private readonly appConfigService: AppConfigService,
  ) {}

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

  // ТЗ раздел 2.1.3: шаблоны исходящих WhatsApp-сообщений для клиента и QC
  createMessagePreview(input: WhatsappMessagePreviewRequest) {
    const appLink = input.appLink ?? this.appConfigService.appDownloadUrl;
    const discountLabel = input.discountLabel ?? "5000 тг";

    switch (input.scenario) {
      case "order_accepted":
        return {
          scenario: input.scenario,
          targetPhone: input.phone,
          text:
            `Здравствуйте, ${input.customerName}. ` +
            `Ваша заявка ${input.orderNumber ?? ""} принята специалистом ${input.specialistName ?? "ECO-SERVICE"}. ` +
            `Продолжить общение можно в приложении ECO-SERVICE: ${appLink}. ` +
            `Скидка на первый заказ: ${discountLabel}.`,
        };
      case "app_invite":
        return {
          scenario: input.scenario,
          targetPhone: input.phone,
          text:
            `Здравствуйте, ${input.customerName}. ` +
            `Скачайте приложение ECO-SERVICE: ${appLink}. ` +
            `В приложении доступны чат со специалистом, статусы заказа, уведомления и документы. ` +
            `Скидка на первый заказ: ${discountLabel}.`,
        };
      case "call_followup":
        return {
          scenario: input.scenario,
          targetPhone: input.phone,
          text:
            `Здравствуйте, ${input.customerName}. ` +
            `После звонка по заказу ${input.orderNumber ?? ""} рекомендуем установить приложение ECO-SERVICE: ${appLink}. ` +
            `Там будут чат со специалистом, статусы, уведомления и гарантийные документы.`,
        };
      case "qc_escalation":
        return {
          scenario: input.scenario,
          targetPhone: this.appConfigService.qcWhatsappNumber,
          text:
            `Эскалация в контроль качества. ` +
            `Заказ ${input.orderNumber ?? ""} не был принят в SLA и требует ручной обработки.`,
        };
    }
  }

  // ТЗ раздел 2.1.1 и 2.1.3: исходящие WhatsApp-сообщения клиенту и QC
  async sendTextMessage(input: WhatsappSendMessageRequest) {
    try {
      const response = await fetch(
        `https://graph.facebook.com/v23.0/${this.appConfigService.whatsappPhoneNumberId}/messages`,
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
              body: input.text,
            },
          }),
        },
      );

      const payload = (await response.json()) as Record<string, unknown>;
      if (!response.ok) {
        if (this.appConfigService.envName === "development") {
          return {
            development: true,
            delivered: false,
            phone: input.phone,
            text: input.text,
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

      return payload;
    } catch (error) {
      if (this.appConfigService.envName === "development") {
        return {
          development: true,
          delivered: false,
          phone: input.phone,
          text: input.text,
          reason:
            error instanceof Error
              ? error.message
              : "Unknown WhatsApp transport error",
        };
      }

      throw error;
    }
  }
}
