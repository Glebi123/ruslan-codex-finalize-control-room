import Link from "next/link";

import { ControlRoomShell } from "@/components/control-room-shell";
import { TenantManagementPanel } from "@/components/tenant-management-panel";
import { getBackendReachability } from "@/lib/control-room-insights-backend";
import { controlRoomSections } from "@/lib/control-room-navigation";
import { listTenants } from "@/lib/control-room-tenants-backend";
import { listManagementCities } from "@/lib/control-room-specialist-whitelist-backend";

export const dynamic = "force-dynamic";

export default async function TenantsPage() {
  const [backendStatus, tenantsResult, citiesResult] = await Promise.allSettled([
    getBackendReachability(),
    listTenants(),
    listManagementCities(),
  ]);

  const tenants = tenantsResult.status === "fulfilled" ? tenantsResult.value : [];
  const cities = citiesResult.status === "fulfilled" ? citiesResult.value : [];
  const backendReachable =
    backendStatus.status === "fulfilled" &&
    backendStatus.value.reachable &&
    tenantsResult.status === "fulfilled";

  const activeTenants = tenants.filter((tenant) => tenant.isActive).length;
  const approvedTenants = tenants.filter((tenant) => tenant.isApproved).length;
  const testTenants = tenants.filter((tenant) => tenant.isOnTestPeriod).length;
  const relatedSections = controlRoomSections.filter((section) =>
    ["management", "documents", "routing"].includes(section.key),
  );

  return (
    <ControlRoomShell
      active="tenants"
      eyebrow="Исполнители"
      title="Профили исполнителей"
      description="Управляйте карточками специалистов, контактами, согласованием и статусом активности."
      backendReachable={backendReachable}
      updatedAt={new Date().toISOString()}
      metrics={[
        {
          label: "Всего",
          value: String(tenants.length),
          detail: "профилей",
        },
        {
          label: "Активные",
          value: String(activeTenants),
          detail: "сейчас доступны",
        },
        {
          label: "Согласованы",
          value: String(approvedTenants),
          detail: "готовы к назначениям",
        },
        {
          label: "Тестовый период",
          value: String(testTenants),
          detail: "пробный режим",
        },
      ]}
      actions={[
        { href: "/management", label: "Открыть управление" },
        { href: "/documents", label: "Открыть документы", primary: true },
      ]}
      badges={[
        { label: "API исполнителей (онлайн)", tone: backendReachable ? "success" : "warning" },
        {
          label: backendReachable ? "Редактирование включено" : "Резервный режим",
          tone: backendReachable ? "success" : "warning",
        },
      ]}
    >
      <div className="grid gap-6">
        <TenantManagementPanel
          tenants={tenants}
          backendReachable={backendReachable}
          cities={cities}
        />

        <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
          <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Связанные страницы</p>
          <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
            Следующие проверки для демо
          </h2>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {relatedSections.map((section) => (
              <Link
                key={section.key}
                href={section.href}
                className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4 transition hover:border-sky-300 hover:bg-white"
              >
                <p className="text-xs uppercase tracking-[0.18em] text-sky-700">{section.label}</p>
                <p className="mt-2 text-sm leading-6 text-slate-600">{section.description}</p>
                <p className="mt-4 text-sm font-medium text-sky-700">Открыть</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </ControlRoomShell>
  );
}
