import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
} from "@nestjs/common";

import { MessageProxyService } from "./message-proxy.service";
import { QualifierService } from "./qualifier.service";
import {
  whatsappMessagePreviewSchema,
  whatsappSendMessageSchema,
} from "./whatsapp.schemas";
import { WhatsappService } from "./whatsapp.service";

@Controller("integrations/whatsapp")
export class WhatsappController {
  constructor(
    private readonly whatsappService: WhatsappService,
    private readonly qualifierService: QualifierService,
    private readonly messageProxyService: MessageProxyService,
  ) {}

  @Get("webhook")
  verifyWebhook(
    @Query("hub.mode") mode?: string,
    @Query("hub.verify_token") token?: string,
    @Query("hub.challenge") challenge?: string,
  ) {
    return this.whatsappService.verifyWebhookToken(mode, token, challenge);
  }

  @Post("webhook")
  async receiveWebhook(@Body() body: unknown) {
    const messages = extractWhatsappMessages(body);
    const handled: Array<{
      phone: string;
      mode: "bridge" | "qualifier";
      replies: string[];
      orderId: string | null;
    }> = [];

    for (const message of messages) {
      // ТЗ раздел 2.1.4: если уже есть активная whatsapp-заявка, клиентский текст уходит в чат заказа
      const proxied = await this.messageProxyService.proxyInboundWhatsappMessage(
        message.phone,
        message.text,
      );
      if (proxied.proxied) {
        handled.push({
          phone: message.phone,
          mode: "bridge",
          replies: [],
          orderId: proxied.orderId,
        });
        continue;
      }

      // ТЗ раздел 2.1.1: иначе запускается квалификатор входящего диалога
      const qualification = await this.qualifierService.handleInboundText(
        message.phone,
        message.text,
      );
      for (const reply of qualification.replies) {
        await this.whatsappService.sendTextMessage({
          phone: message.phone,
          text: reply,
        });
      }

      handled.push({
        phone: message.phone,
        mode: "qualifier",
        replies: qualification.replies,
        orderId: qualification.orderId,
      });
    }

    return {
      processed: handled.length,
      handled,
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
}

function extractWhatsappMessages(body: unknown) {
  const payload = body as {
    entry?: Array<{
      changes?: Array<{
        value?: {
          messages?: Array<{
            from?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
    }>;
  };

  return (payload.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .flatMap((change) => change.value?.messages ?? [])
    .filter(
      (message): message is {
        from: string;
        type: string;
        text: { body: string };
      } =>
        message.type === "text" &&
        typeof message.from === "string" &&
        typeof message.text?.body === "string" &&
        message.text.body.trim().length > 0,
    )
    .map((message) => ({
      phone: `+${message.from.replace(/\D/g, "")}`,
      text: message.text.body.trim(),
    }));
}
