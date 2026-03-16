import { ControlRoomShell } from "@/components/control-room-shell";
import {
  AcceptanceCriteriaPanel,
  OperatingFlowPanel,
  RolesPanel,
} from "@/components/control-room-sections";
import { getControlRoomPageData } from "@/lib/control-room-page-data";

export const dynamic = "force-dynamic";

export default async function ContextPage() {
  const { dashboard, backendReachable } = await getControlRoomPageData();

  return (
    <ControlRoomShell
      active="context"
      eyebrow="Панель"
      title="Контекст системы"
      description="Справочный экран по ролям, процессам и правилам работы."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      metrics={[
        {
          label: "Роли",
          value: String(dashboard.roles.length),
          detail: "доступные роли системы",
        },
        {
          label: "Критерии",
          value: String(dashboard.acceptanceCriteria.length),
          detail: "проверки по процессам",
        },
        {
          label: "Сценарии",
          value: String(dashboard.scenarioCards.length),
          detail: "основные точки входа",
        },
        {
          label: "Шаги",
          value: String(dashboard.scenarioSteps.length),
          detail: "этапы основного потока",
        },
      ]}
      actions={[
        { href: "/qualification", label: "Квалификация", primary: true },
        { href: "/routing", label: "Маршрутизация" },
      ]}
      badges={[
        { label: "Роли и процессы" },
        { label: "Справка", tone: "success" },
      ]}
    >
      <RolesPanel dashboard={dashboard} />
      <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <AcceptanceCriteriaPanel dashboard={dashboard} />
        <OperatingFlowPanel />
      </section>
    </ControlRoomShell>
  );
}
