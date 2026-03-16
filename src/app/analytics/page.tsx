import { ControlRoomShell } from "@/components/control-room-shell";
import { AnalyticsWorkspacePanel } from "@/components/control-room-sections";
import { getControlRoomPageData } from "@/lib/control-room-page-data";

export const dynamic = "force-dynamic";

export default async function AnalyticsPage() {
  const { dashboard, analytics, backendReachable } = await getControlRoomPageData();

  return (
    <ControlRoomShell
      active="analytics"
      eyebrow="Панель"
      title="Аналитика"
      description="Метрики по заказам, клиентам, каналам и исполнителям."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      metrics={[
        {
          label: "Заказы",
          value: String(analytics?.orders.totalInRange ?? 0),
          detail: "за выбранный период",
        },
        {
          label: "Выручка",
          value: new Intl.NumberFormat("ru-RU", {
            maximumFractionDigits: 0,
          }).format(analytics?.orders.revenueAmount ?? 0),
          detail: "по завершенным заказам",
        },
        {
          label: "Клиенты",
          value: String(analytics?.clients.total ?? 0),
          detail: "в системе",
        },
        {
          label: "Специалисты",
          value: String(analytics?.specialists.total ?? 0),
          detail: "включая тестовый период",
        },
      ]}
      actions={[
        { href: "/routing", label: "Маршрутизация" },
        { href: "/audit", label: "Аудит и QC", primary: true },
      ]}
      badges={[{ label: "API аналитики", tone: "success" }]}
    >
      <AnalyticsWorkspacePanel analytics={analytics} />
    </ControlRoomShell>
  );
}

