import { Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";

import { AppConfigService } from "../../config/app-config.service";
import { DatabaseService } from "../../database/database.service";
import { OrdersService } from "../../orders/orders.service";
import {
  ConversationStateService,
  type WhatsappConversationState,
} from "./conversation-state.service";

type QualifierCategoryRow = {
  id: string;
  name: string;
  slug: string;
  kind: "service" | "product";
};

type QualifierClassification = {
  kind: "service" | "product";
  categoryId: string;
  categoryName: string;
  description: string;
  confidence: "high" | "medium" | "low";
};

@Injectable()
export class QualifierService {
  constructor(
    private readonly appConfigService: AppConfigService,
    private readonly conversationStateService: ConversationStateService,
    private readonly databaseService: DatabaseService,
    private readonly ordersService: OrdersService,
  ) {}

  // ТЗ раздел 2.1.1: system prompt для квалификатора, который имитирует живого человека
  getSystemPrompt() {
    return [
      "Ты — вежливый квалификатор ECO-SERVICE в WhatsApp.",
      "Твоя задача — быстро понять, что нужно клиенту: услуга или товар, подобрать категорию из доступного списка и собрать минимальные данные для создания заявки.",
      "Обязательно собери: направление, краткое описание ситуации и удобное время визита или приезда.",
      "Отвечай коротко, дружелюбно и как живой человек. Не используй технические термины и не задавай лишних вопросов.",
      "Верни JSON с полями: kind, categoryId, categoryName, description, confidence.",
    ].join(" ");
  }

  // ТЗ раздел 2.1.1: квалификация входящего сообщения WhatsApp
  async handleInboundText(phone: string, text: string) {
    const normalizedPhone = normalizePhone(phone);
    const trimmedText = text.trim();
    const existingState =
      await this.conversationStateService.getByPhone(normalizedPhone);

    if (existingState?.step === "collect_visit_time") {
      const order = await this.createOrderFromQualification(
        existingState,
        trimmedText,
      );
      await this.conversationStateService.save({
        ...existingState,
        preferredVisitAt: trimmedText,
        orderId: order.id,
        step: "bridged",
        lastInboundText: trimmedText,
      });

      return {
        handled: true,
        replies: [
          `Спасибо. Заявка ${order.orderNumber} создана и уже передана специалистам.`,
          "Как только заявку примут, я пришлю подтверждение и ссылку на приложение ECO-SERVICE.",
        ],
        orderId: order.id,
      };
    }

    if (existingState?.step === "collect_description") {
      await this.conversationStateService.save({
        ...existingState,
        summary: trimmedText,
        step: "collect_visit_time",
        lastInboundText: trimmedText,
      });

      return {
        handled: true,
        replies: [
          `Принято. По категории «${existingState.categoryName}» я записала суть задачи.`,
          "Подскажите, пожалуйста, когда вам удобно принять специалиста?",
        ],
        orderId: null,
      };
    }

    const categories = await this.loadCategories();
    const classification = await this.classifyMessage(trimmedText, categories);
    if (!classification) {
      return {
        handled: true,
        replies: [
          "Я помогу оформить заявку. Напишите, пожалуйста, какая услуга или товар вам нужны и в чем суть ситуации.",
        ],
        orderId: null,
      };
    }

    const client = await this.resolveClient(normalizedPhone);
    const shouldAskDescription =
      classification.description.trim().length < 12 ||
      classification.confidence === "low";

    await this.conversationStateService.save({
      phone: normalizedPhone,
      clientId: client.id,
      cityId: client.cityId,
      sourceChannel: client.isExisting ? "repeat_whatsapp" : "site_whatsapp",
      step: shouldAskDescription ? "collect_description" : "collect_visit_time",
      kind: classification.kind,
      categoryId: classification.categoryId,
      categoryName: classification.categoryName,
      summary: classification.description,
      preferredVisitAt: null,
      orderId: null,
      lastInboundText: trimmedText,
    });

    const intro = client.isExisting
      ? `Вижу вас в системе ECO-SERVICE. Ваш бонусный баланс: ${client.bonusLabel}.`
      : "Спасибо за обращение в ECO-SERVICE.";

    return {
      handled: true,
      replies: shouldAskDescription
        ? [
            intro,
            `Поняла направление: «${classification.categoryName}». Опишите, пожалуйста, задачу чуть подробнее.`,
          ]
        : [
            intro,
            `Поняла направление: «${classification.categoryName}».`,
            "Подскажите, пожалуйста, когда вам удобно принять специалиста?",
          ],
      orderId: null,
    };
  }

  // ТЗ раздел 2.1.2: после квалификации создается заявка в системе
  private async createOrderFromQualification(
    state: WhatsappConversationState,
    preferredVisitAtLabel: string,
  ) {
    const preferredVisitAt = parsePreferredVisitAt(preferredVisitAtLabel);
    const title = `WhatsApp заявка: ${state.categoryName}`;
    const description = `${state.summary}\nУдобное время: ${preferredVisitAtLabel}`;
    const firstOrderDiscountApplied = !(await this.hasClientOrders(
      state.clientId,
    ));

    return this.ordersService.createOrder({
      clientId: state.clientId,
      categoryId: state.categoryId,
      channel: state.sourceChannel,
      title,
      description,
      cityId: state.cityId,
      street: "Не указан",
      fullAddress: undefined,
      preferredVisitAt: preferredVisitAt ?? undefined,
      firstOrderDiscountApplied,
    });
  }

  private async classifyMessage(
    text: string,
    categories: QualifierCategoryRow[],
  ): Promise<QualifierClassification | null> {
    const openAiResult = await this.classifyWithOpenAi(text, categories);
    if (openAiResult) {
      return openAiResult;
    }

    return this.classifyFallback(text, categories);
  }

  private async classifyWithOpenAi(
    text: string,
    categories: QualifierCategoryRow[],
  ): Promise<QualifierClassification | null> {
    try {
      const response = await fetch("https://api.openai.com/v1/responses", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.appConfigService.openAiApiKey}`,
        },
        body: JSON.stringify({
          model: this.appConfigService.openAiModel,
          input: [
            {
              role: "system",
              content: [
                {
                  type: "input_text",
                  text: this.getSystemPrompt(),
                },
              ],
            },
            {
              role: "user",
              content: [
                {
                  type: "input_text",
                  text: `Категории: ${categories
                    .map(
                      (category) =>
                        `${category.id}|${category.name}|${category.kind}`,
                    )
                    .join("; ")}\nСообщение клиента: ${text}`,
                },
              ],
            },
          ],
        }),
      });

      if (!response.ok) {
        return null;
      }

      const payload = (await response.json()) as {
        output_text?: string;
      };
      const parsed = JSON.parse(
        payload.output_text ?? "{}",
      ) as Partial<QualifierClassification>;
      if (!parsed.categoryId || !parsed.categoryName || !parsed.kind) {
        return null;
      }

      return {
        kind: parsed.kind,
        categoryId: parsed.categoryId,
        categoryName: parsed.categoryName,
        description: parsed.description?.trim() || text,
        confidence:
          parsed.confidence === "low"
            ? "low"
            : parsed.confidence === "medium"
              ? "medium"
              : "high",
      };
    } catch {
      return null;
    }
  }

  private classifyFallback(
    text: string,
    categories: QualifierCategoryRow[],
  ): QualifierClassification | null {
    const normalizedText = text.toLowerCase();
    const matched =
      categories.find((category) =>
        normalizedText.includes(category.slug.toLowerCase()),
      ) ??
      categories.find((category) =>
        normalizedText.includes(category.name.toLowerCase()),
      );

    if (!matched) {
      return null;
    }

    return {
      kind: matched.kind,
      categoryId: matched.id,
      categoryName: matched.name,
      description: text,
      confidence: "medium",
    };
  }

  private async loadCategories() {
    const result = await this.databaseService.query<QualifierCategoryRow>(
      `
        SELECT id::text, name, slug, kind::text AS kind
        FROM categories
        WHERE is_active = TRUE
        ORDER BY name ASC
      `,
    );

    return result.rows;
  }

  private async resolveClient(phone: string) {
    const existing = await this.databaseService.query<{
      id: string;
      city_id: string | null;
      bonus_balance: number | null;
    }>(
      `
        SELECT
          users.id,
          users.city_id::text,
          bonus_accounts.balance AS bonus_balance
        FROM users
        LEFT JOIN bonus_accounts ON bonus_accounts.user_id = users.id
        WHERE users.phone = $1
          AND users.role = 'client'::user_role
        LIMIT 1
      `,
      [phone],
    );

    const firstCity = await this.databaseService.query<{ id: string }>(
      `
        SELECT id::text
        FROM cities
        WHERE is_active = TRUE
        ORDER BY name ASC
        LIMIT 1
      `,
    );
    const fallbackCityId = firstCity.rows[0]?.id ?? null;

    if (existing.rows[0]) {
      return {
        id: existing.rows[0].id,
        cityId: existing.rows[0].city_id ?? fallbackCityId ?? "",
        bonusLabel: `${Number(existing.rows[0].bonus_balance ?? 0)} тг`,
        isExisting: true,
      };
    }

    const clientId = randomUUID();
    await this.databaseService.withTransaction(async (client) => {
      await client.query(
        `
          INSERT INTO users (
            id,
            role,
            phone,
            full_name,
            city_id,
            is_active
          ) VALUES ($1, 'client'::user_role, $2, $3, $4, TRUE)
        `,
        [clientId, phone, "Клиент WhatsApp", fallbackCityId],
      );

      await client.query(
        `
          INSERT INTO bonus_accounts (
            id,
            user_id,
            balance
          ) VALUES ($1, $2, 0)
        `,
        [randomUUID(), clientId],
      );
    });

    return {
      id: clientId,
      cityId: fallbackCityId ?? "",
      bonusLabel: "0 тг",
      isExisting: false,
    };
  }

  private async hasClientOrders(clientId: string) {
    const result = await this.databaseService.query<{ count: string }>(
      `
        SELECT COUNT(*)::text AS count
        FROM orders
        WHERE client_id = $1
      `,
      [clientId],
    );

    return Number(result.rows[0]?.count ?? 0) > 0;
  }
}

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return `+${digits}`;
}

function parsePreferredVisitAt(raw: string) {
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}
