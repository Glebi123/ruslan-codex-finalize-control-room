"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatRuleAppliesTo } from "@/lib/lead-routing-presentation";
import type { Franchisee, RoutingRule } from "@/lib/lead-routing-types";

type RoutingAdminPanelProps = {
  routingRules: RoutingRule[];
  franchisees: Franchisee[];
};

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

export function RoutingAdminPanel({
  routingRules,
  franchisees,
}: RoutingAdminPanelProps) {
  const router = useRouter();
  const [localRules, setLocalRules] = useState(routingRules);
  const [localFranchisees, setLocalFranchisees] = useState(franchisees);
  const [message, setMessage] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isRefreshing, startRefreshTransition] = useTransition();

  useEffect(() => {
    setLocalRules(routingRules);
  }, [routingRules]);

  useEffect(() => {
    setLocalFranchisees(franchisees);
  }, [franchisees]);

  const orderedRules = [...localRules].sort(
    (left, right) => left.priorityOrder - right.priorityOrder,
  );

  async function patchRule(
    ruleId: string,
    patch: Partial<RoutingRule>,
    successMessage: string,
  ) {
    setPendingId(ruleId);
    setMessage(null);

    let response: Response;
    try {
      response = await fetch(`/api/routing-rules/${ruleId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      });
    } catch {
      setMessage("API маршрутизации недоступен.");
      setPendingId(null);
      return;
    }

    if (!response.ok) {
      const error = await parseJsonSafely<{
        error?: {
          message?: string;
        };
      }>(response);
      setMessage(error?.error?.message ?? "Не удалось обновить правило.");
      setPendingId(null);
      return;
    }

    const updatedRule = await parseJsonSafely<RoutingRule>(response);
    if (!updatedRule?.id) {
      setMessage("Правило обновлено, но ответ сервера пустой.");
      setPendingId(null);
      return;
    }
    setLocalRules((current) =>
      current.map((rule) => (rule.id === updatedRule.id ? updatedRule : rule)),
    );
    setMessage(successMessage);
    setPendingId(null);
    startRefreshTransition(() => {
      router.refresh();
    });
  }

  async function patchFranchisee(
    franchiseeId: string,
    patch: Partial<Franchisee>,
    successMessage: string,
  ) {
    setPendingId(franchiseeId);
    setMessage(null);

    let response: Response;
    try {
      response = await fetch(`/api/franchisees/${franchiseeId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      });
    } catch {
      setMessage("API исполнителей недоступен.");
      setPendingId(null);
      return;
    }

    if (!response.ok) {
      const error = await parseJsonSafely<{
        error?: {
          message?: string;
        };
      }>(response);
      setMessage(error?.error?.message ?? "Не удалось обновить исполнителя.");
      setPendingId(null);
      return;
    }

    const updatedFranchisee = await parseJsonSafely<Franchisee>(response);
    if (!updatedFranchisee?.id) {
      setMessage("Исполнитель обновлён, но ответ сервера пустой.");
      setPendingId(null);
      return;
    }
    setLocalFranchisees((current) =>
      current.map((item) => (item.id === updatedFranchisee.id ? updatedFranchisee : item)),
    );
    setMessage(successMessage);
    setPendingId(null);
  }

  return (
    <>
      <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
        <div className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.22em] text-sky-800">
          Правила
        </div>
        <p className="mt-3 text-sm uppercase tracking-[0.22em] text-sky-700">Маршрутизация</p>
        <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
          Каскад правил
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Настройте порядок, веса, пороги и состояние правил.
        </p>

        <div role="status" aria-live="polite" className="mt-4 min-h-6 text-sm text-slate-600">
          {message}
        </div>

        <div className="mt-5 space-y-3">
          {localRules.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-slate-300 bg-[#f9fbfc] px-4 py-8 text-center text-sm text-slate-600">
              Правила пока не настроены.
            </div>
          ) : null}

          {orderedRules.length === 1 ? (
            <div className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] px-4 py-3 text-sm text-slate-600">
              В каскаде сейчас только одно правило, поэтому кнопки "Вверх" и "Вниз" недоступны.
            </div>
          ) : null}

          {orderedRules.map((rule, index) => {
            const pending = pendingId === rule.id || isRefreshing;
            const threshold = rule.threshold;
            const isFirstRule = index === 0;
            const isLastRule = index === orderedRules.length - 1;
            const isSingleRule = orderedRules.length <= 1;
            const moveUpDisabled = pending || isFirstRule;
            const moveDownDisabled = pending || isLastRule;
            const moveUpTitle = isSingleRule
              ? "Недоступно: в каскаде только одно правило."
              : isFirstRule
                ? "Это уже верхнее правило."
                : undefined;
            const moveDownTitle = isSingleRule
              ? "Недоступно: в каскаде только одно правило."
              : isLastRule
                ? "Это уже нижнее правило."
                : undefined;

            return (
              <div
                key={rule.id}
                data-testid={`rule-card-${rule.id}`}
                className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] px-4 py-4"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex gap-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] text-sm font-semibold text-white">
                      {String(index + 1).padStart(2, "0")}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-950">{rule.name}</h3>
                        <span
                          className={`rounded-full border px-3 py-1 text-xs ${
                            rule.active
                              ? "border-sky-200 bg-sky-50 text-sky-700"
                              : "border-slate-300 bg-white text-slate-700"
                          }`}
                        >
                          {rule.active ? "Активно" : "Неактивно"}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-slate-700">{rule.description}</p>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
                        <span className="rounded-full border border-slate-200 bg-white px-3 py-1">
                          Приоритет {String(rule.priorityOrder).padStart(2, "0")}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-3 py-1">
                          {formatRuleAppliesTo(rule.appliesTo)}
                        </span>
                        <span className="rounded-full border border-slate-200 bg-white px-3 py-1">
                          Вес {rule.weight}
                        </span>
                        {typeof threshold === "number" ? (
                          <span className="rounded-full border border-slate-200 bg-white px-3 py-1">
                            Порог {threshold}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="grid w-full gap-2 sm:grid-cols-2 lg:w-[26rem]">
                    <button
                      type="button"
                      aria-label={`${rule.active ? "Пауза" : "Включить"}: ${rule.name}`}
                      disabled={pending}
                      onClick={() =>
                        patchRule(
                          rule.id,
                          { active: !rule.active },
                          `Правило "${rule.name}" обновлено.`,
                        )
                      }
                      className={`w-full rounded-full px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2 ${
                        rule.active
                          ? "bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] text-white hover:brightness-105"
                          : "border border-slate-300 bg-white text-slate-700 hover:border-sky-300 hover:text-slate-950"
                      }`}
                    >
                      {rule.active ? "Перевести в паузу" : "Включить правило"}
                    </button>

                    <button
                      type="button"
                      aria-label={`Поднять правило: ${rule.name}`}
                      title={moveUpTitle}
                      disabled={moveUpDisabled}
                      onClick={() =>
                        patchRule(
                          rule.id,
                          { priorityOrder: Math.max(rule.priorityOrder - 1, 1) },
                          `Приоритет "${rule.name}" повышен.`,
                        )
                      }
                      className="w-full rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-sky-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Вверх
                    </button>

                    <button
                      type="button"
                      aria-label={`Опустить правило: ${rule.name}`}
                      title={moveDownTitle}
                      disabled={moveDownDisabled}
                      onClick={() =>
                        patchRule(
                          rule.id,
                          { priorityOrder: rule.priorityOrder + 1 },
                          `Приоритет "${rule.name}" понижен.`,
                        )
                      }
                      className="w-full rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-sky-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Вниз
                    </button>

                    {typeof threshold === "number" ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Уменьшить порог: ${rule.name}`}
                          disabled={pending}
                          onClick={() =>
                            patchRule(
                              rule.id,
                              { threshold: Math.max(threshold - 5, 40) },
                              `Порог "${rule.name}" уменьшен.`,
                            )
                          }
                          className="w-full rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-sky-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Порог -
                        </button>
                        <button
                          type="button"
                          aria-label={`Увеличить порог: ${rule.name}`}
                          disabled={pending}
                          onClick={() =>
                            patchRule(
                              rule.id,
                              { threshold: Math.min(threshold + 5, 95) },
                              `Порог "${rule.name}" увеличен.`,
                            )
                          }
                          className="w-full rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-sky-300 hover:text-slate-950 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          Порог +
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-[2rem] border border-sky-200 bg-sky-50 p-5 text-slate-900 shadow-lg shadow-slate-900/5 md:p-6">
        <div className="grid gap-3 border-b border-sky-200 pb-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Исполнители</p>
            <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em]">
              Нагрузка специалистов
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Контроль нагрузки и SLA по каждому исполнителю.
            </p>
          </div>
        </div>

        <div className="mt-5 grid gap-4">
          {localFranchisees.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-sky-200 bg-white px-4 py-8 text-center text-sm text-slate-600">
              Исполнителей пока нет.
            </div>
          ) : null}

          {localFranchisees.map((item) => {
            const pending = pendingId === item.id || isRefreshing;

            return (
              <article
                key={item.id}
                data-testid={`franchisee-card-${item.id}`}
                className="rounded-[1.5rem] border border-sky-200 bg-white p-4"
              >
                <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold">{item.name}</h3>
                      <span
                        className={`rounded-full border px-3 py-1 text-xs ${
                          item.active
                            ? "border-sky-200 bg-sky-50 text-sky-700"
                            : "border-slate-200 bg-white text-slate-500"
                        }`}
                      >
                        {item.active ? "Активен" : "Пауза"}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{item.expertise}</p>
                    <div className="mt-3 h-2 w-full max-w-md overflow-hidden rounded-full bg-sky-100">
                      <div
                        className={`h-full rounded-full ${
                          item.loadPercent >= 85
                            ? "bg-amber-400"
                            : item.loadPercent >= 70
                              ? "bg-sky-400"
                              : "bg-sky-500"
                        }`}
                        style={{ width: `${item.loadPercent}%` }}
                      />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-xs uppercase tracking-[0.18em] text-slate-500">
                      <span className="rounded-full border border-slate-200 bg-[#f9fbfc] px-3 py-1">
                        Нагрузка {item.loadPercent}%
                      </span>
                      <span className="rounded-full border border-slate-200 bg-[#f9fbfc] px-3 py-1">
                        Принято {item.acceptedLeads}/{item.weeklyQuota}
                      </span>
                      <span className="rounded-full border border-slate-200 bg-[#f9fbfc] px-3 py-1">
                        SLA {item.slaMinutes} мин
                      </span>
                      <span className="rounded-full border border-slate-200 bg-[#f9fbfc] px-3 py-1">
                        Рейтинг {item.rating.toFixed(1)}
                      </span>
                    </div>
                  </div>

                  <div className="grid w-full gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      aria-label={`Снизить нагрузку: ${item.name}`}
                      disabled={pending}
                      onClick={() =>
                        patchFranchisee(
                          item.id,
                          { loadPercent: item.loadPercent - 5 },
                          `Нагрузка ${item.name} снижена.`,
                        )
                      }
                      className="w-full rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Нагрузка -
                    </button>
                    <button
                      type="button"
                      aria-label={`Повысить нагрузку: ${item.name}`}
                      disabled={pending}
                      onClick={() =>
                        patchFranchisee(
                          item.id,
                          { loadPercent: item.loadPercent + 5 },
                          `Нагрузка ${item.name} увеличена.`,
                        )
                      }
                      className="w-full rounded-full border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Нагрузка +
                    </button>
                    <button
                      type="button"
                      aria-label={`${item.active ? "Пауза" : "Активировать"}: ${item.name}`}
                      disabled={pending}
                      onClick={() =>
                        patchFranchisee(
                          item.id,
                          { active: !item.active },
                          `Статус ${item.name} обновлён.`,
                        )
                      }
                      className={`w-full rounded-full px-3 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 sm:col-span-2 ${
                        item.active
                          ? "bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] text-white hover:brightness-105"
                          : "border border-slate-300 bg-white text-slate-700 hover:border-sky-300"
                      }`}
                    >
                      {item.active ? "Перевести в паузу" : "Активировать"}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </>
  );
}
