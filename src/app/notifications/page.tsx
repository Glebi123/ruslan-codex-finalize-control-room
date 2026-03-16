import { NotificationBroadcastPanel } from "@/components/notification-broadcast-panel";
import { ControlRoomShell } from "@/components/control-room-shell";
import { listQualificationCategories } from "@/lib/control-room-categories-backend";
import { getControlRoomPageData } from "@/lib/control-room-page-data";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const [{ backendReachable, dashboard }, categories] = await Promise.all([
    getControlRoomPageData(),
    listQualificationCategories().catch(() => []),
  ]);

  return (
    <ControlRoomShell
      active="notifications"
      eyebrow="Панель"
      title="Уведомления"
      description="Массовые сервисные и маркетинговые сообщения по ролям, категориям и активности."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      metrics={[
        {
          label: "Каналы",
          value: "4",
          detail: "Push, SMS, WhatsApp, в приложении",
        },
        {
          label: "Категории",
          value: String(categories.length),
          detail: "доступны для фильтра",
        },
        {
          label: "Новые заявки",
          value: String(dashboard.metrics.newLeads),
          detail: "текущий объем очереди",
        },
        {
          label: "Сценарии",
          value: String(dashboard.metrics.activeScenarios),
          detail: "каналы и потоки доставки",
        },
      ]}
      actions={[
        { href: "/management", label: "Менеджмент" },
        { href: "/analytics", label: "Аналитика", primary: true },
      ]}
      badges={[
        { label: "API рассылки" },
        { label: "Фильтры по ролям и категориям", tone: "success" },
      ]}
    >
      <NotificationBroadcastPanel categories={categories} />
    </ControlRoomShell>
  );
}
