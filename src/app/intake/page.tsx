import { ControlRoomShell } from "@/components/control-room-shell";
import { LeadIntakeBoard } from "@/components/lead-intake-board";
import { listAdminFranchisees, listAdminRoutingRules } from "@/lib/control-room-admin-backend";
import { listBackendLeads } from "@/lib/control-room-backend";
import { getBackendReachability } from "@/lib/control-room-insights-backend";

export const dynamic = "force-dynamic";

export default async function IntakePage() {
  const [backendStatus, franchiseesResult, rulesResult] = await Promise.allSettled([
    getBackendReachability(),
    listAdminFranchisees(),
    listAdminRoutingRules(),
  ]);

  const franchisees = franchiseesResult.status === "fulfilled" ? franchiseesResult.value : [];
  const routingRules = rulesResult.status === "fulfilled" ? rulesResult.value : [];

  let leads = [] as Awaited<ReturnType<typeof listBackendLeads>>;
  let leadsLoaded = false;
  if (franchiseesResult.status === "fulfilled" && rulesResult.status === "fulfilled") {
    try {
      leads = await listBackendLeads(franchisees, routingRules);
      leadsLoaded = true;
    } catch {
      leads = [];
    }
  }

  const backendReachable =
    backendStatus.status === "fulfilled" &&
    backendStatus.value.reachable &&
    leadsLoaded;

  const needsReview = leads.filter((lead) => lead.status === "Need review").length;
  const handedOff = leads.filter((lead) => lead.status === "AI completed").length;
  const blocked = leads.filter((lead) => lead.status === "Capacity blocked").length;
  const activeFranchisees = franchisees.filter((item) => item.active).length;

  return (
    <ControlRoomShell
      active="intake"
      eyebrow="Интейк"
      title="Очередь интейка"
      description="Входящие лиды, статус QA и передача на исполнение."
      backendReachable={backendReachable}
      updatedAt={new Date().toISOString()}
      metrics={[
        {
          label: "Всего лидов",
          value: String(leads.length),
          detail: "текущая очередь",
        },
        {
          label: "Нужна проверка",
          value: String(needsReview),
          detail: "очередь QA",
        },
        {
          label: "Передано",
          value: String(handedOff),
          detail: "готово к исполнению",
        },
        {
          label: "Заблокировано",
          value: String(blocked),
          detail: "требуется ручное решение",
        },
      ]}
      actions={[
        { href: "/qualification", label: "Открыть квалификацию" },
        { href: "/routing", label: "Открыть маршрутизацию", primary: true },
      ]}
      badges={[
        {
          label: backendReachable ? "Очередь подключена к живым данным" : "Резервный режим",
          tone: backendReachable ? "success" : "warning",
        },
        { label: `Активных специалистов: ${activeFranchisees}` },
      ]}
    >
      <section className="grid gap-6 lg:grid-cols-[1.35fr_0.9fr]">
        <LeadIntakeBoard
          leads={leads}
          franchisees={franchisees}
          backendReachable={backendReachable}
        />
        <div className="grid gap-6">
          <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
            <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Специалисты</p>
            <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
              Контекст назначения
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Активные специалисты, доступные для передачи лида.
            </p>
            {franchisees.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm text-slate-600">
                {backendReachable
                  ? "Специалисты пока отсутствуют."
                  : "Живые данные по специалистам недоступны. Показано безопасное пустое состояние."}
              </div>
            ) : (
              <div className="mt-4 grid gap-3">
                {franchisees.slice(0, 6).map((item) => (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3"
                  >
                    <p className="text-sm font-semibold text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-600">
                      Загрузка {item.loadPercent}% | SLA {item.slaMinutes}м |{" "}
                      {item.active ? "Активен" : "Пауза"}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
            <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Сводка QA</p>
            <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
              Состояние очереди
            </h2>
            <div className="mt-4 grid gap-3 text-sm text-slate-700">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                Нужна проверка: <span className="font-semibold text-slate-950">{needsReview}</span>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                Блок по загрузке: <span className="font-semibold text-slate-950">{blocked}</span>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                Передано: <span className="font-semibold text-slate-950">{handedOff}</span>
              </div>
            </div>
          </section>
        </div>
      </section>
    </ControlRoomShell>
  );
}
