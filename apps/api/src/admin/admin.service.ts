import { Injectable, NotFoundException } from "@nestjs/common";

import { DatabaseService } from "../database/database.service";
import type {
  AdminFranchisee,
  AdminFranchiseePatch,
  AdminRoutingRule,
  AdminRoutingRulePatch,
} from "./admin.types";

@Injectable()
export class AdminService {
  constructor(private readonly databaseService: DatabaseService) {}

  async listRoutingRules(): Promise<AdminRoutingRule[]> {
    const result = await this.databaseService.query<RoutingRuleRow>(
      `
        SELECT
          id,
          strategy_code,
          channel_type,
          priority_order,
          weight,
          is_active,
          settings_json
        FROM routing_rules
        ORDER BY priority_order ASC, created_at ASC
      `,
    );

    return result.rows.map((row) => ({
      id: row.id,
      ...mapStrategy(row.strategy_code, row.channel_type),
      active: row.is_active,
      weight: row.weight,
      priorityOrder: row.priority_order,
      threshold: readThreshold(row.settings_json),
    }));
  }

  async updateRoutingRule(ruleId: string, patch: AdminRoutingRulePatch) {
    await this.databaseService.withTransaction(async (client) => {
      const current = await client.query<RoutingRuleRow>(
        `
          SELECT id, strategy_code, channel_type, priority_order, weight, is_active, settings_json
          FROM routing_rules
          ORDER BY priority_order ASC, created_at ASC
          FOR UPDATE
        `,
      );
      const currentIndex = current.rows.findIndex((row) => row.id === ruleId);
      const row = current.rows[currentIndex];

      if (!row) {
        throw new NotFoundException({
          code: "ROUTING_RULE_NOT_FOUND",
          ruleId,
        });
      }

      const nextSettings = {
        ...(row.settings_json ?? {}),
        ...(typeof patch.threshold === "number" ? { threshold: patch.threshold } : {}),
      };

      await client.query(
        `
          UPDATE routing_rules
          SET
            is_active = COALESCE($2, is_active),
            weight = COALESCE($3, weight),
            settings_json = $4::jsonb
          WHERE id = $1
        `,
        [ruleId, patch.active ?? null, patch.weight ?? null, JSON.stringify(nextSettings)],
      );

      const orderedRuleIds = current.rows.map((item) => item.id);
      const targetIndex =
        typeof patch.priorityOrder === "number"
          ? Math.max(0, Math.min(orderedRuleIds.length - 1, patch.priorityOrder - 1))
          : currentIndex;

      if (orderedRuleIds.length > 1 && targetIndex !== currentIndex) {
        const [movedRuleId] = orderedRuleIds.splice(currentIndex, 1);
        orderedRuleIds.splice(targetIndex, 0, movedRuleId);
      }

      for (const [index, id] of orderedRuleIds.entries()) {
        await client.query(
          `
            UPDATE routing_rules
            SET priority_order = $2
            WHERE id = $1
          `,
          [id, index + 1],
        );
      }
    });

    const updated = await this.listRoutingRules();
    const matched = updated.find((item) => item.id === ruleId);
    if (!matched) {
      throw new NotFoundException({
        code: "ROUTING_RULE_NOT_FOUND",
        ruleId,
      });
    }

    return matched;
  }

  async listFranchisees(): Promise<AdminFranchisee[]> {
    const result = await this.databaseService.query<FranchiseeRow>(
      `
        SELECT
          specialists.id,
          users.full_name,
          users.city_id::text AS city_id,
          cities.name AS city_name,
          specialists.description,
          specialists.rating,
          specialists.last_seen_at,
          specialists.is_approved,
          COALESCE(AVG(specialist_categories.lead_share_percent), 0)::float AS text_share_percent,
          COALESCE(AVG(specialist_categories.call_share_percent), 0)::float AS voice_share_percent,
          COALESCE(
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT categories.slug), NULL),
            ARRAY[]::text[]
          ) AS category_slugs,
          COALESCE(
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT categories.name), NULL),
            ARRAY[]::text[]
          ) AS category_names,
          COALESCE(
            COUNT(order_assignments.id) FILTER (
              WHERE order_assignments.status IN ('accepted', 'in_progress', 'completed')
            ),
            0
          )::int AS accepted_leads
        FROM specialists
        INNER JOIN users ON users.id = specialists.user_id
        LEFT JOIN cities ON cities.id = users.city_id
        LEFT JOIN specialist_categories ON specialist_categories.specialist_id = specialists.id
        LEFT JOIN categories ON categories.id = specialist_categories.category_id
        LEFT JOIN order_assignments ON order_assignments.specialist_id = specialists.id
        GROUP BY
          specialists.id,
          users.full_name,
          users.city_id,
          cities.name,
          specialists.description,
          specialists.rating,
          specialists.last_seen_at,
          specialists.is_approved
        ORDER BY users.full_name ASC
      `,
    );

    return result.rows.map((row) => {
      const lastActiveMinutes = row.last_seen_at
        ? Math.max(0, Math.round((Date.now() - row.last_seen_at.getTime()) / (1000 * 60)))
        : 0;

      return {
        id: row.id,
        name: row.full_name,
        regions: [mapRegion(row.city_id, row.city_name)],
        services: row.category_slugs.map((slug, index) => mapService(slug, row.category_names[index])),
        loadPercent: 0,
        acceptedLeads: row.accepted_leads,
        weeklyQuota: 0,
        slaMinutes: 0,
        expertise: row.description ?? "",
        rating: Number(row.rating),
        lastActiveMinutes,
        textSharePercent: Number(row.text_share_percent),
        voiceSharePercent: Number(row.voice_share_percent),
        active: row.is_approved,
      };
    });
  }

  async updateFranchisee(franchiseeId: string, patch: AdminFranchiseePatch) {
    const current = await this.databaseService.query<{ id: string }>(
      `SELECT id FROM specialists WHERE id = $1 LIMIT 1`,
      [franchiseeId],
    );

    if (current.rows.length === 0) {
      throw new NotFoundException({
        code: "FRANCHISEE_NOT_FOUND",
        franchiseeId,
      });
    }

    if (typeof patch.active === "boolean") {
      await this.databaseService.query(
        `
          UPDATE specialists
          SET
            is_approved = $2,
            updated_at = NOW()
          WHERE id = $1
        `,
        [franchiseeId, patch.active],
      );
    }

    const updated = await this.listFranchisees();
    const matched = updated.find((item) => item.id === franchiseeId);
    if (!matched) {
      throw new NotFoundException({
        code: "FRANCHISEE_NOT_FOUND",
        franchiseeId,
      });
    }

    return {
      ...matched,
      loadPercent: patch.loadPercent ?? matched.loadPercent,
      slaMinutes: patch.slaMinutes ?? matched.slaMinutes,
    };
  }
}

type RoutingRuleRow = {
  id: string;
  strategy_code:
    | "queue"
    | "quota_share"
    | "fastest_response"
    | "rating"
    | "geolocation"
    | "recent_online";
  channel_type: "whatsapp" | "call" | "app";
  priority_order: number;
  weight: number;
  is_active: boolean;
  settings_json: Record<string, unknown> | null;
};

type FranchiseeRow = {
  id: string;
  full_name: string;
  city_id: string | null;
  city_name: string | null;
  description: string | null;
  rating: string | number;
  last_seen_at: Date | null;
  is_approved: boolean;
  text_share_percent: number;
  voice_share_percent: number;
  category_slugs: string[];
  category_names: string[];
  accepted_leads: number;
};

function readThreshold(settings: Record<string, unknown> | null) {
  const threshold = settings?.threshold;
  return typeof threshold === "number" ? threshold : undefined;
}

function mapStrategy(
  strategyCode: RoutingRuleRow["strategy_code"],
  channelType: RoutingRuleRow["channel_type"],
): Pick<AdminRoutingRule, "code" | "name" | "description" | "appliesTo"> {
  switch (strategyCode) {
    case "queue":
      return {
        code: "fair-queue",
        name: "Очередность",
        description: "Приоритет отдается специалисту с наименьшим количеством принятых заявок.",
        appliesTo: "both",
      };
    case "quota_share":
      return {
        code: "quota-share",
        name: "Квоты (%)",
        description: "Распределение по настроенным процентным долям внутри категории.",
        appliesTo: "both",
      };
    case "fastest_response":
      return {
        code: "broadcast-fastest",
        name: "Кто быстрее",
        description: "Приоритет получают специалисты с лучшей недавней скоростью отклика.",
        appliesTo: channelType === "call" ? "voice" : "text",
      };
    case "rating":
      return {
        code: "rating-priority",
        name: "Рейтинг",
        description: "При равных условиях заявка уходит специалисту с более высоким рейтингом.",
        appliesTo: "both",
      };
    case "geolocation":
      return {
        code: "geo-priority",
        name: "Геолокация",
        description: "Приоритет отдается ближайшему специалисту.",
        appliesTo: "both",
      };
    case "recent_online":
      return {
        code: "online-status-priority",
        name: "Статус Online",
        description: "Учитывается недавняя активность специалиста в приложении.",
        appliesTo: "both",
      };
  }
}

function mapRegion(cityId: string | null, cityName: string | null) {
  const value = `${cityId ?? ""} ${cityName ?? ""}`.toLowerCase();

  if (value.includes("tyumen") || value.includes("тюм")) {
    return "tyumen";
  }

  if (value.includes("chelyabinsk") || value.includes("челя")) {
    return "chelyabinsk";
  }

  return "ekb";
}

function mapService(slug: string | undefined, name: string | undefined) {
  const value = `${slug ?? ""} ${name ?? ""}`.toLowerCase();

  if (value.includes("design") || value.includes("диз")) {
    return "design";
  }

  if (value.includes("arch") || value.includes("арх")) {
    return "architecture";
  }

  return "kitchen";
}
