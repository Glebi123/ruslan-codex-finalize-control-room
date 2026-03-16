import { ControlRoomShell } from "@/components/control-room-shell";
import { SpecialistManagementPanel } from "@/components/specialist-management-panel";
import { SpecialistWhitelistPanel } from "@/components/specialist-whitelist-panel";
import { listQualificationCategories } from "@/lib/control-room-categories-backend";
import { getControlRoomPageData } from "@/lib/control-room-page-data";
import { listManagedSpecialists } from "@/lib/control-room-management-backend";
import {
  listManagementCities,
  listSpecialistWhitelist,
} from "@/lib/control-room-specialist-whitelist-backend";

export const dynamic = "force-dynamic";

export default async function ManagementPage() {
  const pageData = await getControlRoomPageData();
  const [entries, categories, specialists, cities] = await Promise.all([
    listSpecialistWhitelist().catch(() => []),
    listQualificationCategories().catch(() => []),
    listManagedSpecialists().catch(() => []),
    listManagementCities().catch(() => []),
  ]);

  const activeEntries = entries.filter((entry) => entry.isActive);
  const configuredCategories = new Set(
    activeEntries.flatMap((entry) =>
      entry.categories.map((category) => category.categoryId),
    ),
  );

  return (
    <ControlRoomShell
      active="management"
      eyebrow="Панель"
      title="Управление специалистами"
      description="Список допуска специалистов (whitelist), тестовый период и оплаты по категориям."
      badges={[
        { label: "Менеджер продаж" },
        { label: `${activeEntries.length} активных записей`, tone: "success" },
      ]}
      metrics={[
        {
          label: "Записи в списке допуска",
          value: String(entries.length),
          detail: `${activeEntries.length} активных`,
        },
        {
          label: "Категории в работе",
          value: String(configuredCategories.size),
          detail: "связаны со списком допуска",
        },
        {
          label: "Всего категорий",
          value: String(categories.length),
          detail: "доступны для привязки",
        },
        {
          label: "Сервер",
          value: pageData.backendReachable ? "ДОСТУПЕН" : "НЕДОСТУПЕН",
          detail: pageData.backendReachable
            ? "раздел управления доступен"
            : "раздел управления недоступен",
        },
      ]}
      actions={[
        { label: "Маршрутизация", href: "/routing" },
        { label: "Документы", href: "/documents" },
        { label: "Уведомления", href: "/notifications" },
      ]}
      backendReachable={pageData.backendReachable}
      updatedAt={pageData.dashboard.lastUpdatedAt}
    >
      <div className="grid gap-6">
        <SpecialistWhitelistPanel entries={entries} categories={categories} cities={cities} />
        <SpecialistManagementPanel specialists={specialists} />
      </div>
    </ControlRoomShell>
  );
}
