export type ControlRoomSectionKey =
  | "home"
  | "qualification"
  | "categories"
  | "tenants"
  | "documents"
  | "management"
  | "notifications"
  | "intake"
  | "routing"
  | "analytics"
  | "audit"
  | "context";

export const controlRoomSections = [
  {
    key: "home",
    href: "/",
    label: "Обзор",
    description: "Сводка по системе и быстрый доступ к рабочим разделам.",
  },
  {
    key: "qualification",
    href: "/qualification",
    label: "Квалификация",
    description: "Поля квалификации, проверки ИИ и валидация перед передачей.",
  },
  {
    key: "categories",
    href: "/categories",
    label: "Категории",
    description: "Каталог категорий для квалификации и маршрутизации.",
  },
  {
    key: "tenants",
    href: "/tenants",
    label: "Исполнители",
    description: "Профили специалистов, статусы, контакты и готовность к назначениям.",
  },
  {
    key: "documents",
    href: "/documents",
    label: "Документы",
    description: "Шаблоны актов, гарантий и договорных документов.",
  },
  {
    key: "management",
    href: "/management",
    label: "Менеджмент",
    description: "Список допуска (whitelist), тестовые периоды, оплаты и сопровождение специалистов.",
  },
  {
    key: "notifications",
    href: "/notifications",
    label: "Уведомления",
    description: "Сервисные и массовые уведомления по сегментам пользователей.",
  },
  {
    key: "intake",
    href: "/intake",
    label: "Интейк",
    description: "Входящая очередь, QA-статус и передача заявок.",
  },
  {
    key: "routing",
    href: "/routing",
    label: "Маршрутизация",
    description: "Правила распределения, приоритеты, квоты и загрузка специалистов.",
  },
  {
    key: "analytics",
    href: "/analytics",
    label: "Аналитика",
    description: "Метрики системы по заказам, каналам, категориям и специалистам.",
  },
  {
    key: "audit",
    href: "/audit",
    label: "Аудит / QC",
    description: "Журнал событий системы и очередь контроля качества.",
  },
  {
    key: "context",
    href: "/context",
    label: "Контекст",
    description: "Роли, сценарии и критерии приемки для текущего контура.",
  },
] as const satisfies ReadonlyArray<{
  key: ControlRoomSectionKey;
  href: string;
  label: string;
  description: string;
}>;

export function getControlRoomSection(key: ControlRoomSectionKey) {
  return controlRoomSections.find((section) => section.key === key) ?? controlRoomSections[0];
}
