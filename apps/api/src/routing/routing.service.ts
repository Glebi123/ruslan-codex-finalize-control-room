import { Injectable } from "@nestjs/common";

import { DatabaseService } from "../database/database.service";
import type {
  RankedCandidate,
  RoutingCandidateInput,
  RoutingEvaluation,
  RoutingRequest,
  RoutingRuleInput,
  RoutingStrategyCode,
  SlaPolicy,
} from "./routing.types";

@Injectable()
export class RoutingService {
  constructor(private readonly databaseService: DatabaseService) {}

  async evaluate(request: RoutingRequest): Promise<RoutingEvaluation> {
    const candidates =
      request.candidates ??
      (await this.loadCandidates(
        request.categoryId,
        request.cityId,
        request.latitude ?? null,
        request.longitude ?? null,
      ));
    const rules =
      request.rules ?? (await this.loadRules(request.categoryId, request.channel));

    const eligibleCandidates = candidates.filter(
      (candidate) =>
        candidate.isApproved &&
        candidate.categoryIds.includes(request.categoryId) &&
        candidate.cityId === request.cityId,
    );

    const activeRules = [...rules]
      .filter((rule) => rule.isActive)
      .sort((left, right) => left.priorityOrder - right.priorityOrder);

    const rankedCandidates = eligibleCandidates
      .map((candidate) => this.scoreCandidate(candidate, request.channel, activeRules))
      .sort((left, right) => right.finalScore - left.finalScore);

    return {
      channel: request.channel,
      categoryId: request.categoryId,
      slaPolicy: this.createSlaPolicy(request.channel, activeRules),
      eligibleCandidates: eligibleCandidates.length,
      rankedCandidates,
      recommendedSpecialistId: rankedCandidates[0]?.specialistId ?? null,
    };
  }

  private async loadCandidates(
    categoryId: string,
    cityId: string,
    latitude: number | null,
    longitude: number | null,
  ) {
    const result = await this.databaseService.query<RoutingCandidateRow>(
      `
        SELECT
          specialists.id AS specialist_id,
          users.full_name AS display_name,
          ARRAY[specialist_categories.category_id::text] AS category_ids,
          users.city_id::text AS city_id,
          specialists.rating,
          COALESCE(specialists.latitude, cities.center_latitude) AS latitude,
          COALESCE(specialists.longitude, cities.center_longitude) AS longitude,
          specialists.last_seen_at,
          specialists.is_approved,
          specialist_categories.lead_share_percent,
          specialist_categories.call_share_percent,
          COALESCE(order_stats.accepted_orders_count, 0) AS accepted_orders_count,
          COALESCE(order_stats.accepted_calls_count, 0) AS accepted_calls_count,
          COALESCE(order_stats.last_response_seconds, NULL) AS last_response_seconds
        FROM specialist_categories
        INNER JOIN specialists ON specialists.id = specialist_categories.specialist_id
        INNER JOIN users ON users.id = specialists.user_id
        LEFT JOIN cities ON cities.id = users.city_id
        LEFT JOIN (
          SELECT
            order_assignments.specialist_id,
            COUNT(*) FILTER (
              WHERE order_assignments.status IN ('accepted', 'in_progress', 'completed')
              AND order_assignments.assignment_type IN ('lead', 'reassignment', 'refusal_return')
            )::int AS accepted_orders_count,
            COUNT(*) FILTER (
              WHERE order_assignments.status IN ('accepted', 'in_progress', 'completed')
              AND order_assignments.assignment_type = 'call'
            )::int AS accepted_calls_count,
            AVG(
              EXTRACT(EPOCH FROM (
                COALESCE(order_assignments.accepted_at, order_assignments.rejected_at, order_assignments.missed_at)
                - order_assignments.assigned_at
              ))
            )::int AS last_response_seconds
          FROM order_assignments
          GROUP BY order_assignments.specialist_id
        ) AS order_stats ON order_stats.specialist_id = specialists.id
        WHERE specialist_categories.category_id = $1
          AND specialist_categories.is_active = TRUE
          AND users.city_id::text = $2
      `,
      [categoryId, cityId],
    );

    const totalAcceptedOrders = result.rows.reduce(
      (sum, row) => sum + row.accepted_orders_count,
      0,
    );
    const totalAcceptedCalls = result.rows.reduce(
      (sum, row) => sum + row.accepted_calls_count,
      0,
    );

    return result.rows.map((row) => {
      const distanceKm =
        latitude !== null &&
        longitude !== null &&
        row.latitude !== null &&
        row.longitude !== null
          ? this.calculateDistanceKm(
              latitude,
              longitude,
              row.latitude,
              row.longitude,
            )
          : null;
      const lastSeenMinutes = row.last_seen_at
        ? Math.max(
            0,
            Math.round((Date.now() - row.last_seen_at.getTime()) / (1000 * 60)),
          )
        : null;

      return {
        specialistId: row.specialist_id,
        displayName: row.display_name,
        categoryIds: row.category_ids,
        cityId: row.city_id,
        rating: Number(row.rating),
        distanceKm,
        lastSeenMinutes,
        acceptedOrdersCount: row.accepted_orders_count,
        acceptedCallsCount: row.accepted_calls_count,
        targetLeadSharePercent: Number(row.lead_share_percent),
        targetCallSharePercent: Number(row.call_share_percent),
        actualLeadSharePercent:
          totalAcceptedOrders > 0
            ? Number(((row.accepted_orders_count / totalAcceptedOrders) * 100).toFixed(2))
            : 0,
        actualCallSharePercent:
          totalAcceptedCalls > 0
            ? Number(((row.accepted_calls_count / totalAcceptedCalls) * 100).toFixed(2))
            : 0,
        lastResponseSeconds: row.last_response_seconds,
        isApproved: row.is_approved,
        isOnlineRecently: lastSeenMinutes !== null && lastSeenMinutes <= 15,
      } satisfies RoutingCandidateInput;
    });
  }

  private async loadRules(categoryId: string, channel: RoutingRequest["channel"]) {
    const channelType = channel === "direct_call" ? "call" : channel === "mobile_app" ? "app" : "whatsapp";
    const result = await this.databaseService.query<RoutingRuleRow>(
      `
        SELECT strategy_code, priority_order, weight, is_active
        FROM routing_rules
        WHERE category_id = $1
          AND channel_type = $2::channel_type
        ORDER BY priority_order ASC
      `,
      [categoryId, channelType],
    );

    return result.rows.map((row) => ({
      strategyCode: row.strategy_code,
      priorityOrder: row.priority_order,
      weight: row.weight,
      isActive: row.is_active,
    }));
  }

  private createSlaPolicy(
    channel: RoutingRequest["channel"],
    rules: RoutingRuleInput[],
  ): SlaPolicy {
    const assignmentType = rules.some(
      (rule) => rule.strategyCode === "fastest_response",
    )
      ? "broadcast"
      : "sequential";

    if (channel === "direct_call") {
      return {
        assignmentType,
        assignmentResponseTimeoutSeconds: 15,
        globalEscalationTimeoutSeconds: null,
        escalationTarget: "call_center",
        missedAttemptsBeforeEscalation: 3,
      };
    }

    if (channel === "mobile_app") {
      return {
        assignmentType,
        assignmentResponseTimeoutSeconds: 900,
        globalEscalationTimeoutSeconds: 900,
        escalationTarget: "quality_control",
        missedAttemptsBeforeEscalation: null,
      };
    }

    return {
      assignmentType,
      assignmentResponseTimeoutSeconds: 180,
      globalEscalationTimeoutSeconds: 900,
      escalationTarget: "quality_control",
      missedAttemptsBeforeEscalation: null,
    };
  }

  private scoreCandidate(
    candidate: RoutingCandidateInput,
    channel: RoutingRequest["channel"],
    rules: RoutingRuleInput[],
  ): RankedCandidate {
    const scoreBreakdown = rules.map((rule) =>
      this.applyStrategy(rule.strategyCode, rule.weight, candidate, channel),
    );

    return {
      specialistId: candidate.specialistId,
      displayName: candidate.displayName,
      finalScore: Number(
        scoreBreakdown.reduce((sum, item) => sum + item.value, 0).toFixed(2),
      ),
      scoreBreakdown,
    };
  }

  private applyStrategy(
    strategyCode: RoutingStrategyCode,
    weight: number,
    candidate: RoutingCandidateInput,
    channel: RoutingRequest["channel"],
  ) {
    switch (strategyCode) {
      case "queue": {
        const baseline =
          channel === "direct_call"
            ? candidate.acceptedCallsCount
            : candidate.acceptedOrdersCount;
        return {
          strategyCode,
          value: -baseline * weight,
          detail: `Less accepted ${channel === "direct_call" ? "calls" : "orders"} gets higher priority`,
        };
      }
      case "quota_share": {
        const target =
          channel === "direct_call"
            ? candidate.targetCallSharePercent
            : candidate.targetLeadSharePercent;
        const actual =
          channel === "direct_call"
            ? candidate.actualCallSharePercent
            : candidate.actualLeadSharePercent;
        const delta = Math.max(target - actual, 0);
        return {
          strategyCode,
          value: delta * weight,
          detail: "Higher positive delta to target share increases priority",
        };
      }
      case "fastest_response": {
        const responseSeconds = candidate.lastResponseSeconds ?? 9999;
        return {
          strategyCode,
          value: responseSeconds === 9999 ? 0 : (1000 / Math.max(responseSeconds, 1)) * weight,
          detail: "Faster recent response increases priority",
        };
      }
      case "rating":
        return {
          strategyCode,
          value: candidate.rating * 20 * weight,
          detail: "Higher rating increases priority",
        };
      case "geolocation": {
        const distance = candidate.distanceKm ?? 9999;
        return {
          strategyCode,
          value: distance === 9999 ? 0 : (100 / (distance + 1)) * weight,
          detail: "Closer specialist increases priority",
        };
      }
      case "recent_online": {
        const recentScore = candidate.isOnlineRecently
          ? 100
          : candidate.lastSeenMinutes === null
            ? 0
            : Math.max(0, 100 - candidate.lastSeenMinutes);
        return {
          strategyCode,
          value: recentScore * weight,
          detail: "Recently online specialist increases priority",
        };
      }
    }
  }

  private calculateDistanceKm(
    fromLat: number,
    fromLng: number,
    toLat: number,
    toLng: number,
  ) {
    const earthRadiusKm = 6371;
    const deltaLat = this.toRadians(toLat - fromLat);
    const deltaLng = this.toRadians(toLng - fromLng);
    const a =
      Math.sin(deltaLat / 2) ** 2 +
      Math.cos(this.toRadians(fromLat)) *
        Math.cos(this.toRadians(toLat)) *
        Math.sin(deltaLng / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Number((earthRadiusKm * c).toFixed(2));
  }

  private toRadians(value: number) {
    return (value * Math.PI) / 180;
  }
}

type RoutingCandidateRow = {
  specialist_id: string;
  display_name: string;
  category_ids: string[];
  city_id: string;
  rating: string | number;
  latitude: number | null;
  longitude: number | null;
  last_seen_at: Date | null;
  is_approved: boolean;
  lead_share_percent: string | number;
  call_share_percent: string | number;
  accepted_orders_count: number;
  accepted_calls_count: number;
  last_response_seconds: number | null;
};

type RoutingRuleRow = {
  strategy_code: RoutingStrategyCode;
  priority_order: number;
  weight: number;
  is_active: boolean;
};
