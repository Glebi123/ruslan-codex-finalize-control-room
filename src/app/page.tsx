import { ControlRoomShell } from "@/components/control-room-shell";
import {
  OverviewAnalyticsPanel,
  OverviewAuditPanel,
  OverviewLaunchpad,
  OverviewLivePanel,
} from "@/components/control-room-sections";
import { getControlRoomPageData } from "@/lib/control-room-page-data";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { dashboard, analytics, auditLogs, backendReachable } =
    await getControlRoomPageData();

  return (
    <ControlRoomShell
      active="home"
      eyebrow="Панель"
      title="Обзор"
      description="Быстрый переход к квалификации, очереди, маршрутизации и контролю."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      metrics={[
        {
          label: "Новые заявки",
          value: String(dashboard.metrics.newLeads),
          detail: "в текущей очереди",
        },
        {
          label: "Автоквалификация",
          value: `${dashboard.metrics.autoQualificationRate}%`,
          detail: "без ручного шага",
        },
        {
          label: "Средний SLA",
          value: `${dashboard.metrics.averageSlaMinutes} мин`,
          detail: "по активным исполнителям",
        },
        {
          label: "Сценарии",
          value: String(dashboard.metrics.activeScenarios),
          detail: "активные каналы входа",
        },
      ]}
      actions={[
        { href: "/qualification", label: "Квалификация", primary: true },
        { href: "/intake", label: "Очередь" },
      ]}
    >
      <OverviewLaunchpad dashboard={dashboard} />
      <OverviewLivePanel dashboard={dashboard} />
      <OverviewAnalyticsPanel analytics={analytics} />
      <OverviewAuditPanel auditLogs={auditLogs} />
    </ControlRoomShell>
  );
}
