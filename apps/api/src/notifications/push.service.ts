import { Injectable } from "@nestjs/common";

import type { DevicePlatform } from "./notifications.types";

export type SendPushMessageInput = {
  deviceToken: string;
  devicePlatform: DevicePlatform;
  title: string;
  body: string;
};

export type SendPushMessageResult = {
  deliveryChannel: "push";
  delivered: boolean;
  provider: "not_configured";
};

@Injectable()
export class PushService {
  // ТЗ раздел 7.2: backend должен иметь слой push-уведомлений даже без live-провайдера
  async sendPushMessage(_input: SendPushMessageInput): Promise<SendPushMessageResult> {
    return {
      deliveryChannel: "push",
      delivered: false,
      provider: "not_configured",
    };
  }
}
