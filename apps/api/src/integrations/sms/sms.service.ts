import { Injectable } from "@nestjs/common";

export type SendSmsMessageInput = {
  phone: string;
  text: string;
};

export type SendSmsMessageResult = {
  deliveryChannel: "sms_placeholder";
  delivered: boolean;
  provider: "not_configured";
};

@Injectable()
export class SmsService {
  // ТЗ раздел 2.2 пункт 2.2.2: при отсутствии WhatsApp нужен SMS fallback.
  async sendTextMessage(_input: SendSmsMessageInput): Promise<SendSmsMessageResult> {
    return {
      deliveryChannel: "sms_placeholder",
      delivered: false,
      provider: "not_configured",
    };
  }
}
