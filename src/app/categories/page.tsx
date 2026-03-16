import Link from "next/link";

import { CategoryManagementPanel } from "@/components/category-management-panel";
import { ControlRoomShell } from "@/components/control-room-shell";
import { listQualificationCategories } from "@/lib/control-room-categories-backend";
import {
  controlRoomSections,
  getControlRoomSection,
} from "@/lib/control-room-navigation";
import { getBackendReachability } from "@/lib/control-room-insights-backend";

export const dynamic = "force-dynamic";

export default async function CategoriesPage() {
  const [backendStatus, categoriesResult] = await Promise.allSettled([
    getBackendReachability(),
    listQualificationCategories(),
  ]);

  const categories = categoriesResult.status === "fulfilled" ? categoriesResult.value : [];
  const backendReachable =
    backendStatus.status === "fulfilled" &&
    backendStatus.value.reachable &&
    categoriesResult.status === "fulfilled";

  const activeCategories = categories.filter((category) => category.isActive).length;
  const serviceCategories = categories.filter((category) => category.kind === "service").length;
  const productCategories = categories.filter((category) => category.kind === "product").length;
  const inactiveCategories = categories.length - activeCategories;
  const relatedSections = controlRoomSections.filter((section) =>
    ["qualification", "routing", "management"].includes(section.key),
  );

  return (
    <ControlRoomShell
      active="categories"
      eyebrow="Каталог"
      title="Категории"
      description="Управляйте сервисными и товарными категориями для квалификации и маршрутизации."
      backendReachable={backendReachable}
      updatedAt={new Date().toISOString()}
      metrics={[
        {
          label: "Всего",
          value: String(categories.length),
          detail: "категорий",
        },
        {
          label: "Активные",
          value: String(activeCategories),
          detail: "используются в потоке",
        },
        {
          label: "Услуги",
          value: String(serviceCategories),
          detail: "сервисные категории",
        },
        {
          label: "Неактивные",
          value: String(inactiveCategories),
          detail: `товары: ${productCategories}`,
        },
      ]}
      actions={[
        { href: "/qualification", label: "Открыть квалификацию" },
        { href: "/routing", label: "Открыть маршрутизацию", primary: true },
      ]}
      badges={[
        { label: "Каталог API (онлайн)", tone: backendReachable ? "success" : "warning" },
        {
          label: backendReachable ? "Редактирование включено" : "Резервный режим",
          tone: backendReachable ? "success" : "warning",
        },
      ]}
    >
      <div className="grid gap-6">
        <CategoryManagementPanel
          categories={categories}
          backendReachable={backendReachable}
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
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  {getControlRoomSection(section.key).description}
                </p>
                <p className="mt-4 text-sm font-medium text-sky-700">Открыть</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </ControlRoomShell>
  );
}
