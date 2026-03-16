import type { DashboardData } from "@/lib/lead-routing-types";
import type {
  AnalyticsOverview,
  QualityControlOrderSummary,
} from "@/lib/control-room-insights-backend";
import { describeService } from "@/lib/lead-routing-logic";
import { formatLeadStatus } from "@/lib/lead-routing-presentation";

type DashboardProps = {
  dashboard: DashboardData;
};

type AnalyticsProps = {
  analytics: AnalyticsOverview | null;
};

function formatSourceChannelForPeople(
  sourceChannel: AnalyticsOverview["channels"][number]["sourceChannel"],
) {
  switch (sourceChannel) {
    case "mobile_app":
      return "Мобильное приложение";
    case "site_whatsapp":
      return "Сайт → WhatsApp";
    case "direct_call":
      return "Прямой звонок";
    case "repeat_whatsapp":
      return "Повторный WhatsApp";
    default:
      return sourceChannel;
  }
}

function formatOrderStatusForPeople(
  status:
    | AnalyticsOverview["statuses"][number]["status"]
    | QualityControlOrderSummary["status"],
) {
  switch (status) {
    case "new":
      return "Новая";
    case "in_progress":
      return "В работе";
    case "awaiting_confirmation":
      return "Ожидает подтверждения";
    case "completed":
      return "Завершена";
    case "canceled":
      return "Отменена";
    case "missed":
      return "Пропущена";
    case "refusal":
      return "Отказ";
    default:
      return status;
  }
}

function formatAuditActionForPeople(action: string) {
  const dictionary: Record<string, string> = {
    "order.created": "Заказ создан",
    "order.assignment.created": "Назначение создано",
    "order.assignment.accepted": "Назначение принято",
    "order.assignment.started": "Работы начаты",
    "order.assignment.completed": "Работы завершены",
    "order.escalated_to_qc": "Передано в QC",
    "notification.created": "Уведомление создано",
    "notification.sent": "Уведомление отправлено",
  };

  return dictionary[action] ?? action;
}

function formatEntityTypeForPeople(entityType: string) {
  const dictionary: Record<string, string> = {
    order: "заказ",
    order_assignment: "назначение",
    notification: "уведомление",
  };

  return dictionary[entityType] ?? entityType;
}

function formatTimeseriesBucketForPeople(bucket: string) {
  const date = new Date(bucket);
  if (Number.isNaN(date.getTime())) {
    return bucket;
  }

  return date.toLocaleDateString("ru-RU");
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-300 bg-slate-50 px-5 py-6 text-sm text-slate-500">
      {message}
    </div>
  );
}

function SimpleListCard({
  eyebrow,
  title,
  items,
  emptyMessage,
}: {
  eyebrow: string;
  title: string;
  items: Array<{ key: string; title: string; detail: string }>;
  emptyMessage: string;
}) {
  return (
    <article className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-[0_24px_60px_rgba(15,23,42,0.08)]">
      <p className="text-xs uppercase tracking-[0.35em] text-sky-700">{eyebrow}</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{title}</h2>
      <div className="mt-5 space-y-3">
        {items.length === 0 ? (
          <EmptyState message={emptyMessage} />
        ) : (
          items.map((item) => (
            <div
              key={item.key}
              className="rounded-3xl border border-slate-200 bg-slate-50 px-5 py-4"
            >
              <div className="flex items-start justify-between gap-4">
                <p className="font-medium text-slate-900">{item.title}</p>
                <p className="text-sm text-slate-500">{item.detail}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </article>
  );
}

export function OverviewLaunchpad({ dashboard }: DashboardProps) {
  const items = dashboard.scenarioCards.map((card, index) => ({
    key: `scenario-${index}`,
    title: card.title,
    detail: card.detail,
  }));

  return (
    <SimpleListCard
      eyebrow="Навигация"
      title="Разделы"
      items={items}
      emptyMessage="Разделы пока недоступны."
    />
  );
}

export function OverviewLivePanel({ dashboard }: DashboardProps) {
  const items = dashboard.leads.slice(0, 4).map((lead) => ({
    key: lead.id,
    title: `${lead.clientName} · ${describeService(lead.service)} · ${formatLeadStatus(lead.status)}`,
    detail: lead.nextStep,
  }));

  return (
    <SimpleListCard
      eyebrow="Поток"
      title="Текущие заявки"
      items={items}
      emptyMessage="В очереди пока нет заявок."
    />
  );
}

export function OverviewAnalyticsPanel({ analytics }: AnalyticsProps) {
  const items = analytics
    ? [
        {
          key: "orders",
          title: `Заказы: ${analytics.orders.totalInRange}`,
          detail: `Завершено ${analytics.orders.completed}, выручка ${analytics.orders.revenueAmount} KZT`,
        },
        {
          key: "clients",
          title: `Клиенты: ${analytics.clients.total}`,
          detail: `Новых ${analytics.clients.newInRange}, повторных ${analytics.clients.repeatInRange}`,
        },
        {
          key: "specialists",
          title: `Специалисты: ${analytics.specialists.total}`,
          detail: `Одобрено ${analytics.specialists.approved}, активных ${analytics.specialists.activeInRange}`,
        },
      ]
    : [];

  return (
    <SimpleListCard
      eyebrow="Аналитика"
      title="Метрики системы"
      items={items}
      emptyMessage="Аналитика недоступна."
    />
  );
}

export function OverviewAuditPanel({
  auditLogs,
}: {
  auditLogs: Array<{ id: string; action: string; entityType: string; createdAt: string }>;
}) {
  const items = auditLogs.slice(0, 5).map((entry) => ({
    key: entry.id,
    title: `${formatAuditActionForPeople(entry.action)} · ${formatEntityTypeForPeople(entry.entityType)}`,
    detail: new Date(entry.createdAt).toLocaleString("ru-RU"),
  }));

  return (
    <SimpleListCard
      eyebrow="Аудит"
      title="Последние события системы"
      items={items}
      emptyMessage="Журнал аудита пуст или недоступен."
    />
  );
}

export function OperatingFlowPanel() {
  return (
    <article className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-[0_24px_60px_rgba(15,23,42,0.08)]">
      <p className="text-xs uppercase tracking-[0.35em] text-sky-700">Поток</p>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">
        Основной сценарий
      </h2>
      <ol className="mt-5 space-y-3 text-sm text-slate-600">
        <li>1. Квалификация обращения и создание заявки.</li>
        <li>2. Оценка маршрутизации и выбор кандидата.</li>
        <li>3. Назначение специалиста или эскалация.</li>
        <li>4. Выполнение заказа, чат и документы.</li>
      </ol>
    </article>
  );
}

export function RoutingHighlightsPanel({ dashboard }: DashboardProps) {
  const items = dashboard.routingRules.slice(0, 6).map((rule) => ({
    key: rule.id,
    title: rule.name,
    detail: `Приоритет ${rule.priorityOrder} · вес ${rule.weight}`,
  }));

  return (
    <SimpleListCard
      eyebrow="Маршрутизация"
      title="Каскад правил"
      items={items}
      emptyMessage="Активных правил пока нет."
    />
  );
}

export function AnalyticsWorkspacePanel({ analytics }: AnalyticsProps) {
  const categoryItems =
    analytics?.categories.slice(0, 5).map((category) => ({
      key: category.categoryId,
      title: category.categoryName,
      detail: `${category.ordersCount} заявок`,
    })) ?? [];

  const channelItems =
    analytics?.channels.map((channel) => ({
      key: channel.sourceChannel,
      title: formatSourceChannelForPeople(channel.sourceChannel),
      detail: `${channel.ordersCount}`,
    })) ?? [];

  const statusItems =
    analytics?.statuses.map((status) => ({
      key: status.status,
      title: formatOrderStatusForPeople(status.status),
      detail: `${status.ordersCount}`,
    })) ?? [];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <SimpleListCard
        eyebrow="Аналитика"
        title="Метрики системы"
        items={categoryItems}
        emptyMessage="Категорий в аналитике пока нет."
      />
      <div className="grid gap-6">
        <SimpleListCard
          eyebrow="Каналы"
          title="Срез по потоку"
          items={[...channelItems, ...statusItems]}
          emptyMessage="Срез пока недоступен."
        />
        <SimpleListCard
          eyebrow="Динамика"
          title="Последние точки"
          items={
            analytics?.timeseries.slice(-4).map((point, index) => ({
              key: `point-${index}`,
              title: formatTimeseriesBucketForPeople(point.bucket),
              detail: `${point.ordersCount} заказов`,
            })) ?? []
          }
          emptyMessage="Динамика пока пустая."
        />
      </div>
    </div>
  );
}

export function AuditWorkspacePanel({
  auditLogs,
  qcOrders,
}: {
  auditLogs: Array<{ id: string; action: string; entityType: string; createdAt: string }>;
  qcOrders: QualityControlOrderSummary[];
}) {
  const auditItems = auditLogs.slice(0, 8).map((entry) => ({
    key: entry.id,
    title: `${formatAuditActionForPeople(entry.action)} · ${formatEntityTypeForPeople(entry.entityType)}`,
    detail: new Date(entry.createdAt).toLocaleString("ru-RU"),
  }));

  const qcItems = qcOrders.map((order) => ({
    key: order.orderId,
    title: order.orderNumber,
    detail: `${formatOrderStatusForPeople(order.status)}${order.lastRefusalReason ? ` · ${order.lastRefusalReason}` : ""}`,
  }));

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
      <SimpleListCard
        eyebrow="Аудит"
        title="Последние события системы"
        items={auditItems}
        emptyMessage="Журнал аудита пуст или недоступен."
      />
      <SimpleListCard
        eyebrow="QC очередь"
        title="Заказы на проверке"
        items={qcItems}
        emptyMessage="QC-очередь пустая."
      />
    </div>
  );
}

export function FranchiseeAppPreviewPanel({ dashboard }: DashboardProps) {
  const items = dashboard.franchisees.slice(0, 4).map((franchisee) => ({
    key: franchisee.id,
    title: franchisee.name,
    detail: `${franchisee.regions.join(", ")} · ${franchisee.active ? "активен" : "пауза"}`,
  }));

  return (
    <SimpleListCard
      eyebrow="Исполнители"
      title="Превью выдачи"
      items={items}
      emptyMessage="Исполнители пока не настроены."
    />
  );
}

export function QaQueuePanel({ dashboard }: DashboardProps) {
  const items = dashboard.qaQueue.map((item, index) => ({
    key: `qa-${index}`,
    title: item,
    detail: "контроль качества",
  }));

  return (
    <SimpleListCard
      eyebrow="QC"
      title="Очередь проверки"
      items={items}
      emptyMessage="QC-очередь пустая."
    />
  );
}

export function QualificationSupportPanels({ dashboard }: DashboardProps) {
  const fieldItems = dashboard.collectedFields.map((field, index) => ({
    key: `field-${index}`,
    title: field,
    detail: "обязательное поле",
  }));

  const scenarioItems = dashboard.scenarioCards.map((scenario) => ({
    key: scenario.title,
    title: scenario.title,
    detail: scenario.detail,
  }));

  return (
    <div className="grid gap-6">
      <SimpleListCard
        eyebrow="Квалификация"
        title="Собираемые поля"
        items={fieldItems}
        emptyMessage="Список полей пока не настроен."
      />
      <SimpleListCard
        eyebrow="Сценарии"
        title="Активные потоки"
        items={scenarioItems}
        emptyMessage="Сценарии пока не заданы."
      />
    </div>
  );
}

export function AcceptanceCriteriaPanel({ dashboard }: DashboardProps) {
  const items = dashboard.acceptanceCriteria.map((criterion, index) => ({
    key: `criterion-${index}`,
    title: criterion,
    detail: "контроль выполнения",
  }));

  return (
    <SimpleListCard
      eyebrow="Критерии"
      title="Что должно работать"
      items={items}
      emptyMessage="Критерии приемки пока не заданы."
    />
  );
}

export function RolesPanel({ dashboard }: DashboardProps) {
  const items = dashboard.roles.map((role) => ({
    key: role.title,
    title: role.title,
    detail: role.detail,
  }));

  return (
    <SimpleListCard
      eyebrow="Роли"
      title="Участники системы"
      items={items}
      emptyMessage="Роли пока не определены."
    />
  );
}

