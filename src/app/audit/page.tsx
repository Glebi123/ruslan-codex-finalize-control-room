import { ControlRoomShell } from "@/components/control-room-shell";
import { AuditWorkspacePanel } from "@/components/control-room-sections";
import { QcQueueActions } from "@/components/qc-queue-actions";
import { getControlRoomPageData } from "@/lib/control-room-page-data";

export const dynamic = "force-dynamic";

export default async function AuditPage() {
  const { dashboard, auditLogs, qcOrders, backendReachable } =
    await getControlRoomPageData();

  return (
    <ControlRoomShell
      active="audit"
      eyebrow="Панель"
      title="Аудит и контроль качества (QC)"
      description="Журнал действий и заказы, требующие ручной проверки."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      metrics={[
        {
          label: "События",
          value: String(auditLogs.length),
          detail: "последние записи журнала",
        },
        {
          label: "QC заказы",
          value: String(qcOrders.length),
          detail: "доступны для обработки",
        },
        {
          label: "На проверке",
          value: String(dashboard.statusCounts["Need review"]),
          detail: "по текущей очереди",
        },
        {
          label: "Пропущенные / отказы",
          value: String(
            countByStatus(qcOrders, "missed") + countByStatus(qcOrders, "refusal"),
          ),
          detail: "в QC очереди",
        },
      ]}
      actions={[
        { href: "/intake", label: "Очередь" },
        { href: "/analytics", label: "Аналитика", primary: true },
      ]}
      badges={[
        { label: "журнал событий" },
        { label: "контроль качества", tone: "warning" },
      ]}
    >
      <AuditWorkspacePanel auditLogs={auditLogs} qcOrders={qcOrders} />
      <QcQueueActions qcOrders={qcOrders} franchisees={dashboard.franchisees} />
    </ControlRoomShell>
  );
}

function countByStatus(
  orders: Array<{ status: "missed" | "refusal" | "canceled" }>,
  status: "missed" | "refusal",
) {
  return orders.filter((order) => order.status === status).length;
}
