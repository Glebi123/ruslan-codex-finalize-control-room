"use client";

import { useDeferredValue, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  budgetOptions,
  channelOptions,
  entryPointOptions,
  regionOptions,
  requiresPreferredVisitWindow,
  serviceOptions,
} from "@/lib/lead-routing-logic";
import {
  formatLeadPriority,
  formatLeadStatus,
  leadPriorityTone,
  leadStatusTone,
} from "@/lib/lead-routing-presentation";
import { validateLeadSimulationInput } from "@/lib/lead-routing-validation";
import type {
  ApiErrorBody,
  LeadSimulationInput,
  LeadSimulationResult,
} from "@/lib/lead-routing-types";

type LeadRoutingSimulatorProps = {
  initialForm: LeadSimulationInput;
  initialSimulation: LeadSimulationResult;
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

export function LeadRoutingSimulator({
  initialForm,
  initialSimulation,
}: LeadRoutingSimulatorProps) {
  const router = useRouter();
  const [form, setForm] = useState<LeadSimulationInput>(initialForm);
  const [simulation, setSimulation] = useState(initialSimulation);
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [mutationMessage, setMutationMessage] = useState<string | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isCreatingLead, setIsCreatingLead] = useState(false);
  const [isRefreshing, startRefreshTransition] = useTransition();
  const [serverFieldErrors, setServerFieldErrors] = useState<Record<string, string>>({});
  const deferredForm = useDeferredValue(form);
  const createValidation = validateLeadSimulationInput(form, { requireNarrative: true });
  const clientFieldErrors = createValidation.success ? {} : createValidation.fieldErrors ?? {};
  const effectiveFieldErrors = {
    ...clientFieldErrors,
    ...serverFieldErrors,
  };
  const requiresVisitWindow = requiresPreferredVisitWindow(form.service, form.hasMeasurements);

  useEffect(() => {
    const controller = new AbortController();
    let isCurrent = true;

    async function runSimulation() {
      setIsSimulating(true);
      setSimulationError(null);

      try {
        const response = await fetch("/api/simulations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(deferredForm),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error("simulation_failed");
        }

        const payload = await parseJsonSafely<LeadSimulationResult>(response);
        if (!payload) {
          throw new Error("simulation_empty_payload");
        }

        if (isCurrent) {
          setSimulation(payload);
        }
      } catch {
        if (!controller.signal.aborted && isCurrent) {
          setSimulationError("Не удалось обновить симуляцию маршрута.");
        }
      } finally {
        if (isCurrent) {
          setIsSimulating(false);
        }
      }
    }

    void runSimulation();

    return () => {
      isCurrent = false;
      controller.abort();
    };
  }, [deferredForm]);

  function updateField<K extends keyof LeadSimulationInput>(
    field: K,
    value: LeadSimulationInput[K],
  ) {
    setForm((current) => ({ ...current, [field]: value }));
    setServerFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setMutationMessage(null);
  }

  function resetForm() {
    setForm(initialForm);
    setSimulation(initialSimulation);
    setMutationMessage(null);
    setSimulationError(null);
    setServerFieldErrors({});
  }

  async function handleCreateLead() {
    setMutationMessage(null);

    if (!createValidation.success) {
      setMutationMessage(createValidation.message);
      return;
    }

    setIsCreatingLead(true);

    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(createValidation.data),
      });

      if (!response.ok) {
        const errorBody = await parseJsonSafely<ApiErrorBody>(response);
        setServerFieldErrors(errorBody?.error.fieldErrors ?? {});
        setMutationMessage(errorBody?.error.message ?? "Не удалось создать заявку.");
        return;
      }

      const payload = await parseJsonSafely<{
        lead: {
          id: string;
        };
      }>(response);
      if (!payload?.lead?.id) {
        setMutationMessage("Заявка создана, но ответ сервера пустой.");
        return;
      }

      setMutationMessage(`Заявка ${payload.lead.id} добавлена в очередь.`);
      startRefreshTransition(() => {
        router.refresh();
      });
    } catch {
      setMutationMessage("Бэкенд недоступен. Заявка не создана.");
    } finally {
      setIsCreatingLead(false);
    }
  }

  const createDisabled = !createValidation.success || isCreatingLead || isRefreshing;

  return (
    <section className="min-w-0 rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
      <div className="mb-5 flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Квалификация</p>
          <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
            Симуляция маршрута
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Меняйте параметры заявки и сразу смотрите решение маршрутизатора.
          </p>
        </div>
        <button
          type="button"
          onClick={resetForm}
          className="rounded-full border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-sky-300 hover:text-slate-950"
        >
          Сбросить форму
        </button>
      </div>

      <div className="grid gap-6 2xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.86fr)]">
        <div className="space-y-4 rounded-[1.75rem] border border-slate-200 bg-[#f9fbfc] p-4 md:p-5">
          <Field label="Имя клиента" error={effectiveFieldErrors.clientName}>
            <input
              value={form.clientName}
              onChange={(event) => updateField("clientName", event.target.value)}
              className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              placeholder="Елена Смирнова"
            />
          </Field>

          <Field label="Суть обращения" error={effectiveFieldErrors.request}>
            <textarea
              value={form.request}
              onChange={(event) => updateField("request", event.target.value)}
              rows={4}
              className="w-full rounded-[1.5rem] border border-slate-200 bg-white px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition focus:border-sky-400"
              placeholder="Опишите задачу, ограничения и желаемые сроки."
            />
          </Field>

          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Канал">
              <select
                value={form.channel}
                onChange={(event) =>
                  updateField("channel", event.target.value as LeadSimulationInput["channel"])
                }
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              >
                {channelOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Точка входа">
              <select
                value={form.entryPoint}
                onChange={(event) =>
                  updateField("entryPoint", event.target.value as LeadSimulationInput["entryPoint"])
                }
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              >
                {entryPointOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Услуга">
              <select
                value={form.service}
                onChange={(event) =>
                  updateField("service", event.target.value as LeadSimulationInput["service"])
                }
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              >
                {serviceOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Бюджет">
              <select
                value={form.budget}
                onChange={(event) =>
                  updateField("budget", event.target.value as LeadSimulationInput["budget"])
                }
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              >
                {budgetOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Регион">
              <select
                value={form.region}
                onChange={(event) =>
                  updateField("region", event.target.value as LeadSimulationInput["region"])
                }
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              >
                {regionOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label="Окно выезда"
              error={effectiveFieldErrors.preferredVisitWindow}
              hint={
                requiresVisitWindow
                  ? "Поле обязательно для выбранной услуги."
                  : "Поле необязательное."
              }
            >
              <input
                value={form.preferredVisitWindow}
                onChange={(event) => updateField("preferredVisitWindow", event.target.value)}
                className="h-12 w-full rounded-2xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                placeholder="Завтра 10:00-12:00"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <CheckCard
              label="Повторный клиент"
              checked={form.repeatClient}
              onToggle={() => updateField("repeatClient", !form.repeatClient)}
            />
            <CheckCard
              label="Структурированный ответ"
              checked={form.structuredReply}
              onToggle={() => updateField("structuredReply", !form.structuredReply)}
            />
            <CheckCard
              label="Есть замеры"
              checked={form.hasMeasurements}
              onToggle={() => updateField("hasMeasurements", !form.hasMeasurements)}
            />
            <CheckCard
              label="Срочно"
              checked={form.urgent}
              onToggle={() => updateField("urgent", !form.urgent)}
            />
          </div>
        </div>

        <div className="space-y-4 rounded-[1.75rem] border border-sky-200 bg-sky-50 p-4 shadow-lg shadow-slate-900/5 sm:p-5">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={`rounded-full border px-3 py-1 text-sm font-medium ${leadStatusTone(
                simulation.routeState,
              )}`}
            >
              {formatLeadStatus(simulation.routeState)}
            </span>
            <span
              className={`rounded-full border px-3 py-1 text-sm ${leadPriorityTone(
                simulation.priority,
              )}`}
            >
              {formatLeadPriority(simulation.priority)}
            </span>
            <span className="rounded-full border border-sky-200 bg-white px-3 py-1 text-sm text-sky-800">
              Оценка ИИ {simulation.aiScore}
            </span>
            {isSimulating ? (
              <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm text-slate-600">
                Пересчёт...
              </span>
            ) : null}
          </div>

          <ResultCard title="Решение маршрутизатора">
            <p className="text-2xl font-semibold text-slate-950">{simulation.route}</p>
            <p className="mt-2 text-sm leading-6 text-slate-600">{simulation.routeNote}</p>
            <p className="mt-3 text-sm text-slate-700">
              Следующий шаг: <span className="font-semibold">{simulation.nextStep}</span>
            </p>
          </ResultCard>

          <ResultCard title="Ключевые параметры">
            <div className="grid gap-2 text-sm text-slate-700">
              <p>Режим: {simulation.routingModeLabel}</p>
              <p>Получатель: {simulation.handoffOwner}</p>
              <p>SLA: {simulation.acceptanceTimeoutLabel}</p>
              <p>Эскалация: {simulation.escalationLabel}</p>
            </div>
          </ResultCard>

          <div className="rounded-[1.5rem] border border-sky-200 bg-white p-4">
            <p className="text-sm leading-6 text-slate-600">
              Создание заявки доступно после заполнения обязательных полей.
            </p>
            <button
              type="button"
              onClick={handleCreateLead}
              disabled={createDisabled}
              className="mt-4 w-full rounded-full bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] px-4 py-3 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCreatingLead || isRefreshing ? "Создаю заявку..." : "Добавить заявку в очередь"}
            </button>
          </div>

          <div role="status" aria-live="polite" className="min-h-6 text-sm">
            {simulationError ? <p className="text-rose-600">{simulationError}</p> : null}
            {mutationMessage ? <p className="text-sky-700">{mutationMessage}</p> : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function ResultCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-[1.5rem] border border-sky-200 bg-white p-4">
      <p className="text-xs uppercase tracking-[0.2em] text-slate-500">{title}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

function Field({
  label,
  children,
  error,
  hint,
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="mb-2 block text-sm font-medium text-slate-700">{label}</span>
      {children}
      {hint ? <span className="mt-2 block text-xs text-slate-500">{hint}</span> : null}
      {error ? <span className="mt-2 block text-sm text-rose-600">{error}</span> : null}
    </label>
  );
}

function CheckCard({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={onToggle}
      className={`rounded-[1.5rem] border px-4 py-4 text-left transition ${
        checked
          ? "border-sky-500 bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] text-white shadow-sm shadow-sky-900/15"
          : "border-slate-200 bg-white text-slate-700 hover:border-sky-300"
      }`}
    >
      <span className="block text-sm font-medium">{label}</span>
      <span className={`mt-2 block text-xs ${checked ? "text-white/80" : "text-slate-500"}`}>
        {checked ? "Активно" : "Не активно"}
      </span>
    </button>
  );
}
