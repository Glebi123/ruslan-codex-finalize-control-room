"use client";

import { useDeferredValue, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  describeRegion,
  describeService,
  requiresPreferredVisitWindow,
} from "@/lib/lead-routing-logic";
import {
  formatChannel,
  formatContactMode,
  formatEntryPoint,
  formatLeadPriority,
  formatLeadStatus,
  formatLeadTimeout,
  leadPriorityTone,
  leadStatusTone,
} from "@/lib/lead-routing-presentation";
import type { Franchisee, Lead, LeadStatus } from "@/lib/lead-routing-types";

type LeadIntakeBoardProps = {
  leads: Lead[];
  franchisees: Franchisee[];
  backendReachable: boolean;
};

type FilterValue = LeadStatus | "all";

async function parseJsonSafely<T>(response: Response): Promise<T | null> {
  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  if (!text.trim()) {
    return null;
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

function formatTime(timestamp: string) {
  return new Date(timestamp).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function createStatusMap(leads: Lead[]) {
  return {
    all: leads.length,
    "AI completed": leads.filter((lead) => lead.status === "AI completed").length,
    "Need review": leads.filter((lead) => lead.status === "Need review").length,
    Queued: leads.filter((lead) => lead.status === "Queued").length,
    "Capacity blocked": leads.filter((lead) => lead.status === "Capacity blocked").length,
  };
}

function filterLabel(status: FilterValue, count: number) {
  if (status === "all") return `Все (${count})`;
  return `${formatLeadStatus(status)} (${count})`;
}

function leadCardTone(status: LeadStatus) {
  switch (status) {
    case "AI completed":
      return "border-sky-200 border-l-4 border-l-sky-500";
    case "Need review":
    case "Capacity blocked":
      return "border-amber-200 border-l-4 border-l-amber-500";
    case "Queued":
    default:
      return "border-slate-200 border-l-4 border-l-sky-300";
  }
}

export function LeadIntakeBoard({ leads, franchisees, backendReachable }: LeadIntakeBoardProps) {
  const router = useRouter();
  const [localLeads, setLocalLeads] = useState(leads);
  const [pendingLeadId, setPendingLeadId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<FilterValue>("all");
  const [isRefreshing, startRefreshTransition] = useTransition();
  const deferredQuery = useDeferredValue(query.trim().toLowerCase());
  const franchiseeMap = useMemo(
    () => new Map(franchisees.map((item) => [item.id, item.name])),
    [franchisees],
  );

  useEffect(() => {
    setLocalLeads(leads);
  }, [leads]);

  const statusMap = createStatusMap(localLeads);

  const filteredLeads = localLeads.filter((lead) => {
    const matchesStatus = statusFilter === "all" || lead.status === statusFilter;
    const haystack =
      `${lead.clientName} ${lead.brief} ${lead.channel} ${lead.entryPoint} ${lead.preferredVisitWindow} ${lead.nextStep} ${lead.extractedAddress} ${lead.extractedTask} ${lead.extractedNotes}`.toLowerCase();
    const matchesQuery = deferredQuery.length === 0 || haystack.includes(deferredQuery);
    return matchesStatus && matchesQuery;
  });

  async function patchLeadToCompleted(lead: Lead, successMessage: string) {
    setPendingLeadId(lead.id);
    setMessage(null);

    try {
      const response = await fetch(`/api/leads/${lead.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: "AI completed",
          nextStep: successMessage,
        }),
      });

      if (!response.ok) {
        const error = (await parseJsonSafely<{ error?: { message?: string } }>(
          response,
        )) as
          | { error?: { message?: string } }
          | null;
        setMessage(error?.error?.message ?? "Не удалось обновить статус заявки.");
        return;
      }

      const updatedLead = await parseJsonSafely<Lead>(response);
      if (!updatedLead?.id) {
        setMessage("Передача подтверждена, но ответ сервера пустой.");
        return;
      }
      setLocalLeads((current) =>
        current.map((item) => (item.id === updatedLead.id ? updatedLead : item)),
      );
      setMessage("Передача заявки подтверждена.");
      startRefreshTransition(() => {
        router.refresh();
      });
    } catch {
      setMessage("Бэкенд недоступен. Действие не выполнено.");
    } finally {
      setPendingLeadId(null);
    }
  }

  return (
    <div className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
      <div className="mb-5 border-b border-slate-200 pb-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Очередь</p>
            <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
              Входящие заявки
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Поиск, фильтры и подтверждение передачи в работу.
            </p>
          </div>
          <div className="rounded-full bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] px-4 py-2 text-sm font-medium text-white">
            Всего: {localLeads.length}
          </div>
        </div>

        {!backendReachable ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Бэкенд недоступен. Живую очередь загрузить не удалось. Показано безопасное состояние.
          </div>
        ) : null}

        <div className="mt-4 space-y-3">
          <label className="block rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] px-4 py-3">
            <span className="mb-2 block text-sm font-medium text-slate-700">Поиск</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              placeholder="Имя клиента или детали заявки"
            />
          </label>

          <div className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] px-4 py-3">
            <p className="mb-3 text-xs uppercase tracking-[0.18em] text-slate-500">Статус</p>
            <div className="flex flex-wrap gap-2">
              {(
                ["all", "Queued", "Need review", "Capacity blocked", "AI completed"] as FilterValue[]
              ).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setStatusFilter(filter)}
                  className={`rounded-full border px-3 py-2 text-sm transition ${
                    statusFilter === filter
                      ? "border-sky-500 bg-sky-500 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
                  }`}
                >
                  {filterLabel(filter, statusMap[filter])}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div role="status" aria-live="polite" className="mb-4 min-h-6 text-sm text-slate-600">
        {message}
      </div>

      <div className="space-y-4">
        {filteredLeads.length === 0 ? (
          <div className="rounded-[1.5rem] border border-dashed border-slate-300 bg-[#f9fbfc] px-4 py-8 text-center text-sm text-slate-600">
            {backendReachable
              ? "По выбранным фильтрам заявок нет."
              : "Живые данные недоступны. Показано безопасное пустое состояние."}
          </div>
        ) : null}

        {filteredLeads.map((lead) => {
          const assignedName = lead.assignedFranchiseeId
            ? franchiseeMap.get(lead.assignedFranchiseeId) ?? null
            : null;
          const needsVisitWindow = requiresPreferredVisitWindow(lead.service, lead.hasMeasurements);
          const pending = pendingLeadId === lead.id || isRefreshing;
          const canConfirmHandoff =
            backendReachable && !!lead.assignedFranchiseeId && lead.status !== "AI completed";

          return (
            <article
              key={lead.id}
              data-testid={`lead-card-${lead.id}`}
              className={`rounded-[1.5rem] border bg-[#f9fbfc] p-4 shadow-sm shadow-slate-900/3 transition hover:-translate-y-0.5 hover:shadow-md ${leadCardTone(
                lead.status,
              )}`}
            >
              <div className="grid gap-4 2xl:grid-cols-[180px_minmax(0,1fr)_240px]">
                <div className="min-w-0">
                  <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                    {formatEntryPoint(lead.entryPoint)} | {formatChannel(lead.channel)} | {formatTime(lead.createdAt)}
                  </p>
                  <h3 className="mt-2 text-lg font-semibold text-slate-950">{lead.clientName}</h3>
                  <span
                    className={`mt-3 inline-flex rounded-full border px-3 py-1 text-sm font-medium ${leadStatusTone(
                      lead.status,
                    )}`}
                  >
                    {formatLeadStatus(lead.status)}
                  </span>
                  <span
                    className={`mt-2 inline-flex rounded-full border px-3 py-1 text-sm ${leadPriorityTone(
                      lead.priority,
                    )}`}
                  >
                    {formatLeadPriority(lead.priority)}
                  </span>
                </div>

                <div className="min-w-0">
                  <p className="text-sm leading-6 text-slate-700">{lead.brief}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
                    <span className="rounded-full bg-white px-3 py-1">{describeService(lead.service)}</span>
                    <span className="rounded-full bg-white px-3 py-1">{describeRegion(lead.region)}</span>
                  </div>
                  <p className="mt-3 text-sm text-slate-600">
                    Окно выезда:{" "}
                    <span className="font-semibold text-slate-950">
                      {lead.preferredVisitWindow || (needsVisitWindow ? "нужно уточнение" : "не требуется")}
                    </span>
                  </p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    <p className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
                      SLA:{" "}
                      <span className="font-semibold text-slate-950">
                        {formatLeadTimeout(lead.acceptanceTimeoutSeconds)}
                      </span>
                    </p>
                    <p className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600">
                      Контакт:{" "}
                      <span className="font-semibold text-slate-950">
                        {formatContactMode(lead.contactMode)}
                      </span>
                    </p>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    Мост: <span className="font-semibold text-slate-950">{lead.bridgeModeLabel}</span>
                  </p>
                  <div className="mt-3 rounded-2xl bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] px-4 py-3 text-sm text-white">
                    <span className="text-white/75">Следующий шаг:</span> {lead.nextStep}
                  </div>
                  {assignedName ? (
                    <p className="mt-3 text-sm text-slate-600">
                      Назначен специалист: <span className="font-semibold text-slate-950">{assignedName}</span>
                    </p>
                  ) : null}
                  {lead.reviewReason ? (
                    <p className="mt-2 text-sm text-slate-500">Причина проверки: {lead.reviewReason}</p>
                  ) : null}
                </div>

                <div className="flex flex-col gap-3 2xl:items-end">
                  <span className="inline-flex self-start rounded-full border border-sky-200 bg-white px-3 py-1 text-sm font-medium text-sky-800 2xl:self-auto">
                    Оценка ИИ {lead.aiScore}
                  </span>

                  {canConfirmHandoff ? (
                    <button
                      type="button"
                      aria-label={`Подтвердить передачу: ${lead.clientName}`}
                      disabled={pending}
                      onClick={() =>
                        void patchLeadToCompleted(
                          lead,
                          assignedName ? `Передано специалисту ${assignedName}` : "Передано специалисту",
                        )
                      }
                      className="w-full rounded-full bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] px-4 py-3 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60 2xl:w-auto"
                    >
                      Подтвердить передачу
                    </button>
                  ) : (
                    <div className="w-full rounded-[1.25rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-500 2xl:w-auto 2xl:rounded-full">
                      {!backendReachable
                        ? "Действия отключены в резервном режиме"
                        : lead.status === "AI completed"
                          ? "Уже передано"
                          : "Действие недоступно"}
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
