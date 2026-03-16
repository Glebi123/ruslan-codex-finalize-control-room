import "server-only";

import type {
  Franchisee,
  LeadSimulationInput,
  RoutingRule,
} from "@/lib/lead-routing-types";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

function getBackendUrl() {
  return process.env.ECO_SERVICE_API_URL?.trim() || defaultBackendUrl;
}

async function parseJsonResponse<T>(response: Response, path: string): Promise<T> {
  if (response.status === 204) {
    throw new Error(`Backend request returned empty response: ${path}`);
  }
  const text = await response.text();
  if (!text.trim()) {
    throw new Error(`Backend request returned empty response: ${path}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Backend request returned invalid JSON: ${path}`);
  }
}

function mapChannel(
  channel: LeadSimulationInput["channel"],
  entryPoint: LeadSimulationInput["entryPoint"],
) {
  if (channel === "voice") {
    return "direct_call";
  }

  if (entryPoint === "repeat_touchpoint") {
    return "repeat_whatsapp";
  }

  return "site_whatsapp";
}

function mapRules(routingRules: RoutingRule[]) {
  return routingRules.map((rule) => ({
    strategyCode:
      rule.code === "fair-queue"
        ? "queue"
        : rule.code === "quota-share"
          ? "quota_share"
          : rule.code === "broadcast-fastest"
            ? "fastest_response"
            : rule.code === "rating-priority"
              ? "rating"
              : rule.code === "geo-priority"
                ? "geolocation"
                : "recent_online",
    priorityOrder: rule.priorityOrder,
    weight: rule.weight,
    isActive: rule.active,
  }));
}

function mapCandidates(franchisees: Franchisee[], categoryId: string, cityId: string) {
  return franchisees
    .map((franchisee) => ({
      specialistId: franchisee.id,
      displayName: franchisee.name,
      categoryIds: franchisee.services.map((service) => String(service)),
      cityId: franchisee.regions.includes(cityId as Franchisee["regions"][number])
        ? cityId
        : franchisee.regions[0] ?? cityId,
      rating: franchisee.rating,
      distanceKm: franchisee.regions.includes(cityId as Franchisee["regions"][number]) ? 2 : 25,
      lastSeenMinutes: franchisee.lastActiveMinutes,
      acceptedOrdersCount: franchisee.acceptedLeads,
      acceptedCallsCount: Math.max(0, Math.round(franchisee.acceptedLeads / 2)),
      targetLeadSharePercent: franchisee.textSharePercent,
      targetCallSharePercent: franchisee.voiceSharePercent,
      actualLeadSharePercent: franchisee.textSharePercent,
      actualCallSharePercent: franchisee.voiceSharePercent,
      lastResponseSeconds: franchisee.slaMinutes * 60,
      isApproved: franchisee.active,
      isOnlineRecently: franchisee.lastActiveMinutes <= 15,
    }))
    .filter((candidate) => candidate.categoryIds.includes(categoryId));
}

export async function evaluateRoutingViaBackend(
  input: LeadSimulationInput,
  franchisees: Franchisee[],
  routingRules: RoutingRule[],
) {
  const categoryId = input.service;
  const cityId = input.region;

  const response = await fetch(`${getBackendUrl()}/routing/evaluate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    cache: "no-store",
    body: JSON.stringify({
      channel: mapChannel(input.channel, input.entryPoint),
      categoryId,
      cityId,
      candidates: mapCandidates(franchisees, categoryId, cityId),
      rules: mapRules(routingRules),
    }),
  });

  if (!response.ok) {
    throw new Error("Backend routing evaluation failed");
  }

  return parseJsonResponse<{
    recommendedSpecialistId: string | null;
    rankedCandidates: Array<{
      specialistId: string;
      displayName: string;
      finalScore: number;
    }>;
    slaPolicy: {
      assignmentResponseTimeoutSeconds: number;
      globalEscalationTimeoutSeconds: number | null;
      escalationTarget: "quality_control" | "call_center" | null;
      missedAttemptsBeforeEscalation: number | null;
    };
  }>(response, "/routing/evaluate");
}
