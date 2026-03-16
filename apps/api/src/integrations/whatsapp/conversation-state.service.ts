import { Injectable } from "@nestjs/common";

import { RedisService } from "../../redis/redis.service";

const CONVERSATION_STATE_TTL_SECONDS = 60 * 60;
const CONVERSATION_STATE_PREFIX = "eco-service:whatsapp:conversation:";

export type WhatsappConversationState = {
  phone: string;
  clientId: string;
  cityId: string;
  sourceChannel: "site_whatsapp" | "repeat_whatsapp";
  step: "collect_description" | "collect_visit_time" | "bridged";
  kind: "service" | "product";
  categoryId: string;
  categoryName: string;
  summary: string;
  preferredVisitAt: string | null;
  orderId: string | null;
  lastInboundText: string;
};

@Injectable()
export class ConversationStateService {
  constructor(private readonly redisService: RedisService) {}

  // ТЗ раздел 2.1.1: phone -> conversation state в Redis
  async getByPhone(phone: string): Promise<WhatsappConversationState | null> {
    const client = await this.redisService.getClient();
    const raw = await client.get(this.getKey(phone));
    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as WhatsappConversationState;
  }

  // ТЗ раздел 2.1.1: сохранение состояния диалога в Redis
  async save(state: WhatsappConversationState) {
    const client = await this.redisService.getClient();
    await client.setEx(
      this.getKey(state.phone),
      CONVERSATION_STATE_TTL_SECONDS,
      JSON.stringify(state),
    );
  }

  // ТЗ раздел 2.1.4: очистка квалификации после перевода в рабочий канал
  async clear(phone: string) {
    const client = await this.redisService.getClient();
    await client.del(this.getKey(phone));
  }

  private getKey(phone: string) {
    return `${CONVERSATION_STATE_PREFIX}${phone}`;
  }
}
