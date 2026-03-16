import { ControlRoomShell } from "@/components/control-room-shell";
import { DocumentTemplatesPanel } from "@/components/document-templates-panel";
import { listDocumentTemplates } from "@/lib/control-room-document-templates-backend";
import { getControlRoomPageData } from "@/lib/control-room-page-data";

export const dynamic = "force-dynamic";

export default async function DocumentsPage() {
  const [{ backendReachable, dashboard }, templates] = await Promise.all([
    getControlRoomPageData(),
    listDocumentTemplates().catch(() => []),
  ]);

  const activeTemplates = templates.filter((template) => template.isActive).length;
  const contractTemplates = templates.filter(
    (template) => template.documentType === "contract",
  ).length;

  return (
    <ControlRoomShell
      active="documents"
      eyebrow="Панель"
      title="Документы"
      description="Шаблоны актов, гарантий и договоров для автоматической генерации."
      backendReachable={backendReachable}
      updatedAt={dashboard.lastUpdatedAt}
      metrics={[
        {
          label: "Всего шаблонов",
          value: String(templates.length),
          detail: "в системе",
        },
        {
          label: "Активные",
          value: String(activeTemplates),
          detail: "используются в генерации",
        },
        {
          label: "Договоры",
          value: String(contractTemplates),
          detail: "юридический пакет",
        },
        {
          label: "Заказы",
          value: String(dashboard.metrics.newLeads),
          detail: "могут генерировать акты и гарантии",
        },
      ]}
      actions={[
        { href: "/audit", label: "Аудит и QC" },
        { href: "/analytics", label: "Аналитика", primary: true },
      ]}
      badges={[
        { label: "Акты и гарантии" },
        { label: "Договоры и допсоглашения", tone: "success" },
      ]}
    >
      <DocumentTemplatesPanel templates={templates} />
    </ControlRoomShell>
  );
}
