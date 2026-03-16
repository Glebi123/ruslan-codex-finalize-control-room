import { ControlRoomShell } from "@/components/control-room-shell";
import { QualificationConfigPanel } from "@/components/qualification-config-panel";
import { QualificationSupportPanels } from "@/components/control-room-sections";
import { LeadRoutingSimulator } from "@/components/lead-routing-simulator";
import { listQualificationCategories } from "@/lib/control-room-categories-backend";
import { getControlRoomPageData } from "@/lib/control-room-page-data";
import { formatLeadStatus } from "@/lib/lead-routing-presentation";

export const dynamic = "force-dynamic";

export default async function QualificationPage() {
  const [{ dashboard, initialForm, initialSimulation, backendReachable }, categories] =
    await Promise.all([
      getControlRoomPageData(),
      listQualificationCategories().catch(() => []),
    ]);

  return (
    <ControlRoomShell
      active="qualification"
      eyebrow="Квалификация"
      title="Квалификация заявки"
      description="Соберите данные по заявке и проверьте результат маршрутизации перед передачей."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      compact
      metrics={[
        {
          label: "Автоквалификация",
          value: `${dashboard.metrics.autoQualificationRate}%`,
          detail: "без ручного шага",
        },
        {
          label: "Сценарии",
          value: String(dashboard.metrics.activeScenarios),
          detail: "активные потоки",
        },
        {
          label: "Поля",
          value: String(dashboard.collectedFields.length),
          detail: "проверяются до передачи",
        },
        {
          label: "Нужна проверка",
          value: String(dashboard.statusCounts["Need review"]),
          detail: formatLeadStatus("Need review"),
        },
      ]}
      actions={[
        { href: "/intake", label: "Открыть очередь интейка", primary: true },
        { href: "/routing", label: "Открыть правила маршрутизации" },
      ]}
      badges={[
        { label: `${dashboard.statusCounts.Queued} в очереди` },
        {
          label: `${dashboard.statusCounts["AI completed"]} передано`,
          tone: "success",
        },
        {
          label: `${dashboard.statusCounts["Need review"]} на проверке`,
          tone: "warning",
        },
      ]}
    >
      <section className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <LeadRoutingSimulator initialForm={initialForm} initialSimulation={initialSimulation} />
        <QualificationSupportPanels dashboard={dashboard} />
      </section>
      <section className="mt-6">
        <QualificationConfigPanel categories={categories} />
      </section>
    </ControlRoomShell>
  );
}
