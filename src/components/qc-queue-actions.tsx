"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { Franchisee } from "@/lib/lead-routing-types";
import type { QualityControlOrderSummary } from "@/lib/control-room-insights-backend";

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

type ActionPayload = {
  message?: string;
  error?: { message?: string };
};

export function QcQueueActions({
  qcOrders,
  franchisees,
}: {
  qcOrders: QualityControlOrderSummary[];
  franchisees: Franchisee[];
}) {
  const router = useRouter();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedByOrder, setSelectedByOrder] = useState<Record<string, string>>({});
  const [isRefreshing, startTransition] = useTransition();

  async function returnToQueue(orderId: string) {
    setPendingId(orderId);
    setMessage(null);

    const response = await fetch(`/api/quality-control/orders/${orderId}/return-to-queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const payload = await parseJsonSafely<ActionPayload>(response);

    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Не удалось вернуть заказ в очередь.");
      setPendingId(null);
      return;
    }

    setMessage(payload?.message ?? "Заказ возвращен в очередь.");
    setPendingId(null);
    startTransition(() => {
      router.refresh();
    });
  }

  async function cancelOrder(orderId: string) {
    const reason = window.prompt("Укажите причину отмены");
    if (!reason) {
      return;
    }

    setPendingId(orderId);
    setMessage(null);

    const response = await fetch(`/api/quality-control/orders/${orderId}/cancel`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });

    const payload = await parseJsonSafely<ActionPayload>(response);

    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Не удалось отменить заказ.");
      setPendingId(null);
      return;
    }

    setMessage(payload?.message ?? "Заказ отменен.");
    setPendingId(null);
    startTransition(() => {
      router.refresh();
    });
  }

  async function reassignOrder(orderId: string) {
    const specialistId = selectedByOrder[orderId] ?? franchisees[0]?.id ?? "";
    if (!specialistId) {
      setMessage("Выберите специалиста.");
      return;
    }

    setPendingId(orderId);
    setMessage(null);

    const response = await fetch(`/api/quality-control/orders/${orderId}/reassign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ specialistId }),
    });

    const payload = await parseJsonSafely<ActionPayload>(response);

    if (!response.ok) {
      setMessage(payload?.error?.message ?? "Не удалось переназначить заказ.");
      setPendingId(null);
      return;
    }

    setMessage(payload?.message ?? "Заказ переназначен.");
    setPendingId(null);
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <section className="rounded-[2rem] border border-amber-200 bg-amber-50 p-5 shadow-lg shadow-slate-900/5 md:p-6">
      <p className="text-sm uppercase tracking-[0.22em] text-amber-700">QC</p>
      <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
        Действия по QC
      </h2>
      <div role="status" aria-live="polite" className="mt-4 min-h-6 text-sm text-slate-600">
        {message}
      </div>
      <div className="mt-5 grid gap-3">
        {qcOrders.length > 0 ? (
          qcOrders.map((order) => {
            const pending = pendingId === order.orderId || isRefreshing;
            const currentSelection = selectedByOrder[order.orderId] ?? franchisees[0]?.id ?? "";
            return (
              <article
                key={order.orderId}
                className="rounded-[1.5rem] border border-amber-200 bg-white px-4 py-4"
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-950">{order.orderNumber}</p>
                    <p className="mt-1 text-sm text-slate-600">{order.title}</p>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <select
                      value={currentSelection}
                      onChange={(event) =>
                        setSelectedByOrder((current) => ({
                          ...current,
                          [order.orderId]: event.target.value,
                        }))
                      }
                      disabled={pending}
                      className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {franchisees.map((franchisee) => (
                        <option key={franchisee.id} value={franchisee.id}>
                          {franchisee.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={pending || franchisees.length === 0}
                      onClick={() => reassignOrder(order.orderId)}
                      className="rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-semibold text-sky-700 transition hover:border-sky-300 hover:text-sky-800 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Переназначить
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => returnToQueue(order.orderId)}
                      className="rounded-full bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] px-4 py-2 text-sm font-semibold text-white transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Вернуть
                    </button>
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => cancelOrder(order.orderId)}
                      className="rounded-full border border-amber-200 bg-white px-4 py-2 text-sm font-semibold text-amber-800 transition hover:border-amber-300 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Отменить
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        ) : (
          <div className="rounded-[1.5rem] border border-dashed border-amber-200 bg-white px-4 py-8 text-sm text-slate-600">
            Заказов для QC сейчас нет.
          </div>
        )}
      </div>
    </section>
  );
}
