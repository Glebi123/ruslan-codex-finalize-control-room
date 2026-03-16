import { ControlRoomShell } from "@/components/control-room-shell";
import { OperatingFlowPanel } from "@/components/control-room-sections";
import { RoutingAdminPanel } from "@/components/routing-admin-panel";
import {
  listAdminFranchisees,
  listAdminRoutingRules,
} from "@/lib/control-room-admin-backend";
import { getBackendReachability } from "@/lib/control-room-insights-backend";

export const dynamic = "force-dynamic";

export default async function RoutingPage() {
  const [backendStatus, routingRulesResult, franchiseesResult] = await Promise.allSettled([
    getBackendReachability(),
    listAdminRoutingRules(),
    listAdminFranchisees(),
  ]);

  const routingRules = routingRulesResult.status === "fulfilled" ? routingRulesResult.value : [];
  const franchisees = franchiseesResult.status === "fulfilled" ? franchiseesResult.value : [];
  const backendReachable =
    backendStatus.status === "fulfilled" &&
    backendStatus.value.reachable &&
    routingRulesResult.status === "fulfilled" &&
    franchiseesResult.status === "fulfilled";

  const activeRules = routingRules.filter((rule) => rule.active).length;
  const activeFranchisees = franchisees.filter((item) => item.active).length;
  const averageSlaMinutes =
    activeFranchisees > 0
      ? Math.round(
          franchisees
            .filter((item) => item.active)
            .reduce((total, item) => total + item.slaMinutes, 0) / activeFranchisees,
        )
      : 0;

  return (
    <ControlRoomShell
      active="routing"
      eyebrow="Маршрутизация"
      title="Правила маршрутизации"
      description="Управляйте приоритетами, порогами и загрузкой специалистов."
      backendReachable={backendReachable}
      updatedAt={new Date().toISOString()}
      metrics={[
        {
          label: "Активные правила",
          value: `${activeRules}/${routingRules.length}`,
          detail: "в текущем каскаде",
        },
        {
          label: "Активные специалисты",
          value: `${activeFranchisees}/${franchisees.length}`,
          detail: "доступны для назначения",
        },
        {
          label: "Средний SLA",
          value: `${averageSlaMinutes} мин`,
          detail: "по активным специалистам",
        },
        {
          label: "Блоки по загрузке",
          value: backendReachable ? "0" : "—",
          detail: backendReachable
            ? "по данным бэкенда"
            : "недоступно в резервном режиме",
        },
      ]}
      actions={[
        { href: "/intake", label: "Открыть очередь" },
        { href: "/context", label: "Открыть контекст", primary: true },
      ]}
      badges={[
        { label: "Каскад правил" },
        { label: "Текстовые и голосовые потоки", tone: "success" },
      ]}
    >
      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.12fr)_360px]">
        <div className="min-w-0">
          <RoutingAdminPanel routingRules={routingRules} franchisees={franchisees} />
        </div>
        <div className="grid gap-6">
          <OperatingFlowPanel />
        </div>
      </section>
    </ControlRoomShell>
  );
}
