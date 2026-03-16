import "server-only";

import {
  simulateLead,
} from "@/lib/lead-routing-logic";
import type {
  Franchisee,
  Lead,
  LeadEntryPoint,
  LeadSimulationInput,
  Region,
  RoutingRule,
  ServiceType,
} from "@/lib/lead-routing-types";

const defaultBackendUrl = "http://127.0.0.1:3020/api/v1";

type BackendOrder = {
  id: string;
  orderNumber: string;
  clientId: string;
  categoryId: string;
  cityId: string | null;
  sourceChannel: "site_whatsapp" | "direct_call" | "repeat_whatsapp" | "mobile_app";
  status:
    | "new"
    | "in_progress"
    | "awaiting_confirmation"
    | "completed"
    | "canceled"
    | "missed"
    | "refusal";
  title: string;
  description: string;
  streetVisibleToSpecialist: string | null;
  fullAddress: string | null;
  preferredVisitAt: string | null;
  createdAt: string;
  updatedAt: string;
  currentSpecialistId: string | null;
};

type BackendAssignment = {
  id: string;
  orderId: string;
  specialistId: string;
  assignmentType: "lead" | "call" | "reassignment" | "refusal_return";
  status:
    | "new"
    | "accepted"
    | "rejected"
    | "missed"
    | "in_progress"
    | "completed"
    | "refusal";
  priority: number;
  assignedAt: string;
  respondByAt: string | null;
  acceptedAt: string | null;
  rejectedAt: string | null;
  missedAt: string | null;
  refusalReason: string | null;
  refusalComment: string | null;
};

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

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${getBackendUrl()}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Backend request failed: ${path}`);
  }

  return parseJsonResponse<T>(response, path);
}

function serviceEnvMap() {
  return {
    kitchen: process.env.ECO_SERVICE_CATEGORY_KITCHEN_ID?.trim(),
    design: process.env.ECO_SERVICE_CATEGORY_DESIGN_ID?.trim(),
    architecture: process.env.ECO_SERVICE_CATEGORY_ARCHITECTURE_ID?.trim(),
  } satisfies Record<ServiceType, string | undefined>;
}

function cityEnvMap() {
  return {
    ekb: process.env.ECO_SERVICE_CITY_EKB_ID?.trim(),
    tyumen: process.env.ECO_SERVICE_CITY_TYUMEN_ID?.trim(),
    chelyabinsk: process.env.ECO_SERVICE_CITY_CHELYABINSK_ID?.trim(),
  } satisfies Record<Region, string | undefined>;
}

function mapCategoryIdToService(categoryId: string): ServiceType | null {
  if (categoryId === "kitchen" || categoryId === "design" || categoryId === "architecture") {
    return categoryId;
  }

  const mapping = serviceEnvMap();
  const entry = Object.entries(mapping).find(([, configured]) => configured === categoryId);
  return (entry?.[0] as ServiceType | undefined) ?? null;
}

function mapCityIdToRegion(cityId: string): Region | null {
  if (cityId === "ekb" || cityId === "tyumen" || cityId === "chelyabinsk") {
    return cityId;
  }

  const mapping = cityEnvMap();
  const entry = Object.entries(mapping).find(([, configured]) => configured === cityId);
  return (entry?.[0] as Region | undefined) ?? null;
}

function mapServiceToCategoryId(service: ServiceType) {
  return serviceEnvMap()[service] || service;
}

function mapRegionToCityId(region: Region) {
  return cityEnvMap()[region] || region;
}

function mapSourceChannel(channel: LeadSimulationInput["channel"], entryPoint: LeadEntryPoint) {
  if (channel === "voice") {
    return "direct_call" as const;
  }

  if (entryPoint === "repeat_touchpoint") {
    return "repeat_whatsapp" as const;
  }

  return "site_whatsapp" as const;
}

function mapSourceToChannel(sourceChannel: BackendOrder["sourceChannel"]) {
  return sourceChannel === "direct_call" ? "voice" : "whatsapp";
}

function mapSourceToEntryPoint(sourceChannel: BackendOrder["sourceChannel"]): LeadEntryPoint {
  if (sourceChannel === "direct_call") {
    return "incoming_call";
  }

  if (sourceChannel === "repeat_whatsapp") {
    return "repeat_touchpoint";
  }

  return "site_cta";
}

function mapBackendStatus(
  order: BackendOrder,
  assignment: BackendAssignment | null,
): Lead["status"] {
  if (order.status === "awaiting_confirmation" || order.status === "in_progress" || order.status === "completed") {
    return "AI completed";
  }

  if (order.status === "refusal" || order.status === "missed" || order.status === "canceled") {
    return "Need review";
  }

  if (assignment?.status === "rejected" || assignment?.status === "refusal") {
    return "Need review";
  }

  return "Queued";
}

function pickActiveAssignment(assignments: BackendAssignment[]) {
  return (
    assignments.find((assignment) =>
      assignment.status === "new" ||
      assignment.status === "accepted" ||
      assignment.status === "in_progress",
    ) ??
    assignments[assignments.length - 1] ??
    null
  );
}

function parsePreferredVisitWindow(value: string | null) {
  if (!value) {
    return "";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function loadAssignments(orderId: string) {
  return fetchJson<BackendAssignment[]>(`/orders/${orderId}/assignments`);
}

export async function listBackendLeads(
  franchisees: Franchisee[],
  routingRules: RoutingRule[],
): Promise<Lead[]> {
  const orders = await fetchJson<BackendOrder[]>("/orders");
  const mapped: Array<Lead | null> = await Promise.all(
    orders.map(async (order) => {
      const service = mapCategoryIdToService(order.categoryId);
      const region = mapCityIdToRegion(order.cityId ?? "");

      if (!service || !region) {
        return null;
      }

      const assignments = await loadAssignments(order.id);
      const activeAssignment = pickActiveAssignment(assignments);
      const input: LeadSimulationInput = {
        clientName: order.orderNumber,
        channel: mapSourceToChannel(order.sourceChannel),
        entryPoint: mapSourceToEntryPoint(order.sourceChannel),
        service,
        budget: "medium",
        region,
        preferredVisitWindow: parsePreferredVisitWindow(order.preferredVisitAt),
        repeatClient: order.sourceChannel === "repeat_whatsapp",
        structuredReply: order.sourceChannel !== "direct_call",
        hasMeasurements: false,
        urgent: false,
        request: order.description,
      };
      const simulation = simulateLead(input, franchisees, routingRules);
      const status = mapBackendStatus(order, activeAssignment);

      return {
        id: order.id,
        backendOrderId: order.id,
        backendAssignmentId: activeAssignment?.id,
        clientName: order.orderNumber,
        channel: input.channel,
        entryPoint: input.entryPoint,
        service,
        budget: input.budget,
        region,
        brief: order.description,
        preferredVisitWindow: input.preferredVisitWindow,
        status,
        priority: simulation.priority,
        aiScore: simulation.aiScore,
        nextStep:
          status === "AI completed"
            ? "Заявка передана специалисту через backend workflow."
            : status === "Need review"
              ? "Требуется ручная проверка или повторное распределение."
              : "Ожидает принятия или следующего назначения.",
        assignedFranchiseeId: activeAssignment?.specialistId ?? order.currentSpecialistId,
        contactMode: input.channel === "voice" ? "masked_telephony" : "whatsapp_bridge",
        maskedContactLabel: simulation.contactPolicyLabel,
        bridgeModeLabel: simulation.bridgeModeLabel,
        acceptanceTimeoutSeconds: input.channel === "voice" ? 15 : 180,
        escalationTimeoutSeconds: input.channel === "voice" ? 45 : 900,
        transcript: input.channel === "voice" ? order.description : "",
        extractedAddress:
          order.fullAddress ?? order.streetVisibleToSpecialist ?? simulation.extractedFields[0]?.value ?? "",
        extractedTask: order.title,
        extractedNotes: activeAssignment?.refusalReason ?? simulation.extractedFields[2]?.value ?? "",
        repeatClient: input.repeatClient,
        structuredReply: input.structuredReply,
        hasMeasurements: input.hasMeasurements,
        urgent: input.urgent,
        createdAt: order.createdAt,
        reviewReason: activeAssignment?.refusalReason ?? undefined,
      } satisfies Lead;
    }),
  );

  return mapped.filter((item): item is Lead => item !== null);
}

export async function createBackendLead(
  input: LeadSimulationInput,
  franchisees: Franchisee[],
  routingRules: RoutingRule[],
) {
  const clientId = process.env.ECO_SERVICE_CLIENT_USER_ID?.trim();
  if (!clientId) {
    throw new Error("ECO_SERVICE_CLIENT_USER_ID is required to create backend leads");
  }
  const categoryId = mapServiceToCategoryId(input.service);
  const cityId = mapRegionToCityId(input.region);
  const createdOrder = await fetchJson<BackendOrder>("/orders", {
    method: "POST",
    body: JSON.stringify({
      clientId,
      categoryId,
      channel: mapSourceChannel(input.channel, input.entryPoint),
      title: input.request.slice(0, 80),
      description: input.request,
      cityId,
      street: input.preferredVisitWindow || input.region,
      fullAddress: input.preferredVisitWindow || input.region,
      preferredVisitAt: input.preferredVisitWindow,
    }),
  });

  let backendAssignmentId: string | undefined;
  const specialistId = process.env.ECO_SERVICE_SPECIALIST_ID?.trim();
  if (specialistId) {
    const assignment = await fetchJson<BackendAssignment>(`/orders/${createdOrder.id}/assignments`, {
      method: "POST",
      body: JSON.stringify({
        specialistId,
        assignmentType: input.channel === "voice" ? "call" : "lead",
        priority: 0,
      }),
    });
    backendAssignmentId = assignment.id;
  }

  const simulation = simulateLead(input, franchisees, routingRules);

  const lead: Lead = {
    id: createdOrder.id,
    backendOrderId: createdOrder.id,
    backendAssignmentId,
    clientName: input.clientName,
    channel: input.channel,
    entryPoint: input.entryPoint,
    service: input.service,
    budget: input.budget,
    region: input.region,
    brief: input.request,
    preferredVisitWindow: input.preferredVisitWindow,
    status: "Queued",
    priority: simulation.priority,
    aiScore: simulation.aiScore,
    nextStep: simulation.nextStep,
    assignedFranchiseeId: specialistId ?? null,
    contactMode: input.channel === "voice" ? "masked_telephony" : "whatsapp_bridge",
    maskedContactLabel: simulation.contactPolicyLabel,
    bridgeModeLabel: simulation.bridgeModeLabel,
    acceptanceTimeoutSeconds: input.channel === "voice" ? 15 : 180,
    escalationTimeoutSeconds: input.channel === "voice" ? 45 : 900,
    transcript: input.channel === "voice" ? input.request : "",
    extractedAddress: input.preferredVisitWindow,
    extractedTask: input.request,
    extractedNotes: "",
    repeatClient: input.repeatClient,
    structuredReply: input.structuredReply,
    hasMeasurements: input.hasMeasurements,
    urgent: input.urgent,
    createdAt: createdOrder.createdAt,
  };

  return { lead, simulation };
}

export async function updateBackendLead(
  lead: Lead,
  patch: Partial<Pick<Lead, "status" | "assignedFranchiseeId" | "nextStep" | "reviewReason">>,
) {
  if (!lead.backendOrderId || !lead.backendAssignmentId) {
    return null;
  }

  if (patch.status === "AI completed") {
    await fetchJson(`/orders/${lead.backendOrderId}/assignments/${lead.backendAssignmentId}/accept`, {
      method: "POST",
      body: JSON.stringify({}),
    });

    return {
      ...lead,
      ...patch,
      status: "AI completed",
      nextStep: patch.nextStep ?? "Заявка передана специалисту через backend workflow.",
    } satisfies Lead;
  }

  return null;
}
