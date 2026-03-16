"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { SpecialistManagementSummary } from "@/lib/control-room-management-backend";

type SpecialistManagementPanelProps = {
  specialists: SpecialistManagementSummary[];
};

type PaymentDraft = {
  categoryId: string;
  amount: string;
  paidAt: string;
  periodEndAt: string;
  siteLabel: string;
  cashboxLabel: string;
};

function createPaymentDraft(specialist: SpecialistManagementSummary): PaymentDraft {
  return {
    categoryId: specialist.categories[0]?.categoryId ?? "",
    amount: specialist.categories[0]?.monthlyFeeAmount
      ? String(specialist.categories[0].monthlyFeeAmount)
      : "0",
    paidAt: new Date().toISOString().slice(0, 16),
    periodEndAt: "",
    siteLabel: "",
    cashboxLabel: "",
  };
}

export function SpecialistManagementPanel({
  specialists,
}: SpecialistManagementPanelProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [approvalDrafts, setApprovalDrafts] = useState(() =>
    specialists.reduce<
      Record<
        string,
        { isApproved: boolean; isOnTestPeriod: boolean; testPeriodEndAt: string }
      >
    >((acc, specialist) => {
      acc[specialist.specialistId] = {
        isApproved: specialist.isApproved,
        isOnTestPeriod: specialist.isOnTestPeriod,
        testPeriodEndAt: specialist.testPeriodEndAt
          ? specialist.testPeriodEndAt.slice(0, 16)
          : "",
      };
      return acc;
    }, {}),
  );
  const [paymentDrafts, setPaymentDrafts] = useState(() =>
    specialists.reduce<Record<string, PaymentDraft>>((acc, specialist) => {
      acc[specialist.specialistId] = createPaymentDraft(specialist);
      return acc;
    }, {}),
  );

  const specialistCards = useMemo(
    () =>
      [...specialists].sort((left, right) => {
        if (left.isApproved !== right.isApproved) {
          return left.isApproved ? -1 : 1;
        }
        return left.fullName.localeCompare(right.fullName);
      }),
    [specialists],
  );

  async function handleSaveApproval(specialistId: string) {
    const draft = approvalDrafts[specialistId];
    if (!draft) {
      return;
    }

    startTransition(async () => {
      setMessage(null);

      const response = await fetch(
        `/api/management/specialists/${encodeURIComponent(specialistId)}/approval`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            isApproved: draft.isApproved,
            isOnTestPeriod: draft.isOnTestPeriod,
            testPeriodEndAt:
              draft.isOnTestPeriod && draft.testPeriodEndAt
                ? new Date(draft.testPeriodEndAt).toISOString()
                : null,
          }),
        },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setMessage(
          body?.error?.message ?? "Не удалось обновить статус специалиста.",
        );
        return;
      }

      setMessage("Статус специалиста обновлён.");
      router.refresh();
    });
  }

  async function handleCreatePayment(specialistId: string) {
    const draft = paymentDrafts[specialistId];
    if (!draft?.categoryId) {
      setMessage("Выберите категорию для оплаты.");
      return;
    }

    startTransition(async () => {
      setMessage(null);

      const response = await fetch(
        `/api/management/specialists/${encodeURIComponent(specialistId)}/payments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            categoryId: draft.categoryId,
            amount: Number(draft.amount || "0"),
            paidAt: new Date(draft.paidAt).toISOString(),
            periodEndAt: draft.periodEndAt
              ? new Date(draft.periodEndAt).toISOString()
              : null,
            siteLabel: draft.siteLabel || null,
            cashboxLabel: draft.cashboxLabel || null,
          }),
        },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        setMessage(body?.error?.message ?? "Не удалось зафиксировать оплату.");
        return;
      }

      setMessage("Оплата специалиста зафиксирована.");
      router.refresh();
    });
  }

  return (
    <section className="rounded-[28px] border border-slate-200 bg-white/90 p-6 shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.35em] text-sky-600">
            специалисты
          </p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
            Менеджер продаж
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            Утверждение специалистов, тестовый период и фиксация оплаты по категориям.
          </p>
        </div>
        <div className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-600">
          {specialists.filter((specialist) => specialist.isApproved).length} согласованы
        </div>
      </div>

      {message ? (
        <div className="mt-5 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-slate-700">
          {message}
        </div>
      ) : null}

      <div className="mt-6 grid gap-4">
        {specialistCards.map((specialist) => {
          const approvalDraft = approvalDrafts[specialist.specialistId];
          const paymentDraft = paymentDrafts[specialist.specialistId];

          return (
            <article
              key={specialist.specialistId}
              className="rounded-3xl border border-slate-200 bg-slate-50/80 p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-slate-950">
                      {specialist.fullName}
                    </h3>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] ${
                        specialist.isApproved
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {specialist.isApproved ? "Согласован" : "Ожидает"}
                    </span>
                    {specialist.isOnTestPeriod ? (
                      <span className="rounded-full bg-sky-100 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-sky-700">
                        Тест
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    {specialist.phone}
                    {specialist.cityName ? ` · ${specialist.cityName}` : ""}
                    {specialist.rating
                      ? ` · рейтинг ${specialist.rating.toFixed(2)}`
                      : ""}
                  </p>
                  {specialist.description ? (
                    <p className="mt-2 text-sm text-slate-500">
                      {specialist.description}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {specialist.categories.map((category) => (
                  <div
                    key={`${specialist.specialistId}-${category.categoryId}`}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
                  >
                    <div className="font-semibold text-slate-900">
                      {category.categoryName}
                    </div>
                    <div className="mt-1">
                      Абонплата {category.monthlyFeeAmount} · лид {category.leadSharePercent}% ·
                      звонок {category.callSharePercent}%
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 grid gap-5 xl:grid-cols-2">
                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Согласование и тестовый период
                  </p>
                  <div className="mt-4 grid gap-3">
                    <label className="flex items-center gap-3 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={approvalDraft?.isApproved ?? false}
                        onChange={(event) =>
                          setApprovalDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              isApproved: event.target.checked,
                            },
                          }))
                        }
                      />
                      Согласован для входящих лидов
                    </label>

                    <label className="flex items-center gap-3 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={approvalDraft?.isOnTestPeriod ?? false}
                        onChange={(event) =>
                          setApprovalDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              isOnTestPeriod: event.target.checked,
                              testPeriodEndAt: event.target.checked
                                ? current[specialist.specialistId].testPeriodEndAt
                                : "",
                            },
                          }))
                        }
                      />
                      Тестовый период включён
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                        Дата окончания теста
                      </span>
                      <input
                        type="datetime-local"
                        value={approvalDraft?.testPeriodEndAt ?? ""}
                        disabled={!approvalDraft?.isOnTestPeriod}
                        onChange={(event) =>
                          setApprovalDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              testPeriodEndAt: event.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => void handleSaveApproval(specialist.specialistId)}
                      disabled={isPending}
                      className="rounded-full bg-sky-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Сохранить статус
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-semibold text-slate-900">
                    Зафиксировать оплату
                  </p>
                  <div className="mt-4 grid gap-3">
                    <label className="block">
                      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                        Категория
                      </span>
                      <select
                        value={paymentDraft?.categoryId ?? ""}
                        onChange={(event) =>
                          setPaymentDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              categoryId: event.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                      >
                        {specialist.categories.map((category) => (
                          <option key={category.categoryId} value={category.categoryId}>
                            {category.categoryName}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                        Сумма
                      </span>
                      <input
                        value={paymentDraft?.amount ?? ""}
                        onChange={(event) =>
                          setPaymentDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              amount: event.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                        Оплачено в
                      </span>
                      <input
                        type="datetime-local"
                        value={paymentDraft?.paidAt ?? ""}
                        onChange={(event) =>
                          setPaymentDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              paidAt: event.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                      />
                    </label>

                    <label className="block">
                      <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                        Конец периода
                      </span>
                      <input
                        type="datetime-local"
                        value={paymentDraft?.periodEndAt ?? ""}
                        onChange={(event) =>
                          setPaymentDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              periodEndAt: event.target.value,
                            },
                          }))
                        }
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                      />
                    </label>

                    <div className="grid gap-3 md:grid-cols-2">
                      <input
                        value={paymentDraft?.siteLabel ?? ""}
                        onChange={(event) =>
                          setPaymentDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              siteLabel: event.target.value,
                            },
                          }))
                        }
                        placeholder="Метка сайта"
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                      />
                      <input
                        value={paymentDraft?.cashboxLabel ?? ""}
                        onChange={(event) =>
                          setPaymentDrafts((current) => ({
                            ...current,
                            [specialist.specialistId]: {
                              ...current[specialist.specialistId],
                              cashboxLabel: event.target.value,
                            },
                          }))
                        }
                        placeholder="Касса"
                        className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleCreatePayment(specialist.specialistId)}
                      disabled={isPending}
                      className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-sky-300 hover:text-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Сохранить оплату
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
