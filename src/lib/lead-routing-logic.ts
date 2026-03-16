import type {
  Budget,
  Channel,
  Franchisee,
  LeadEntryPoint,
  LeadSimulationInput,
  LeadSimulationResult,
  Region,
  RoleCard,
  RoutingRule,
  RoutingRuleAppliesTo,
  RoutingRuleCode,
  ScenarioCard,
  ScenarioStep,
  ServiceType,
  SystemCard,
} from "@/lib/lead-routing-types";

export const initialSimulationInput: LeadSimulationInput = {
  clientName: "Елена Смирнова",
  channel: "whatsapp",
  entryPoint: "site_cta",
  service: "kitchen",
  budget: "medium",
  region: "ekb",
  preferredVisitWindow: "Будни, 18:00-20:00",
  repeatClient: false,
  structuredReply: true,
  hasMeasurements: true,
  urgent: false,
  request: "Нужен проект кухни в нестандартную нишу, старт работ в следующем месяце.",
};

export const channelOptions: Array<{ id: Channel; label: string }> = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "voice", label: "Voice" },
];

export const entryPointOptions: Array<{ id: LeadEntryPoint; label: string }> = [
  { id: "site_cta", label: "Сайт → WhatsApp" },
  { id: "incoming_call", label: "Входящий звонок" },
  { id: "repeat_touchpoint", label: "Повторное касание" },
];

export const serviceOptions: Array<{ id: ServiceType; label: string }> = [
  { id: "kitchen", label: "Кухня / мебель" },
  { id: "design", label: "Дизайн-проект" },
  { id: "architecture", label: "Архитектура" },
];

export const budgetOptions: Array<{ id: Budget; label: string }> = [
  { id: "small", label: "До 200 тыс." },
  { id: "medium", label: "200-500 тыс." },
  { id: "large", label: "500 тыс.+" },
];

export const regionOptions: Array<{ id: Region; label: string }> = [
  { id: "ekb", label: "Екатеринбург" },
  { id: "tyumen", label: "Тюмень" },
  { id: "chelyabinsk", label: "Челябинск" },
];

export const roles: RoleCard[] = [
  {
    title: "Клиент",
    detail: "Инициирует контакт через WhatsApp или звонок и в идеальном сценарии быстро переводится в приложение без раскрытия прямого номера.",
  },
  {
    title: "ИИ-квалификатор",
    detail: "В WhatsApp или voice-канале определяет нишу, собирает минимум данных, транскрибирует звонок и формирует карточку заявки.",
  },
  {
    title: "Арендатор / специалист",
    detail: "Работает строго через мобильное приложение: принимает или отклоняет заявки, видит маскированный контакт и продолжает диалог через чат / АТС.",
  },
  {
    title: "ОКК / колл-центр",
    detail: "Перехватывает зависшие заявки, эскалации и пропущенные звонки, если автоматическая цепочка не завершилась вовремя.",
  },
  {
    title: "Администратор",
    detail: "Настраивает каскадные правила маршрутизации, квоты, приоритеты, справочники и параметры распределения.",
  },
];

export const scenarioSteps: ScenarioStep[] = [
  {
    title: "CTA или входящий звонок",
    detail: "Клиент приходит с сайта в единый WhatsApp или звонит на общий номер, где нишу определяет ИИ-квалификатор.",
  },
  {
    title: "Квалификация за первые секунды",
    detail: "В текстовом канале ассистент до 5 секунд собирает тип услуги, суть задачи и окно выезда, а в voice-канале фиксирует контекст для транскрибации.",
  },
  {
    title: "Карточка лида с закрытым контактом",
    detail: "Система формирует карточку без прямого номера клиента, добавляет SLA принятия и готовит handoff в мобильное приложение.",
  },
  {
    title: "Мост и эскалация",
    detail: "После принятия чат мостится между приложением и WhatsApp, а зависшие лиды или пропущенные звонки уходят в ОКК / колл-центр.",
  },
];

export const channelScenarioCards: ScenarioCard[] = [
  {
    title: "Сайт → WhatsApp",
    detail: "Основной текстовый сценарий: клиент переходит в единый номер, ИИ собирает минимум данных и передаёт лид в приложение без ручного прозвона.",
  },
  {
    title: "Voice → IVR + GPT",
    detail: "Голосовой сценарий: ИИ определяет нишу, система дозванивается арендаторам, затем делает транскрипт и автозаполнение полей заявки.",
  },
  {
    title: "Повторное касание",
    detail: "При повторном обращении система поднимает историю, прошлый контекст и пытается вернуть клиента в уже знакомый контур.",
  },
];

export const routingHighlights: SystemCard[] = [
  {
    title: "Каскадные правила",
    detail: "Администратор выстраивает порядок правил: гео, квоты, рейтинг, online-статус и защита от перегруза работают не отдельно, а как одна цепочка.",
  },
  {
    title: "Broadcast для текста",
    detail: "Для WhatsApp допускается сценарий «Кто быстрее»: заявка падает всем подходящим арендаторам одновременно, первый клик забирает лид.",
  },
  {
    title: "Маскированная телефония",
    detail: "В voice-сценарии прямой номер клиента не раскрывается: специалист видит только подменный номер АТС и может перезвонить через него.",
  },
  {
    title: "Автоизвлечение полей GPT",
    detail: "После разговора GPT вынимает адрес, суть задачи и примечания, чтобы специалист получал уже заполненную заявку без ручного ввода.",
  },
];

export const acceptanceCriteria = [
  "WhatsApp-бот квалифицирует клиента и передаёт заявку в систему с закрытым номером.",
  "Алгоритмы очередности, квот, рейтинга, гео и online-статуса реально участвуют в маршрутизации.",
  "Тайм-ауты соблюдаются по каналу: 3 минуты для текста и 15 секунд на один голосовой дозвон.",
  "После звонка карточка заявки содержит транскрипт и извлечённые ИИ поля «Адрес», «Суть задачи», «Примечания».",
  "После принятия заявки работает двусторонний мост между приложением специалиста и клиентом в WhatsApp.",
];

export const collectedFields = [
  "Точка входа",
  "Тип услуги / товара",
  "Суть задачи",
  "Бюджет",
  "Срок запуска",
  "География клиента",
  "Удобное окно для выезда/контакта",
  "Контактная политика и маскировка номера",
  "Адрес / примечания из GPT для voice-канала",
  "Готовность продолжать в приложении или через мост WhatsApp",
];

function findRule(rules: RoutingRule[], code: RoutingRuleCode) {
  return rules.find((rule) => rule.code === code);
}

function clampScore(value: number) {
  return Math.max(42, Math.min(98, value));
}

function appliesToChannel(channel: Channel, appliesTo: RoutingRuleAppliesTo) {
  if (appliesTo === "both") {
    return true;
  }

  return channel === "whatsapp" ? appliesTo === "text" : appliesTo === "voice";
}

function formatSeconds(seconds: number) {
  if (seconds % 60 === 0) {
    return `${seconds / 60} мин`;
  }

  return `${seconds} сек`;
}

function createAcceptanceTimeoutSeconds(channel: Channel) {
  return channel === "whatsapp" ? 180 : 15;
}

function createMaskedContactLabel(channel: Channel) {
  return channel === "whatsapp"
    ? "Номер скрыт, общение идёт через WhatsApp-мост"
    : "Номер скрыт, доступен только подменный номер АТС";
}

function createBridgeModeLabel(channel: Channel) {
  return channel === "whatsapp"
    ? "Чат приложение ↔ WhatsApp"
    : "Маскированная телефония ↔ автотранскрибация";
}

function createTranscriptPayload(form: LeadSimulationInput) {
  if (form.channel !== "voice") {
    return {
      transcript: "",
      extractedAddress: form.preferredVisitWindow
        ? `Окно контакта: ${form.preferredVisitWindow}`
        : "Адрес будет уточнён в чате после принятия заявки.",
      extractedTask: form.request,
      extractedNotes: form.structuredReply
        ? "Клиент готов продолжать диалог без звонка."
        : "После принятия может понадобиться добор данных через WhatsApp.",
    };
  }

  return {
    transcript: `Транскрипт звонка: клиент описал запрос «${form.request}» и ожидает обратную связь по маскированной телефонии.`,
    extractedAddress: form.preferredVisitWindow
      ? `Адрес / окно из разговора: ${form.preferredVisitWindow}`
      : "Адрес нужно извлечь или уточнить после расшифровки звонка.",
    extractedTask: form.request,
    extractedNotes: form.urgent
      ? "Срочный голосовой лид: после расшифровки нужен приоритетный перезвон."
      : "Звонок завершён, GPT должна заполнить карточку без участия оператора.",
  };
}

export function requiresPreferredVisitWindow(
  service: ServiceType,
  hasMeasurements: boolean,
) {
  return service === "kitchen" || service === "design" || hasMeasurements;
}

export function describeBudget(budget: Budget) {
  if (budget === "large") return "500 тыс.+";
  if (budget === "medium") return "200-500 тыс.";
  return "до 200 тыс.";
}

export function describeEntryPoint(entryPoint: LeadEntryPoint) {
  if (entryPoint === "incoming_call") return "входящий звонок";
  if (entryPoint === "repeat_touchpoint") return "повторное касание";
  return "сайт → WhatsApp";
}

export function describeChannel(channel: Channel) {
  return channel === "whatsapp" ? "WhatsApp" : "голосовой канал";
}

export function describeService(service: ServiceType) {
  if (service === "architecture") return "архитектура";
  if (service === "design") return "дизайн-проект";
  return "кухня / мебель";
}

export function describeRegion(region: Region) {
  if (region === "tyumen") return "Тюмень";
  if (region === "chelyabinsk") return "Челябинск";
  return "Екатеринбург";
}

export function describePriority(priority: "high" | "medium" | "baseline") {
  if (priority === "high") return "Высокий приоритет";
  if (priority === "medium") return "Рабочий приоритет";
  return "Базовый приоритет";
}

export function describeRuleApplicability(appliesTo: RoutingRuleAppliesTo) {
  if (appliesTo === "text") {
    return "только текст";
  }
  if (appliesTo === "voice") {
    return "только звонки";
  }
  return "оба канала";
}

export function simulateLead(
  form: LeadSimulationInput,
  franchisees: Franchisee[],
  routingRules: RoutingRule[],
): LeadSimulationResult {
  const fairQueueRule = findRule(routingRules, "fair-queue");
  const quotaRule = findRule(routingRules, "quota-share");
  const broadcastRule = findRule(routingRules, "broadcast-fastest");
  const ratingRule = findRule(routingRules, "rating-priority");
  const geoPriorityRule = findRule(routingRules, "geo-priority");
  const onlineStatusRule = findRule(routingRules, "online-status-priority");
  const lowScoreRule = findRule(routingRules, "low-score-review");
  const capacityGuardRule = findRule(routingRules, "capacity-guard");

  const lowScoreThreshold = lowScoreRule?.threshold ?? 70;
  const capacityThreshold = capacityGuardRule?.threshold ?? 85;
  const visitWindowRequired = requiresPreferredVisitWindow(form.service, form.hasMeasurements);
  const handoffOwner =
    form.service === "architecture"
      ? "Арендатор / специалист"
      : "Франчайзи / архитектор";
  const acceptanceTimeoutSeconds = createAcceptanceTimeoutSeconds(form.channel);
  const acceptanceTimeoutLabel =
    form.channel === "whatsapp"
      ? "3 минуты на принятие заявки в приложении"
      : "15 секунд на ответ по звонку";
  const escalationLabel =
    form.channel === "whatsapp"
      ? "15 минут до перевода в ОКК WhatsApp"
      : "3 пропущенных дозвона подряд → колл-центр";
  const bridgeModeLabel = createBridgeModeLabel(form.channel);
  const contactPolicyLabel = createMaskedContactLabel(form.channel);
  const transcriptPayload = createTranscriptPayload(form);

  let score = 48;
  const reasons: string[] = [];

  if (form.entryPoint === "site_cta") {
    score += 10;
    reasons.push("Лид пришёл с CTA сайта в единый WhatsApp-сценарий без ручного обзвона.");
  } else if (form.entryPoint === "repeat_touchpoint") {
    score += 8;
    reasons.push("Повторное касание поднимает историю клиента и упрощает маршрутизацию.");
  } else {
    score += 5;
    reasons.push("Входящий звонок требует IVR-маршрутизации и постобработки после разговора.");
  }

  if (form.channel === "whatsapp") {
    score += 14;
    reasons.push("ИИ-квалификатор может уточнить нишу и суть запроса за первые 5 секунд диалога.");
  } else {
    score += 6;
    reasons.push("Voice-лид потребует транскрипт и GPT-извлечение адреса, сути и примечаний.");
  }

  if (form.service === "kitchen") {
    score += 16;
    reasons.push("Сценарий кухни хорошо стандартизирован и быстро уходит в приложение исполнителя.");
  } else if (form.service === "design") {
    score += 13;
    reasons.push("Дизайн-проект попадает в базовый поток с понятной категоризацией и window-based handoff.");
  } else {
    score += 10;
    reasons.push("Архитектурный запрос квалифицируется, но чаще нуждается в ручном контроле деталей.");
  }

  if (form.budget === "large") {
    score += 16;
    reasons.push("Высокий бюджет поднимает приоритет в очереди и шанс быстрого принятия.");
  } else if (form.budget === "medium") {
    score += 10;
    reasons.push("Средний бюджет достаточно хорош для автоматического распределения.");
  } else {
    score += 4;
    reasons.push("Низкий бюджет не блокирует заявку, но снижает приоритет в каскаде.");
  }

  if (form.repeatClient) {
    score += 7;
    reasons.push("Повторный клиент получает дополнительный приоритет на возврат в знакомый контур.");
  }

  if (form.structuredReply) {
    score += 8;
    reasons.push("Клиент готов продолжать в приложении или через мост WhatsApp без прямого созвона.");
  } else {
    score -= 6;
    reasons.push("Потребуется дополнительный handoff, потому что клиент не готов к структурированному продолжению.");
  }

  if (form.hasMeasurements) {
    score += 7;
    reasons.push("Есть вложения или замеры, значит карточка лида будет более полной уже на входе.");
  }

  if (form.preferredVisitWindow.trim().length >= 4) {
    score += 4;
    reasons.push("Есть окно выезда или визита, это ускоряет приём заявки специалистом.");
  } else if (visitWindowRequired) {
    score -= 10;
    reasons.push("Не хватает окна выезда, поэтому лид нужно дозаполнить до handoff.");
  }

  if (form.urgent) {
    score += 5;
    reasons.push("Срочность усиливает приоритет при эскалациях и выборе исполнителя.");
  }

  const aiScore = clampScore(score);
  const priority =
    aiScore >= 84 || form.urgent || (form.repeatClient && form.budget !== "small")
      ? "high"
      : aiScore >= 68
        ? "medium"
        : "baseline";

  const activeRules = routingRules
    .filter((rule) => rule.active && appliesToChannel(form.channel, rule.appliesTo))
    .sort((left, right) => left.priorityOrder - right.priorityOrder);

  const activeFranchisees = franchisees.filter((item) => item.active);
  const totalAccepted = Math.max(
    activeFranchisees.reduce((sum, item) => sum + item.acceptedLeads, 0),
    1,
  );

  const matching = activeFranchisees
    .filter((item) => item.services.includes(form.service))
    .sort((left, right) => {
      const leftShareTarget =
        form.channel === "whatsapp" ? left.textSharePercent : left.voiceSharePercent;
      const rightShareTarget =
        form.channel === "whatsapp" ? right.textSharePercent : right.voiceSharePercent;

      const leftQueuePenalty = (fairQueueRule?.active ? fairQueueRule.weight : 0) * left.acceptedLeads;
      const rightQueuePenalty = (fairQueueRule?.active ? fairQueueRule.weight : 0) * right.acceptedLeads;
      const leftQuotaPenalty =
        (quotaRule?.active ? quotaRule.weight : 0) *
        Math.max((left.acceptedLeads / totalAccepted) * 100 - leftShareTarget, 0);
      const rightQuotaPenalty =
        (quotaRule?.active ? quotaRule.weight : 0) *
        Math.max((right.acceptedLeads / totalAccepted) * 100 - rightShareTarget, 0);
      const leftGeoPenalty =
        left.regions.includes(form.region) || !geoPriorityRule?.active
          ? 0
          : geoPriorityRule.weight * 12;
      const rightGeoPenalty =
        right.regions.includes(form.region) || !geoPriorityRule?.active
          ? 0
          : geoPriorityRule.weight * 12;
      const leftOnlinePenalty =
        (onlineStatusRule?.active ? onlineStatusRule.weight : 0) *
        Math.round(left.lastActiveMinutes / 5);
      const rightOnlinePenalty =
        (onlineStatusRule?.active ? onlineStatusRule.weight : 0) *
        Math.round(right.lastActiveMinutes / 5);
      const leftRatingBonus = (ratingRule?.active ? ratingRule.weight : 0) * left.rating * 4;
      const rightRatingBonus = (ratingRule?.active ? ratingRule.weight : 0) * right.rating * 4;

      const leftScore =
        leftQueuePenalty +
        leftQuotaPenalty +
        leftGeoPenalty +
        leftOnlinePenalty +
        left.loadPercent +
        left.slaMinutes -
        leftRatingBonus;
      const rightScore =
        rightQueuePenalty +
        rightQuotaPenalty +
        rightGeoPenalty +
        rightOnlinePenalty +
        right.loadPercent +
        right.slaMinutes -
        rightRatingBonus;

      return leftScore - rightScore;
    });

  const matchedFranchisee = matching[0] ?? null;
  const capacityBlocked = matchedFranchisee
    ? capacityGuardRule?.active && matchedFranchisee.loadPercent >= capacityThreshold
    : false;
  const manualReview =
    (lowScoreRule?.active && aiScore < lowScoreThreshold) ||
    (!form.structuredReply && form.channel === "voice") ||
    (form.service === "architecture" && form.budget === "small") ||
    (visitWindowRequired && form.preferredVisitWindow.trim().length < 4);

  const routingModeLabel =
    form.channel === "whatsapp" && broadcastRule?.active
      ? "Broadcast + каскад правил"
      : "Каскад правил по очереди";
  const transcriptStateLabel =
    form.channel === "voice"
      ? "После разговора GPT заполняет адрес, суть задачи и примечания в карточке арендатора."
      : "После принятия заявки система мостит чат между приложением специалиста и клиентом в WhatsApp.";

  let route = "ОКК / колл-центр";
  let routeState: LeadSimulationResult["routeState"] = "Need review";
  let routeNote = "Заявка уходит на ручную проверку перед передачей в приложение.";
  let nextStep = "Передать в ОКК на ручную проверку";

  if (!manualReview && matchedFranchisee && !capacityBlocked) {
    route = matchedFranchisee.name;
    routeState = "AI completed";
    routeNote =
      form.channel === "whatsapp" && broadcastRule?.active
        ? "Текстовая заявка может уйти broadcast-режимом всем кандидатам, но текущий приоритетный получатель уже рассчитан."
        : "Система может передать лид напрямую в мобильное приложение арендатора.";
    nextStep = `Отправить франчайзи ${matchedFranchisee.name}`;
  } else if (!manualReview && matchedFranchisee && capacityBlocked) {
    route = "Проверка квоты";
    routeState = "Capacity blocked";
    routeNote = "Подходящий франчайзи найден, но квота или загрузка требует подтверждения администратора.";
    nextStep = "Ожидает подтверждение доступности франчайзи";
  }

  const routingCascade = activeRules.map((rule) => ({
    label: `${String(rule.priorityOrder).padStart(2, "0")}. ${rule.name}`,
    detail: `${rule.description} Сейчас правило действует на ${describeRuleApplicability(rule.appliesTo)}.`,
  }));

  return {
    aiScore,
    priority,
    handoffOwner,
    route,
    routeState,
    routeNote,
    nextStep,
    matchedFranchisee,
    reasons,
    routingModeLabel,
    acceptanceTimeoutLabel,
    escalationLabel,
    bridgeModeLabel,
    contactPolicyLabel,
    transcriptStateLabel,
    routingCascade,
    extractedFields: [
      { label: "Адрес / окно", value: transcriptPayload.extractedAddress },
      { label: "Суть задачи", value: transcriptPayload.extractedTask },
      { label: "Примечания", value: transcriptPayload.extractedNotes },
    ],
    leadCard: [
      { label: "Клиент", value: form.clientName },
      { label: "Точка входа", value: describeEntryPoint(form.entryPoint) },
      { label: "Канал", value: describeChannel(form.channel) },
      { label: "Категория", value: describeService(form.service) },
      { label: "Получатель", value: handoffOwner },
      { label: "Приоритет", value: describePriority(priority) },
      { label: "Регион", value: describeRegion(form.region) },
      { label: "Бюджет", value: describeBudget(form.budget) },
      { label: "SLA принятия", value: formatSeconds(acceptanceTimeoutSeconds) },
      { label: "Эскалация", value: escalationLabel },
      { label: "Контакт", value: contactPolicyLabel },
      { label: "Мост / канал", value: bridgeModeLabel },
      { label: "Окно выезда", value: form.preferredVisitWindow || "нужно уточнение" },
      {
        label: "Формат продолжения",
        value: form.structuredReply ? "структурированный интерфейс" : "нужен добор данных",
      },
    ],
  };
}
