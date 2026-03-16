import { requiresPreferredVisitWindow } from "@/lib/lead-routing-logic";
import type {
  ApiErrorBody,
  Franchisee,
  Lead,
  LeadSimulationInput,
  LeadStatus,
  RoutingRule,
} from "@/lib/lead-routing-types";

type ValidationSuccess<T> = {
  success: true;
  data: T;
};

type ValidationFailure = {
  success: false;
  code: string;
  message: string;
  fieldErrors?: Record<string, string>;
};

type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

const channels = ["whatsapp", "voice"] as const;
const entryPoints = ["site_cta", "incoming_call", "repeat_touchpoint"] as const;
const services = ["kitchen", "design", "architecture"] as const;
const budgets = ["small", "medium", "large"] as const;
const regions = ["ekb", "tyumen", "chelyabinsk"] as const;
const leadStatuses = [
  "AI completed",
  "Need review",
  "Queued",
  "Capacity blocked",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isOneOf<T extends readonly string[]>(value: unknown, allowed: T): value is T[number] {
  return typeof value === "string" && allowed.includes(value as T[number]);
}

function trimmedString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function error(
  code: string,
  message: string,
  fieldErrors?: Record<string, string>,
): ValidationFailure {
  return {
    success: false,
    code,
    message,
    fieldErrors,
  };
}

export function createApiErrorResponse(
  validation: ValidationFailure,
  status = 400,
) {
  const body: ApiErrorBody = {
    error: {
      code: validation.code,
      message: validation.message,
      fieldErrors: validation.fieldErrors,
    },
  };

  return Response.json(body, { status });
}

export function validateLeadSimulationInput(
  value: unknown,
  options?: {
    requireNarrative?: boolean;
  },
): ValidationResult<LeadSimulationInput> {
  if (!isRecord(value)) {
    return error("invalid_payload", "Некорректный формат данных.");
  }

  const fieldErrors: Record<string, string> = {};
  const clientName = trimmedString(value.clientName);
  const request = trimmedString(value.request);
  const preferredVisitWindow = trimmedString(value.preferredVisitWindow);
  const requiresVisitWindow =
    isOneOf(value.service, services) &&
    requiresPreferredVisitWindow(value.service, value.hasMeasurements === true);

  if (!isOneOf(value.channel, channels)) {
    fieldErrors.channel = "Выберите канал обращения.";
  }

  if (!isOneOf(value.entryPoint, entryPoints)) {
    fieldErrors.entryPoint = "Выберите точку входа.";
  }

  if (!isOneOf(value.service, services)) {
    fieldErrors.service = "Выберите тип услуги.";
  }

  if (!isOneOf(value.budget, budgets)) {
    fieldErrors.budget = "Выберите бюджет.";
  }

  if (!isOneOf(value.region, regions)) {
    fieldErrors.region = "Выберите регион.";
  }

  if (typeof value.repeatClient !== "boolean") {
    fieldErrors.repeatClient = "Некорректный флаг повторного клиента.";
  }

  if (typeof value.structuredReply !== "boolean") {
    fieldErrors.structuredReply = "Некорректный формат продолжения.";
  }

  if (typeof value.hasMeasurements !== "boolean") {
    fieldErrors.hasMeasurements = "Некорректный флаг вложений.";
  }

  if (typeof value.urgent !== "boolean") {
    fieldErrors.urgent = "Некорректный флаг срочности.";
  }

  if (options?.requireNarrative) {
    if (clientName.length < 2) {
      fieldErrors.clientName = "Укажите имя клиента.";
    }

    if (request.length < 10) {
      fieldErrors.request = "Опишите запрос хотя бы в 10 символах.";
    }

    if (requiresVisitWindow && preferredVisitWindow.length < 4) {
      fieldErrors.preferredVisitWindow = "Укажите удобное окно для выезда или продолжения контакта.";
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return error("invalid_lead_input", "Исправьте поля формы перед сохранением.", fieldErrors);
  }

  const channel = value.channel as LeadSimulationInput["channel"];
  const entryPoint = value.entryPoint as LeadSimulationInput["entryPoint"];
  const service = value.service as LeadSimulationInput["service"];
  const budget = value.budget as LeadSimulationInput["budget"];
  const region = value.region as LeadSimulationInput["region"];
  const repeatClient = value.repeatClient as boolean;
  const structuredReply = value.structuredReply as boolean;
  const hasMeasurements = value.hasMeasurements as boolean;
  const urgent = value.urgent as boolean;

  return {
    success: true,
    data: {
      clientName,
      channel,
      entryPoint,
      service,
      budget,
      region,
      preferredVisitWindow,
      repeatClient,
      structuredReply,
      hasMeasurements,
      urgent,
      request,
    },
  };
}

type LeadPatch = Partial<
  Pick<Lead, "status" | "assignedFranchiseeId" | "nextStep" | "reviewReason">
>;

export function validateLeadPatch(value: unknown): ValidationResult<LeadPatch> {
  if (!isRecord(value)) {
    return error("invalid_payload", "Некорректный формат обновления лида.");
  }

  const fieldErrors: Record<string, string> = {};
  const patch: LeadPatch = {};

  if ("status" in value) {
    if (!isOneOf(value.status, leadStatuses)) {
      fieldErrors.status = "Некорректный статус заявки.";
    } else {
      patch.status = value.status as LeadStatus;
    }
  }

  if ("assignedFranchiseeId" in value) {
    if (
      value.assignedFranchiseeId !== null &&
      typeof value.assignedFranchiseeId !== "string"
    ) {
      fieldErrors.assignedFranchiseeId = "Некорректный идентификатор франчайзи.";
    } else {
      patch.assignedFranchiseeId =
        value.assignedFranchiseeId === null
          ? null
          : trimmedString(value.assignedFranchiseeId);
    }
  }

  if ("nextStep" in value) {
    const nextStep = trimmedString(value.nextStep);
    if (nextStep.length === 0) {
      fieldErrors.nextStep = "Следующий шаг не может быть пустым.";
    } else {
      patch.nextStep = nextStep;
    }
  }

  if ("reviewReason" in value) {
    if (
      value.reviewReason !== undefined &&
      value.reviewReason !== null &&
      typeof value.reviewReason !== "string"
    ) {
      fieldErrors.reviewReason = "Некорректная причина проверки.";
    } else {
      patch.reviewReason =
        value.reviewReason == null ? undefined : trimmedString(value.reviewReason);
    }
  }

  if (Object.keys(patch).length === 0 && Object.keys(fieldErrors).length === 0) {
    return error("empty_patch", "Нужно передать хотя бы одно поле для обновления.");
  }

  if (Object.keys(fieldErrors).length > 0) {
    return error("invalid_lead_patch", "Обновление лида содержит ошибки.", fieldErrors);
  }

  return {
    success: true,
    data: patch,
  };
}

type RulePatch = Partial<
  Pick<RoutingRule, "active" | "weight" | "threshold" | "priorityOrder">
>;

export function validateRoutingRulePatch(value: unknown): ValidationResult<RulePatch> {
  if (!isRecord(value)) {
    return error("invalid_payload", "Некорректный формат обновления правила.");
  }

  const fieldErrors: Record<string, string> = {};
  const patch: RulePatch = {};

  if ("active" in value) {
    if (typeof value.active !== "boolean") {
      fieldErrors.active = "Некорректный флаг активности.";
    } else {
      patch.active = value.active;
    }
  }

  if ("weight" in value) {
    if (typeof value.weight !== "number" || Number.isNaN(value.weight)) {
      fieldErrors.weight = "Вес правила должен быть числом.";
    } else {
      patch.weight = Math.max(0, Math.min(20, Math.round(value.weight)));
    }
  }

  if ("threshold" in value) {
    if (typeof value.threshold !== "number" || Number.isNaN(value.threshold)) {
      fieldErrors.threshold = "Порог должен быть числом.";
    } else {
      patch.threshold = Math.max(40, Math.min(95, Math.round(value.threshold)));
    }
  }

  if ("priorityOrder" in value) {
    if (typeof value.priorityOrder !== "number" || Number.isNaN(value.priorityOrder)) {
      fieldErrors.priorityOrder = "Порядок правила должен быть числом.";
    } else {
      patch.priorityOrder = Math.max(1, Math.min(20, Math.round(value.priorityOrder)));
    }
  }

  if (Object.keys(patch).length === 0 && Object.keys(fieldErrors).length === 0) {
    return error("empty_patch", "Нужно передать хотя бы одно поле для обновления.");
  }

  if (Object.keys(fieldErrors).length > 0) {
    return error("invalid_rule_patch", "Обновление правила содержит ошибки.", fieldErrors);
  }

  return {
    success: true,
    data: patch,
  };
}

type FranchiseePatch = Partial<Pick<Franchisee, "active" | "loadPercent" | "slaMinutes">>;

export function validateFranchiseePatch(value: unknown): ValidationResult<FranchiseePatch> {
  if (!isRecord(value)) {
    return error("invalid_payload", "Некорректный формат обновления франчайзи.");
  }

  const fieldErrors: Record<string, string> = {};
  const patch: FranchiseePatch = {};

  if ("active" in value) {
    if (typeof value.active !== "boolean") {
      fieldErrors.active = "Некорректный флаг активности.";
    } else {
      patch.active = value.active;
    }
  }

  if ("loadPercent" in value) {
    if (typeof value.loadPercent !== "number" || Number.isNaN(value.loadPercent)) {
      fieldErrors.loadPercent = "Загрузка должна быть числом.";
    } else {
      patch.loadPercent = Math.max(0, Math.min(100, Math.round(value.loadPercent)));
    }
  }

  if ("slaMinutes" in value) {
    if (typeof value.slaMinutes !== "number" || Number.isNaN(value.slaMinutes)) {
      fieldErrors.slaMinutes = "SLA должен быть числом.";
    } else {
      patch.slaMinutes = Math.max(1, Math.min(240, Math.round(value.slaMinutes)));
    }
  }

  if (Object.keys(patch).length === 0 && Object.keys(fieldErrors).length === 0) {
    return error("empty_patch", "Нужно передать хотя бы одно поле для обновления.");
  }

  if (Object.keys(fieldErrors).length > 0) {
    return error(
      "invalid_franchisee_patch",
      "Обновление франчайзи содержит ошибки.",
      fieldErrors,
    );
  }

  return {
    success: true,
    data: patch,
  };
}
