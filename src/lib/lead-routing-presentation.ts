import type {
  Channel,
  DashboardStatusCounts,
  LeadContactMode,
  LeadEntryPoint,
  LeadPriority,
  LeadStatus,
  RoutingRuleAppliesTo,
} from "@/lib/lead-routing-types";

export function pluralizeRu(
  value: number,
  one: string,
  few: string,
  many: string,
) {
  const remainder10 = value % 10;
  const remainder100 = value % 100;

  if (remainder10 === 1 && remainder100 !== 11) {
    return one;
  }

  if (remainder10 >= 2 && remainder10 <= 4 && (remainder100 < 12 || remainder100 > 14)) {
    return few;
  }

  return many;
}

export function formatLeadCount(count: number) {
  return `${count} ${pluralizeRu(count, "лид", "лида", "лидов")}`;
}

export function formatLeadStatus(status: LeadStatus) {
  switch (status) {
    case "AI completed":
      return "Передано ИИ";
    case "Need review":
      return "Нужна проверка";
    case "Queued":
      return "В очереди";
    case "Capacity blocked":
      return "Блок по квоте";
    default:
      return status;
  }
}

export function formatEntryPoint(entryPoint: LeadEntryPoint) {
  switch (entryPoint) {
    case "incoming_call":
      return "Входящий звонок";
    case "repeat_touchpoint":
      return "Повторное касание";
    case "site_cta":
    default:
      return "Сайт → WhatsApp";
  }
}

export function formatChannel(channel: Channel) {
  return channel === "whatsapp" ? "WhatsApp" : "Голосовой канал";
}

export function formatRuleAppliesTo(appliesTo: RoutingRuleAppliesTo) {
  if (appliesTo === "text") {
    return "Только текст";
  }

  if (appliesTo === "voice") {
    return "Только звонки";
  }

  return "Оба канала";
}

export function formatContactMode(contactMode: LeadContactMode) {
  return contactMode === "whatsapp_bridge"
    ? "WhatsApp-мост"
    : "Маскированная телефония";
}

export function formatLeadTimeout(seconds: number) {
  if (seconds % 60 === 0) {
    return `${seconds / 60} мин`;
  }

  return `${seconds} сек`;
}

export function formatLeadPriority(priority: LeadPriority) {
  switch (priority) {
    case "high":
      return "Высокий приоритет";
    case "medium":
      return "Рабочий приоритет";
    case "baseline":
    default:
      return "Базовый приоритет";
  }
}

export function leadPriorityTone(priority: LeadPriority) {
  switch (priority) {
    case "high":
      return "border-rose-300 bg-rose-500/10 text-rose-700";
    case "medium":
      return "border-amber-300 bg-amber-500/10 text-amber-800";
    case "baseline":
    default:
      return "border-slate-300 bg-slate-900/5 text-slate-700";
  }
}

export function leadStatusTone(status: LeadStatus) {
  switch (status) {
    case "AI completed":
      return "border-emerald-300 bg-emerald-500/10 text-emerald-700";
    case "Need review":
      return "border-amber-300 bg-amber-500/10 text-amber-800";
    case "Queued":
      return "border-slate-300 bg-slate-900/5 text-slate-700";
    case "Capacity blocked":
      return "border-rose-300 bg-rose-500/10 text-rose-700";
    default:
      return "border-slate-300 bg-slate-900/5 text-slate-700";
  }
}

export function formatUpdatedAt(timestamp: string) {
  return new Intl.DateTimeFormat("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

export function createStatusCounts(): DashboardStatusCounts {
  return {
    "AI completed": 0,
    "Need review": 0,
    Queued: 0,
    "Capacity blocked": 0,
  };
}
