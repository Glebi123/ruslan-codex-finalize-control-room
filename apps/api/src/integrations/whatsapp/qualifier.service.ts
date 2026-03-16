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
  qualifierConfig: Record<string, unknown>;
};

type QualifierClassification = {
  kind: "service" | "product";
  categoryId: string;
  categoryName: string;
  description: string;
  confidence: "high" | "medium" | "low";
};

type Confidence = QualifierClassification["confidence"];

type TemplateContext = {
  appDownloadUrl: string;
  bonusLabel: string;
  categoryName: string;
  orderNumber: string;
  preferredVisitAt: string;
  summary: string;
};

type QualifierPromptSet = {
  categoryDetected: string;
  descriptionAccepted: string;
  fallbackUnclear: string;
  introExistingClient: string;
  introNewClient: string;
  orderCreatedPrimary: string;
  orderCreatedSecondary: string;
  askDescription: string;
  askVisitTime: string;
};

type QualifierOrderTemplateSet = {
  description: string;
  title: string;
};

type NormalizedQualifierConfig = {
  forceAskDescription: boolean;
  keywords: string[];
  minConfidenceToSkipDescription: Confidence;
  minDescriptionLength: number;
  orderTemplates: QualifierOrderTemplateSet;
  prompts: QualifierPromptSet;
};

const DEFAULT_QUALIFIER_CONFIG: NormalizedQualifierConfig = {
  keywords: [],
  minDescriptionLength: 12,
  forceAskDescription: false,
  minConfidenceToSkipDescription: "medium",
  prompts: {
    introNewClient: "Спасибо за обращение в ECO-SERVICE.",
    introExistingClient:
      "Вижу вас в системе ECO-SERVICE. Ваш бонусный баланс: {{bonusLabel}}.",
    categoryDetected: "Поняла направление: «{{categoryName}}».",
    askDescription:
      "Поняла направление: «{{categoryName}}». Опишите, пожалуйста, задачу чуть подробнее.",
    descriptionAccepted:
      "Принято. По категории «{{categoryName}}» я записала суть задачи.",
    askVisitTime:
      "Подскажите, пожалуйста, когда вам удобно принять специалиста?",
    orderCreatedPrimary:
      "Спасибо. Заявка {{orderNumber}} создана и уже передана специалистам.",
    orderCreatedSecondary:
      "Как только заявку примут, я пришлю подтверждение и ссылку на приложение ECO-SERVICE: {{appDownloadUrl}}",
    fallbackUnclear:
      "Я помогу оформить заявку. Напишите, пожалуйста, какая услуга или товар вам нужны и в чем суть ситуации.",
  },
  orderTemplates: {
    title: "WhatsApp заявка: {{categoryName}}",
    description: "{{summary}}\\nУдобное время: {{preferredVisitAt}}",
  },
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
      const categoryConfig = await this.loadCategoryConfigById(
        existingState.categoryId,
      );
      const order = await this.createOrderFromQualification(
        existingState,
        trimmedText,
        categoryConfig,
      );

      await this.conversationStateService.save({
        ...existingState,
        preferredVisitAt: trimmedText,
        orderId: order.id,
        step: "bridged",
        lastInboundText: trimmedText,
      });

      const templateContext = this.buildTemplateContext({
        appDownloadUrl: this.appConfigService.appDownloadUrl,
        bonusLabel: "0 тг",
        categoryName: existingState.categoryName,
        orderNumber: order.orderNumber,
        preferredVisitAt: trimmedText,
        summary: existingState.summary,
      });

      return {
        handled: true,
        replies: [
          renderTemplate(
            categoryConfig.prompts.orderCreatedPrimary,
            templateContext,
          ),
          renderTemplate(
            categoryConfig.prompts.orderCreatedSecondary,
            templateContext,
          ),
        ],
        orderId: order.id,
      };
    }

    if (existingState?.step === "collect_description") {
      const categoryConfig = await this.loadCategoryConfigById(
        existingState.categoryId,
      );
      await this.conversationStateService.save({
        ...existingState,
        summary: trimmedText,
        step: "collect_visit_time",
        lastInboundText: trimmedText,
      });

      const templateContext = this.buildTemplateContext({
        appDownloadUrl: this.appConfigService.appDownloadUrl,
        bonusLabel: "0 тг",
        categoryName: existingState.categoryName,
        orderNumber: "",
        preferredVisitAt: "",
        summary: trimmedText,
      });

      return {
        handled: true,
        replies: [
          renderTemplate(
            categoryConfig.prompts.descriptionAccepted,
            templateContext,
          ),
          renderTemplate(categoryConfig.prompts.askVisitTime, templateContext),
        ],
        orderId: null,
      };
    }

    const categories = await this.loadCategories();
    const classification = await this.classifyMessage(trimmedText, categories);
    if (!classification) {
      return {
        handled: true,
        replies: [DEFAULT_QUALIFIER_CONFIG.prompts.fallbackUnclear],
        orderId: null,
      };
    }

    const matchedCategory = resolveCategoryByClassification(
      classification,
      categories,
    );
    if (!matchedCategory) {
      return {
        handled: true,
        replies: [DEFAULT_QUALIFIER_CONFIG.prompts.fallbackUnclear],
        orderId: null,
      };
    }

    const categoryConfig = normalizeQualifierConfig(
      matchedCategory.qualifierConfig,
    );
    const effectiveClassification: QualifierClassification = {
      kind: matchedCategory.kind,
      categoryId: matchedCategory.id,
      categoryName: matchedCategory.name,
      description: classification.description.trim() || trimmedText,
      confidence: classification.confidence,
    };

    const client = await this.resolveClient(normalizedPhone);
    const shouldAskDescription =
      categoryConfig.forceAskDescription ||
      effectiveClassification.description.trim().length <
        categoryConfig.minDescriptionLength ||
      confidenceRank(effectiveClassification.confidence) <
        confidenceRank(categoryConfig.minConfidenceToSkipDescription);

    await this.conversationStateService.save({
      phone: normalizedPhone,
      clientId: client.id,
      cityId: client.cityId,
      sourceChannel: client.isExisting ? "repeat_whatsapp" : "site_whatsapp",
      step: shouldAskDescription ? "collect_description" : "collect_visit_time",
      kind: effectiveClassification.kind,
      categoryId: effectiveClassification.categoryId,
      categoryName: effectiveClassification.categoryName,
      summary: effectiveClassification.description,
      preferredVisitAt: null,
      orderId: null,
      lastInboundText: trimmedText,
    });

    const templateContext = this.buildTemplateContext({
      appDownloadUrl: this.appConfigService.appDownloadUrl,
      bonusLabel: client.bonusLabel,
      categoryName: effectiveClassification.categoryName,
      orderNumber: "",
      preferredVisitAt: "",
      summary: effectiveClassification.description,
    });
    const introTemplate = client.isExisting
      ? categoryConfig.prompts.introExistingClient
      : categoryConfig.prompts.introNewClient;

    return {
      handled: true,
      replies: shouldAskDescription
        ? [
            renderTemplate(introTemplate, templateContext),
            renderTemplate(categoryConfig.prompts.askDescription, templateContext),
          ]
        : [
            renderTemplate(introTemplate, templateContext),
            renderTemplate(categoryConfig.prompts.categoryDetected, templateContext),
            renderTemplate(categoryConfig.prompts.askVisitTime, templateContext),
          ],
      orderId: null,
    };
  }

  // ТЗ раздел 2.1.2: после квалификации создается заявка в системе
  private async createOrderFromQualification(
    state: WhatsappConversationState,
    preferredVisitAtLabel: string,
    config: NormalizedQualifierConfig,
  ) {
    const preferredVisitAt = parsePreferredVisitAt(preferredVisitAtLabel);
    const context = this.buildTemplateContext({
      appDownloadUrl: this.appConfigService.appDownloadUrl,
      bonusLabel: "0 тг",
      categoryName: state.categoryName,
      orderNumber: "",
      preferredVisitAt: preferredVisitAtLabel,
      summary: state.summary,
    });
    const title =
      renderTemplate(config.orderTemplates.title, context).trim() ||
      `WhatsApp заявка: ${state.categoryName}`;
    const description =
      renderTemplate(config.orderTemplates.description, context).trim() ||
      `${state.summary}\nУдобное время: ${preferredVisitAtLabel}`;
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
    if (!this.appConfigService.openAiApiKey?.trim()) {
      return null;
    }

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
    const matched = categories.find((category) => {
      const keywords = [
        category.slug.toLowerCase(),
        category.name.toLowerCase(),
        ...normalizeQualifierConfig(category.qualifierConfig).keywords.map(
          (keyword) => keyword.toLowerCase(),
        ),
      ];

      return keywords.some((keyword) => normalizedText.includes(keyword));
    });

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
    const result = await this.databaseService.query<{
      id: string;
      name: string;
      slug: string;
      kind: "service" | "product";
      qualifier_config: Record<string, unknown> | null;
    }>(
      `
        SELECT
          id::text,
          name,
          slug,
          kind::text AS kind,
          qualifier_config
        FROM categories
        WHERE is_active = TRUE
        ORDER BY name ASC
      `,
    );

    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      kind: row.kind,
      qualifierConfig: row.qualifier_config ?? {},
    }));
  }

  private async loadCategoryConfigById(categoryId: string) {
    const result = await this.databaseService.query<{
      qualifier_config: Record<string, unknown> | null;
    }>(
      `
        SELECT qualifier_config
        FROM categories
        WHERE id = $1
        LIMIT 1
      `,
      [categoryId],
    );

    return normalizeQualifierConfig(result.rows[0]?.qualifier_config ?? {});
  }

  private buildTemplateContext(input: Partial<TemplateContext>) {
    return {
      appDownloadUrl: input.appDownloadUrl ?? this.appConfigService.appDownloadUrl ?? "",
      bonusLabel: input.bonusLabel ?? "",
      categoryName: input.categoryName ?? "",
      orderNumber: input.orderNumber ?? "",
      preferredVisitAt: input.preferredVisitAt ?? "",
      summary: input.summary ?? "",
    };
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

function resolveCategoryByClassification(
  classification: QualifierClassification,
  categories: QualifierCategoryRow[],
) {
  const byId = categories.find((category) => category.id === classification.categoryId);
  if (byId) {
    return byId;
  }

  const normalizedName = classification.categoryName.trim().toLowerCase();
  if (!normalizedName) {
    return null;
  }

  return (
    categories.find(
      (category) => category.name.trim().toLowerCase() === normalizedName,
    ) ?? null
  );
}

function normalizeQualifierConfig(raw: unknown): NormalizedQualifierConfig {
  if (!isRecord(raw)) {
    return DEFAULT_QUALIFIER_CONFIG;
  }

  const prompts = isRecord(raw.prompts) ? raw.prompts : {};
  const orderTemplates = isRecord(raw.orderTemplates) ? raw.orderTemplates : {};

  return {
    keywords: toKeywords(raw.keywords),
    minDescriptionLength: toPositiveInt(raw.minDescriptionLength, 12),
    forceAskDescription: toBoolean(
      raw.forceAskDescription ?? raw.alwaysAskDescription,
      false,
    ),
    minConfidenceToSkipDescription: parseConfidence(
      raw.minConfidenceToSkipDescription ?? raw.confidenceThreshold,
      "medium",
    ),
    prompts: {
      introNewClient: toStringOrFallback(
        prompts.introNewClient ?? raw.introNewClient,
        DEFAULT_QUALIFIER_CONFIG.prompts.introNewClient,
      ),
      introExistingClient: toStringOrFallback(
        prompts.introExistingClient ?? raw.introExistingClient,
        DEFAULT_QUALIFIER_CONFIG.prompts.introExistingClient,
      ),
      categoryDetected: toStringOrFallback(
        prompts.categoryDetected ?? raw.categoryDetectedPrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.categoryDetected,
      ),
      askDescription: toStringOrFallback(
        prompts.askDescription ?? raw.askDescriptionPrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.askDescription,
      ),
      descriptionAccepted: toStringOrFallback(
        prompts.descriptionAccepted ?? raw.descriptionAcceptedPrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.descriptionAccepted,
      ),
      askVisitTime: toStringOrFallback(
        prompts.askVisitTime ?? raw.askVisitTimePrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.askVisitTime,
      ),
      orderCreatedPrimary: toStringOrFallback(
        prompts.orderCreatedPrimary ?? raw.orderCreatedPrimaryPrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.orderCreatedPrimary,
      ),
      orderCreatedSecondary: toStringOrFallback(
        prompts.orderCreatedSecondary ?? raw.orderCreatedSecondaryPrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.orderCreatedSecondary,
      ),
      fallbackUnclear: toStringOrFallback(
        prompts.fallbackUnclear ?? raw.fallbackUnclearPrompt,
        DEFAULT_QUALIFIER_CONFIG.prompts.fallbackUnclear,
      ),
    },
    orderTemplates: {
      title: toStringOrFallback(
        orderTemplates.title ?? raw.orderTitleTemplate,
        DEFAULT_QUALIFIER_CONFIG.orderTemplates.title,
      ),
      description: toStringOrFallback(
        orderTemplates.description ?? raw.orderDescriptionTemplate,
        DEFAULT_QUALIFIER_CONFIG.orderTemplates.description,
      ),
    },
  };
}

function toBoolean(value: unknown, fallback: boolean) {
  return typeof value === "boolean" ? value : fallback;
}

function toKeywords(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return value
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function toPositiveInt(value: unknown, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  const rounded = Math.floor(value);
  return rounded > 0 ? rounded : fallback;
}

function parseConfidence(value: unknown, fallback: Confidence): Confidence {
  return value === "low" || value === "medium" || value === "high"
    ? value
    : fallback;
}

function confidenceRank(value: Confidence) {
  if (value === "high") {
    return 3;
  }
  if (value === "medium") {
    return 2;
  }
  return 1;
}

function renderTemplate(template: string, context: TemplateContext) {
  return template.replace(/\{\{(\w+)\}\}/g, (chunk, key: string) => {
    if (!(key in context)) {
      return chunk;
    }

    const value = context[key as keyof TemplateContext];
    return value ?? "";
  });
}

function toStringOrFallback(value: unknown, fallback: string) {
  if (typeof value !== "string") {
    return fallback;
  }

  const normalized = value.trim();
  return normalized.length > 0 ? normalized : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
