import "server-only";

import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  listAdminFranchisees,
  listAdminRoutingRules,
} from "@/lib/control-room-admin-backend";
import {
  createBackendLead,
  listBackendLeads,
  updateBackendLead,
} from "@/lib/control-room-backend";
import {
  acceptanceCriteria,
  channelScenarioCards,
  collectedFields,
  initialSimulationInput,
  roles,
  routingHighlights,
  scenarioSteps,
  simulateLead,
} from "@/lib/lead-routing-logic";
import { createStatusCounts, pluralizeRu } from "@/lib/lead-routing-presentation";
import type {
  DashboardData,
  DashboardStatusCounts,
  Franchisee,
  Lead,
  LeadPriority,
  LeadRoutingDatabase,
  LeadSimulationInput,
  RoutingRule,
} from "@/lib/lead-routing-types";

const databasePath = path.join(process.cwd(), "data", "lead-routing-db.json");

export type ControlRoomDataMode = "local" | "backend-first" | "backend-only";

export function getControlRoomDataMode(): ControlRoomDataMode {
  const configured = process.env.ECO_SERVICE_DATA_MODE?.trim().toLowerCase();

  if (
    configured === "demo" ||
    configured === "local" ||
    configured === "backend-first" ||
    configured === "backend-only"
  ) {
    return configured === "demo" ? "local" : configured;
  }

  return "backend-only";
}

function shouldUseLocalStore() {
  return getControlRoomDataMode() === "local";
}

function canUseFallbackStore() {
  return getControlRoomDataMode() === "backend-first";
}

function shouldUseLocalFixtures() {
  return process.env.NODE_ENV !== "production";
}

const defaultFranchisees: Franchisee[] = [
  {
    id: "fr-ekb-center",
    name: "Екатеринбург Центр",
    regions: ["ekb"],
    services: ["kitchen", "design"],
    loadPercent: 73,
    acceptedLeads: 18,
    weeklyQuota: 24,
    slaMinutes: 6,
    expertise: "Кухни и корпусная мебель",
    rating: 4.8,
    lastActiveMinutes: 4,
    textSharePercent: 45,
    voiceSharePercent: 40,
    active: true,
  },
  {
    id: "fr-tyumen-north",
    name: "Тюмень Север",
    regions: ["tyumen"],
    services: ["design", "architecture"],
    loadPercent: 48,
    acceptedLeads: 11,
    weeklyQuota: 14,
    slaMinutes: 9,
    expertise: "Дизайн и авторский надзор",
    rating: 4.9,
    lastActiveMinutes: 7,
    textSharePercent: 35,
    voiceSharePercent: 30,
    active: true,
  },
  {
    id: "fr-chel-east",
    name: "Челябинск Восток",
    regions: ["chelyabinsk"],
    services: ["kitchen", "architecture"],
    loadPercent: 88,
    acceptedLeads: 20,
    weeklyQuota: 20,
    slaMinutes: 12,
    expertise: "Архитектура и сложные выезды",
    rating: 4.6,
    lastActiveMinutes: 18,
    textSharePercent: 20,
    voiceSharePercent: 30,
    active: true,
  },
];

const defaultRoutingRules: RoutingRule[] = [
  {
    id: "rule-fair-queue",
    code: "fair-queue",
    name: "Очередность",
    description: "Распределяет поток равномерно между активными исполнителями.",
    active: true,
    weight: 10,
    priorityOrder: 1,
    appliesTo: "both",
  },
  {
    id: "rule-quota-share",
    code: "quota-share",
    name: "Квоты",
    description: "Учитывает заданную долю заявок и звонков по исполнителю.",
    active: true,
    weight: 9,
    priorityOrder: 2,
    appliesTo: "both",
  },
  {
    id: "rule-geo-priority",
    code: "geo-priority",
    name: "Геолокация",
    description: "Поднимает исполнителей из того же города и района.",
    active: true,
    weight: 8,
    priorityOrder: 3,
    appliesTo: "both",
  },
  {
    id: "rule-rating-priority",
    code: "rating-priority",
    name: "Рейтинг",
    description: "Учитывает среднюю оценку и качество прошлых заказов.",
    active: true,
    weight: 7,
    priorityOrder: 4,
    appliesTo: "both",
  },
  {
    id: "rule-online-priority",
    code: "online-status-priority",
    name: "Недавний онлайн",
    description: "Отдает приоритет тем, кто был онлайн недавно.",
    active: true,
    weight: 6,
    priorityOrder: 5,
    appliesTo: "both",
  },
  {
    id: "rule-broadcast-fastest",
    code: "broadcast-fastest",
    name: "Кто быстрее",
    description: "Для текстового канала может разослать заявку сразу нескольким кандидатам.",
    active: true,
    weight: 5,
    priorityOrder: 6,
    appliesTo: "text",
  },
  {
    id: "rule-low-score-review",
    code: "low-score-review",
    name: "Порог ручной проверки",
    description: "Отправляет слабые или неполные заявки на ручную проверку.",
    active: true,
    weight: 4,
    priorityOrder: 7,
    appliesTo: "both",
    threshold: 70,
  },
  {
    id: "rule-capacity-guard",
    code: "capacity-guard",
    name: "Ограничение загрузки",
    description: "Блокирует автопередачу при перегрузе исполнителя.",
    active: true,
    weight: 3,
    priorityOrder: 8,
    appliesTo: "both",
    threshold: 85,
  },
];

function buildLeadInput(lead: {
  clientName: string;
  channel: Lead["channel"];
  entryPoint?: Lead["entryPoint"];
  service: Lead["service"];
  budget: Lead["budget"];
  region: Lead["region"];
  preferredVisitWindow?: string;
  repeatClient: boolean;
  structuredReply: boolean;
  hasMeasurements: boolean;
  urgent: boolean;
  brief: string;
}): LeadSimulationInput {
  return {
    clientName: lead.clientName,
    channel: lead.channel,
    entryPoint: lead.entryPoint ?? "site_cta",
    service: lead.service,
    budget: lead.budget,
    region: lead.region,
    preferredVisitWindow: lead.preferredVisitWindow ?? "",
    repeatClient: lead.repeatClient,
    structuredReply: lead.structuredReply,
    hasMeasurements: lead.hasMeasurements,
    urgent: lead.urgent,
    request: lead.brief,
  };
}

function derivePriority(lead: Pick<Lead, "aiScore" | "urgent" | "repeatClient" | "budget">): LeadPriority {
  if (lead.aiScore >= 84 || lead.urgent || (lead.repeatClient && lead.budget !== "small")) {
    return "high";
  }

  if (lead.aiScore >= 68) {
    return "medium";
  }

  return "baseline";
}

function reorderRules(rules: RoutingRule[]) {
  return [...rules]
    .sort((left, right) => left.priorityOrder - right.priorityOrder)
    .map((rule, index) => ({
      ...rule,
      priorityOrder: index + 1,
    }));
}

function normalizeRoutingRules(rules: RoutingRule[]) {
  const byCode = new Map(rules.map((rule) => [rule.code, rule]));

  return reorderRules(
    defaultRoutingRules.map((defaultRule) => {
      const current = byCode.get(defaultRule.code);

      return {
        ...defaultRule,
        ...current,
        id: current?.id ?? defaultRule.id,
        code: defaultRule.code,
        name: current?.name ?? defaultRule.name,
        description: current?.description ?? defaultRule.description,
        appliesTo: current?.appliesTo ?? defaultRule.appliesTo,
        priorityOrder: current?.priorityOrder ?? defaultRule.priorityOrder,
        threshold: current?.threshold ?? defaultRule.threshold,
      };
    }),
  );
}

function normalizeFranchisees(franchisees: Franchisee[]) {
  const byId = new Map(franchisees.map((item) => [item.id, item]));

  return defaultFranchisees.map((defaultItem) => {
    const current = byId.get(defaultItem.id);

    return {
      ...defaultItem,
      ...current,
      rating: current?.rating ?? defaultItem.rating,
      lastActiveMinutes: current?.lastActiveMinutes ?? defaultItem.lastActiveMinutes,
      textSharePercent: current?.textSharePercent ?? defaultItem.textSharePercent,
      voiceSharePercent: current?.voiceSharePercent ?? defaultItem.voiceSharePercent,
    };
  });
}

function normalizeLead(
  lead: Partial<Lead> &
    Pick<
      Lead,
      | "id"
      | "clientName"
      | "channel"
      | "service"
      | "budget"
      | "region"
      | "brief"
      | "status"
      | "aiScore"
      | "nextStep"
      | "assignedFranchiseeId"
      | "repeatClient"
      | "structuredReply"
      | "hasMeasurements"
      | "urgent"
      | "createdAt"
    >,
  franchisees: Franchisee[],
  routingRules: RoutingRule[],
): Lead {
  const simulation = simulateLead(buildLeadInput(lead), franchisees, routingRules);

  return {
    ...lead,
    entryPoint: lead.entryPoint ?? "site_cta",
    preferredVisitWindow: lead.preferredVisitWindow ?? "",
    priority: lead.priority ?? derivePriority(lead),
    contactMode: lead.contactMode ?? (lead.channel === "voice" ? "masked_telephony" : "whatsapp_bridge"),
    maskedContactLabel: lead.maskedContactLabel ?? simulation.contactPolicyLabel,
    bridgeModeLabel: lead.bridgeModeLabel ?? simulation.bridgeModeLabel,
    acceptanceTimeoutSeconds:
      lead.acceptanceTimeoutSeconds ?? (lead.channel === "voice" ? 15 : 180),
    escalationTimeoutSeconds:
      lead.escalationTimeoutSeconds ?? (lead.channel === "voice" ? 45 : 900),
    transcript: lead.transcript ?? (lead.channel === "voice" ? simulation.extractedFields[1]?.value ?? "" : ""),
    extractedAddress: lead.extractedAddress ?? simulation.extractedFields[0]?.value ?? "",
    extractedTask: lead.extractedTask ?? simulation.extractedFields[1]?.value ?? "",
    extractedNotes: lead.extractedNotes ?? simulation.extractedFields[2]?.value ?? "",
  };
}

function normalizeDatabase(database: LeadRoutingDatabase): LeadRoutingDatabase {
  const routingRules = normalizeRoutingRules(database.routingRules ?? []);
  const franchisees = normalizeFranchisees(database.franchisees ?? []);

  return {
    ...database,
    routingRules,
    franchisees,
    leads: (database.leads ?? []).map((lead) => normalizeLead(lead, franchisees, routingRules)),
  };
}

function createStoredLead(
  index: number,
  input: LeadSimulationInput,
  createdAt: string,
  overrides?: Partial<Lead>,
): Lead {
  const simulation = simulateLead(input, defaultFranchisees, defaultRoutingRules);

  return {
    id: `lead-${index}`,
    clientName: input.clientName,
    channel: input.channel,
    entryPoint: input.entryPoint,
    service: input.service,
    budget: input.budget,
    region: input.region,
    brief: input.request,
    preferredVisitWindow: input.preferredVisitWindow,
    status: simulation.routeState,
    priority: simulation.priority,
    aiScore: simulation.aiScore,
    nextStep: simulation.nextStep,
    assignedFranchiseeId: simulation.matchedFranchisee?.id ?? null,
    contactMode: input.channel === "voice" ? "masked_telephony" : "whatsapp_bridge",
    maskedContactLabel: simulation.contactPolicyLabel,
    bridgeModeLabel: simulation.bridgeModeLabel,
    acceptanceTimeoutSeconds: input.channel === "voice" ? 15 : 180,
    escalationTimeoutSeconds: input.channel === "voice" ? 45 : 900,
    transcript: input.channel === "voice" ? simulation.extractedFields[1]?.value ?? "" : "",
    extractedAddress: simulation.extractedFields[0]?.value ?? "",
    extractedTask: simulation.extractedFields[1]?.value ?? "",
    extractedNotes: simulation.extractedFields[2]?.value ?? "",
    repeatClient: input.repeatClient,
    structuredReply: input.structuredReply,
    hasMeasurements: input.hasMeasurements,
    urgent: input.urgent,
    createdAt,
    reviewReason: simulation.routeState === "Need review" ? simulation.routeNote : undefined,
    ...overrides,
  };
}

function createDefaultDatabase(): LeadRoutingDatabase {
  return {
    leads: [
      createStoredLead(
        1,
        {
          ...initialSimulationInput,
        },
        "2026-03-07T08:20:00.000Z",
      ),
      createStoredLead(
        2,
        {
          clientName: "Андрей Никифоров",
          channel: "voice",
          entryPoint: "incoming_call",
          service: "architecture",
          budget: "small",
          region: "ekb",
          preferredVisitWindow: "Завтра, после 12:00",
          repeatClient: false,
          structuredReply: false,
          hasMeasurements: false,
          urgent: false,
          request: "Нужна консультация по архитектурному решению частного дома и повторный звонок после транскрибации.",
        },
        "2026-03-07T08:45:00.000Z",
        {
          status: "Need review",
          nextStep: "Проверить расшифровку и передать следующему специалисту или в колл-центр",
        },
      ),
      createStoredLead(
        3,
        {
          clientName: "Мария Белова",
          channel: "whatsapp",
          entryPoint: "site_cta",
          service: "design",
          budget: "medium",
          region: "tyumen",
          preferredVisitWindow: "Суббота, 12:00-15:00",
          repeatClient: true,
          structuredReply: true,
          hasMeasurements: false,
          urgent: true,
          request: "Запросила расчёт на дизайн спальни и детской, старт ремонта в апреле.",
        },
        "2026-03-07T09:00:00.000Z",
        {
          status: "Queued",
          nextStep: "Ожидает подтверждение доступности франчайзи и открытие моста WhatsApp",
        },
      ),
      createStoredLead(
        4,
        {
          clientName: "Дмитрий Артемьев",
          channel: "whatsapp",
          entryPoint: "site_cta",
          service: "kitchen",
          budget: "large",
          region: "chelyabinsk",
          preferredVisitWindow: "Завтра, 10:00-13:00",
          repeatClient: false,
          structuredReply: true,
          hasMeasurements: true,
          urgent: true,
          request: "Нужен срочный расчёт кухни премиум-сегмента под новый объект.",
        },
        "2026-03-07T09:15:00.000Z",
        {
          status: "Capacity blocked",
          nextStep: "Ожидает решение администратора по квоте и загрузке",
          reviewReason: "Подходящий франчайзи перегружен и требует ручного подтверждения.",
        },
      ),
    ],
    routingRules: defaultRoutingRules,
    franchisees: defaultFranchisees,
    meta: {
      lastLeadId: 4,
      updatedAt: new Date().toISOString(),
    },
  };
}

function createLocalLeadRecord(
  database: LeadRoutingDatabase,
  input: LeadSimulationInput,
) {
  const simulation = simulateLead(input, database.franchisees, database.routingRules);
  const nextLeadId = database.meta.lastLeadId + 1;
  const lead: Lead = {
    id: `lead-${nextLeadId}`,
    clientName: input.clientName,
    channel: input.channel,
    entryPoint: input.entryPoint,
    service: input.service,
    budget: input.budget,
    region: input.region,
    brief: input.request,
    preferredVisitWindow: input.preferredVisitWindow,
    status: simulation.routeState,
    priority: simulation.priority,
    aiScore: simulation.aiScore,
    nextStep: simulation.nextStep,
    assignedFranchiseeId: simulation.matchedFranchisee?.id ?? null,
    contactMode: input.channel === "voice" ? "masked_telephony" : "whatsapp_bridge",
    maskedContactLabel: simulation.contactPolicyLabel,
    bridgeModeLabel: simulation.bridgeModeLabel,
    acceptanceTimeoutSeconds: input.channel === "voice" ? 15 : 180,
    escalationTimeoutSeconds: input.channel === "voice" ? 45 : 900,
    transcript: input.channel === "voice" ? simulation.extractedFields[1]?.value ?? "" : "",
    extractedAddress: simulation.extractedFields[0]?.value ?? "",
    extractedTask: simulation.extractedFields[1]?.value ?? "",
    extractedNotes: simulation.extractedFields[2]?.value ?? "",
    repeatClient: input.repeatClient,
    structuredReply: input.structuredReply,
    hasMeasurements: input.hasMeasurements,
    urgent: input.urgent,
    createdAt: new Date().toISOString(),
    reviewReason: simulation.routeState === "Need review" ? simulation.routeNote : undefined,
  };

  database.meta.lastLeadId = nextLeadId;
  database.leads.push(lead);

  if (simulation.matchedFranchisee && simulation.routeState === "AI completed") {
    const franchisee = database.franchisees.find(
      (item) => item.id === simulation.matchedFranchisee?.id,
    );

    if (franchisee) {
      franchisee.acceptedLeads += 1;
      franchisee.loadPercent = Math.min(franchisee.loadPercent + 3, 100);
    }
  }

  return { lead, simulation };
}

async function ensureDatabase() {
  await mkdir(path.dirname(databasePath), { recursive: true });

  try {
    await readFile(databasePath, "utf8");
  } catch {
    await writeFile(databasePath, JSON.stringify(createDefaultDatabase(), null, 2), "utf8");
  }
}

async function writeDatabase(database: LeadRoutingDatabase) {
  database.meta.updatedAt = new Date().toISOString();
  await mkdir(path.dirname(databasePath), { recursive: true });
  const tempPath = `${databasePath}.${randomUUID()}.tmp`;
  const serialized = JSON.stringify(database, null, 2);

  try {
    await writeFile(tempPath, serialized, "utf8");
    await writeFile(databasePath, serialized, "utf8");
  } finally {
    await rm(tempPath, { force: true }).catch(() => undefined);
  }
}

async function readDatabase() {
  await ensureDatabase();

  try {
    const raw = await readFile(databasePath, "utf8");
    const parsed = JSON.parse(raw) as LeadRoutingDatabase;
    const normalized = normalizeDatabase(parsed);

    return normalized;
  } catch {
    const database = createDefaultDatabase();
    await writeDatabase(database);
    return database;
  }
}

async function resolveBackendMappingState(localDatabase: LeadRoutingDatabase) {
  const mode = getControlRoomDataMode();

  if (mode !== "backend-only") {
    return {
      franchisees: localDatabase.franchisees,
      routingRules: localDatabase.routingRules,
    };
  }

  if (shouldUseLocalFixtures()) {
    return {
      franchisees: localDatabase.franchisees,
      routingRules: localDatabase.routingRules,
    };
  }

  try {
    const [franchisees, routingRules] = await Promise.all([
      listAdminFranchisees(),
      listAdminRoutingRules(),
    ]);

    return {
      franchisees,
      routingRules,
    };
  } catch {
    return {
      franchisees: [],
      routingRules: [],
    };
  }
}

function createStatusCountMap(leads: Lead[]): DashboardStatusCounts {
  const counts = createStatusCounts();

  for (const lead of leads) {
    counts[lead.status] += 1;
  }

  return counts;
}

function createQaQueue(leads: Lead[]) {
  const manualReviewCount = leads.filter((lead) => lead.status === "Need review").length;
  const missedLeadCount = leads.filter(
    (lead) => lead.channel === "voice" && lead.status !== "AI completed",
  ).length;
  const blockedCount = leads.filter((lead) => lead.status === "Capacity blocked").length;
  const coldLeadCount = leads.filter((lead) => lead.aiScore < 70 || !lead.structuredReply).length;
  const bridgeWaitingCount = leads.filter(
    (lead) => lead.channel === "whatsapp" && lead.status === "Queued",
  ).length;

  return [
    `На ручной проверке: ${manualReviewCount} ${pluralizeRu(manualReviewCount, "лид", "лида", "лидов")}`,
    `Холодные заявки: ${coldLeadCount} ${pluralizeRu(coldLeadCount, "лид", "лида", "лидов")}`,
    `Пропущенные или незавершённые звонки: ${missedLeadCount} ${pluralizeRu(missedLeadCount, "случай", "случая", "случаев")}`,
    `Конфликтуют с квотами, гео или перегрузом: ${blockedCount} ${pluralizeRu(blockedCount, "заявка", "заявки", "заявок")}`,
    `Ждут открытия WhatsApp-моста: ${bridgeWaitingCount} ${pluralizeRu(bridgeWaitingCount, "заявка", "заявки", "заявок")}`,
  ];
}

export async function getDashboardData(): Promise<DashboardData> {
  const database = await readDatabase();
  const mappingState = await resolveBackendMappingState(database);
  let resolvedLeads = database.leads;

  if (!shouldUseLocalStore() && !shouldUseLocalFixtures()) {
    try {
      const backendLeads = await listBackendLeads(
        mappingState.franchisees,
        mappingState.routingRules,
      );
      if (backendLeads.length > 0 || getControlRoomDataMode() === "backend-only") {
        resolvedLeads = backendLeads;
      }
    } catch {
      resolvedLeads = canUseFallbackStore() ? database.leads : [];
    }
  }

  const activeFranchisees = mappingState.franchisees.filter((franchisee) => franchisee.active);
  const autoQualifiedLeads = resolvedLeads.filter((lead) => lead.status === "AI completed").length;
  const averageSlaMinutes =
    activeFranchisees.length > 0
      ? Math.round(
          activeFranchisees.reduce((total, item) => total + item.slaMinutes, 0) /
            activeFranchisees.length,
        )
      : 0;

  const sortedRules = reorderRules(mappingState.routingRules);
  const sortedLeads = [...resolvedLeads].sort((left, right) =>
    right.createdAt.localeCompare(left.createdAt),
  );
  const franchiseeAppLead =
    sortedLeads.find(
      (lead) =>
        lead.assignedFranchiseeId &&
        (lead.status === "Queued" || lead.status === "AI completed"),
    ) ?? null;

  const franchiseeAppPreview = franchiseeAppLead
    ? {
        leadId: franchiseeAppLead.id,
        clientName: franchiseeAppLead.clientName,
        franchiseeName:
          mappingState.franchisees.find((item) => item.id === franchiseeAppLead.assignedFranchiseeId)
            ?.name ?? "Не назначен",
        handoffOwner:
          franchiseeAppLead.service === "architecture"
            ? "Арендатор / специалист"
            : "Франчайзи / архитектор",
        priority: franchiseeAppLead.priority,
        entryPoint: franchiseeAppLead.entryPoint,
        preferredVisitWindow: franchiseeAppLead.preferredVisitWindow,
        nextStep: franchiseeAppLead.nextStep,
        status: franchiseeAppLead.status,
        maskedContactLabel: franchiseeAppLead.maskedContactLabel,
        bridgeModeLabel: franchiseeAppLead.bridgeModeLabel,
        acceptanceTimeoutLabel:
          franchiseeAppLead.channel === "voice"
            ? "15 секунд на ответ по звонку"
            : "3 минуты на принятие в приложении",
        escalationLabel:
          franchiseeAppLead.channel === "voice"
            ? "3 пропущенных дозвона подряд → колл-центр"
            : "15 минут без принятия → ОКК WhatsApp",
        extractedFields: [
          { label: "Адрес / окно", value: franchiseeAppLead.extractedAddress },
          { label: "Суть задачи", value: franchiseeAppLead.extractedTask },
          { label: "Примечания", value: franchiseeAppLead.extractedNotes },
        ],
        checklist: [
          franchiseeAppLead.channel === "voice"
            ? "Открыть расшифровку, подтвердить заявку и при необходимости перезвонить через АТС."
            : "Открыть карточку и принять заявку без раскрытия прямого номера клиента.",
          franchiseeAppLead.channel === "voice"
            ? "Проверить извлечённые GPT поля: адрес, суть задачи и примечания."
            : "Продолжить диалог из приложения, а система отправит ответ клиенту в WhatsApp.",
          "Если данных недостаточно, отправить заявку на добор или в ОКК по текущему регламенту.",
        ],
        actions:
          franchiseeAppLead.channel === "voice"
            ? [
                { code: "start_request", label: "\u041d\u0430\u0447\u0430\u0442\u044c \u0437\u0430\u044f\u0432\u043a\u0443" },
                { code: "reject", label: "\u041e\u0442\u043a\u043b\u043e\u043d\u0438\u0442\u044c" },
                { code: "call_via_ats", label: "\u041f\u043e\u0437\u0432\u043e\u043d\u0438\u0442\u044c \u0447\u0435\u0440\u0435\u0437 \u0410\u0422\u0421" },
              ] as const
            : [
                { code: "accept", label: "\u041f\u0440\u0438\u043d\u044f\u0442\u044c \u0432 \u0440\u0430\u0431\u043e\u0442\u0443" },
                { code: "open_whatsapp_bridge", label: "\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043c\u043e\u0441\u0442 WhatsApp" },
                { code: "return_to_review", label: "\u0412\u0435\u0440\u043d\u0443\u0442\u044c \u043d\u0430 \u0434\u043e\u0431\u043e\u0440" },
              ] as const,
      }
    : null;

  return {
    metrics: {
      newLeads: database.leads.length,
      autoQualificationRate:
        resolvedLeads.length > 0 ? Math.round((autoQualifiedLeads / resolvedLeads.length) * 100) : 0,
      averageSlaMinutes,
      activeScenarios: 4,
    },
    statusCounts: createStatusCountMap(resolvedLeads),
    leads: sortedLeads,
    franchiseeAppPreview,
    routingRules: sortedRules,
    franchisees: mappingState.franchisees,
    qaQueue: createQaQueue(resolvedLeads),
    roles,
    scenarioSteps,
    scenarioCards: [...channelScenarioCards],
    routingHighlights,
    acceptanceCriteria,
    collectedFields,
    lastUpdatedAt: database.meta.updatedAt,
  };
}

export async function getFranchisees() {
  if (getControlRoomDataMode() === "backend-only" && !shouldUseLocalFixtures()) {
    return normalizeFranchisees([]);
  }

  const database = await readDatabase();
  return database.franchisees;
}

export async function getRoutingRules() {
  if (getControlRoomDataMode() === "backend-only" && !shouldUseLocalFixtures()) {
    return reorderRules([]);
  }

  const database = await readDatabase();
  return reorderRules(database.routingRules);
}

export async function listLeads() {
  if (shouldUseLocalFixtures()) {
    const database = await readDatabase();
    return database.leads;
  }

  if (shouldUseLocalStore()) {
    const database = await readDatabase();
    return database.leads;
  }

  const database = await readDatabase();
  const mappingState = await resolveBackendMappingState(database);
  try {
    const backendLeads = await listBackendLeads(
      mappingState.franchisees,
      mappingState.routingRules,
    );
    if (backendLeads.length > 0 || getControlRoomDataMode() === "backend-only") {
      return backendLeads;
    }
  } catch {
    if (!canUseFallbackStore()) {
      return [];
    }
  }

  return database.leads;
}

export async function simulateLeadWithCurrentState(input: LeadSimulationInput) {
  const database = await readDatabase();
  return simulateLead(input, database.franchisees, database.routingRules);
}

export async function createLead(input: LeadSimulationInput) {
  if (shouldUseLocalFixtures()) {
    const database = await readDatabase();
    const created = createLocalLeadRecord(database, input);
    await writeDatabase(database);
    return created;
  }

  if (shouldUseLocalStore()) {
    const database = await readDatabase();
    const created = createLocalLeadRecord(database, input);
    await writeDatabase(database);
    return created;
  }

  const database = await readDatabase();
  try {
    return await createBackendLead(input, database.franchisees, database.routingRules);
  } catch {
    if (!canUseFallbackStore()) {
      throw new Error("Backend data mode is enabled and lead creation failed");
    }
  }
  const created = createLocalLeadRecord(database, input);
  await writeDatabase(database);
  return created;
}

export async function updateLead(
  leadId: string,
  patch: Partial<Pick<Lead, "status" | "assignedFranchiseeId" | "nextStep" | "reviewReason">>,
) {
  if (shouldUseLocalFixtures()) {
    const database = await readDatabase();
    const lead = database.leads.find((item) => item.id === leadId);

    if (!lead) {
      return null;
    }

    Object.assign(lead, patch);
    await writeDatabase(database);
    return lead;
  }

  if (!shouldUseLocalStore()) {
    try {
      const database = await readDatabase();
      const backendLeads = await listBackendLeads(database.franchisees, database.routingRules);
      const backendLead =
        backendLeads.find((item) => item.id === leadId || item.backendOrderId === leadId) ?? null;

      if (backendLead) {
        const updatedBackendLead = await updateBackendLead(backendLead, patch);
        if (updatedBackendLead) {
          return updatedBackendLead;
        }

        return {
          ...backendLead,
          ...patch,
          status: patch.status ?? backendLead.status,
          nextStep: patch.nextStep ?? backendLead.nextStep,
          reviewReason: patch.reviewReason ?? backendLead.reviewReason,
        };
      }
    } catch {
      if (!canUseFallbackStore()) {
        throw new Error("Backend data mode is enabled and lead update failed");
      }
    }
  }

  const database = await readDatabase();
  const lead = database.leads.find((item) => item.id === leadId);

  if (!lead) {
    return null;
  }

  Object.assign(lead, patch);
  await writeDatabase(database);

  return lead;
}

export async function updateRoutingRule(
  ruleId: string,
  patch: Partial<Pick<RoutingRule, "active" | "weight" | "threshold" | "priorityOrder">>,
) {
  if (getControlRoomDataMode() === "backend-only" && !shouldUseLocalFixtures()) {
    return null;
  }

  const database = await readDatabase();
  const index = database.routingRules.findIndex((item) => item.id === ruleId);

  if (index === -1) {
    return null;
  }

  database.routingRules[index] = {
    ...database.routingRules[index],
    ...patch,
  };

  if (typeof database.routingRules[index].weight === "number") {
    database.routingRules[index].weight = Math.max(
      0,
      Math.min(20, Math.round(database.routingRules[index].weight)),
    );
  }

  if (typeof database.routingRules[index].threshold === "number") {
    database.routingRules[index].threshold = Math.max(
      40,
      Math.min(95, Math.round(database.routingRules[index].threshold)),
    );
  }

  database.routingRules = reorderRules(database.routingRules);
  await writeDatabase(database);

  return database.routingRules.find((item) => item.id === ruleId) ?? null;
}

export async function updateFranchisee(
  franchiseeId: string,
  patch: Partial<Pick<Franchisee, "active" | "loadPercent" | "slaMinutes">>,
) {
  if (getControlRoomDataMode() === "backend-only" && !shouldUseLocalFixtures()) {
    return null;
  }

  const database = await readDatabase();
  const franchisee = database.franchisees.find((item) => item.id === franchiseeId);

  if (!franchisee) {
    return null;
  }

  Object.assign(franchisee, patch);
  franchisee.loadPercent = Math.max(0, Math.min(100, franchisee.loadPercent));
  franchisee.slaMinutes = Math.max(1, Math.min(240, franchisee.slaMinutes));
  await writeDatabase(database);

  return franchisee;
}

export async function resetDatabase() {
  if (getControlRoomDataMode() === "backend-only" && !shouldUseLocalFixtures()) {
    return createDefaultDatabase();
  }

  const database = createDefaultDatabase();
  await writeDatabase(database);
  return database;
}
