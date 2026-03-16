"use client";

import { useState } from "react";

import type { QualificationCategory } from "@/lib/control-room-categories-backend";

type Props = {
  categories: QualificationCategory[];
};

const roleOptions = [
  { value: "", label: "Все роли" },
  { value: "client", label: "Клиенты" },
  { value: "specialist", label: "Специалисты" },
  { value: "sales_manager", label: "Менеджеры продаж" },
  { value: "admin", label: "Администраторы" },
  { value: "quality_control", label: "QC" },
] as const;

const channelOptions = [
  { value: "in_app", label: "В приложении (In-app)" },
  { value: "push", label: "Push-уведомление" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "sms", label: "SMS-сообщение" },
] as const;

const notificationTypeOptions = [
  { value: "manual_broadcast", label: "Массовая рассылка" },
] as const;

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

export function NotificationBroadcastPanel({ categories }: Props) {
  const [notificationType, setNotificationType] =
    useState<(typeof notificationTypeOptions)[number]["value"]>("manual_broadcast");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [deliveryChannel, setDeliveryChannel] = useState<
    (typeof channelOptions)[number]["value"]
  >("in_app");
  const [role, setRole] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [isActiveOnly, setIsActiveOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    setError("");

    const response = await fetch("/api/notifications/broadcast", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        notificationType,
        title,
        body,
        deliveryChannel,
        role: role || undefined,
        categoryId: categoryId || undefined,
        isActive: isActiveOnly ? true : undefined,
      }),
    });

    if (!response.ok) {
      const payload = (await parseJsonSafely<{ message?: string; code?: string }>(
        response,
      )) as
        | { message?: string; code?: string }
        | null;
      setError(payload?.message ?? payload?.code ?? "Не удалось отправить рассылку.");
      setSubmitting(false);
      return;
    }

    const payload = await parseJsonSafely<{ delivered: number; created: number }>(response);
    if (!payload) {
      setMessage("Рассылка отправлена, но сервер вернул пустой ответ.");
      setSubmitting(false);
      return;
    }
    setMessage(
      `Рассылка отправлена. Создано уведомлений: ${payload.created}, доставлено: ${payload.delivered}.`,
    );
    setSubmitting(false);
  }

  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
      <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Рассылка</p>
      <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
        Массовые уведомления
      </h2>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
        Отправка сервисных и маркетинговых сообщений по фильтрам: роль, категория и
        активность пользователя.
      </p>

      <form className="mt-6 grid gap-4" onSubmit={handleSubmit}>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm text-slate-600">
            Тип уведомления
            <select
              value={notificationType}
              onChange={(event) =>
                setNotificationType(
                  event.target.value as (typeof notificationTypeOptions)[number]["value"],
                )
              }
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            >
              {notificationTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm text-slate-600">
            Канал доставки
            <select
              value={deliveryChannel}
              onChange={(event) =>
                setDeliveryChannel(
                  event.target.value as (typeof channelOptions)[number]["value"],
                )
              }
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            >
              {channelOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="grid gap-2 text-sm text-slate-600">
          Заголовок
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            placeholder="Например: Напоминание об оплате"
          />
        </label>

        <label className="grid gap-2 text-sm text-slate-600">
          Текст
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className="min-h-36 rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            placeholder="Текст уведомления"
          />
        </label>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="grid gap-2 text-sm text-slate-600">
            Роль
            <select
              value={role}
              onChange={(event) => setRole(event.target.value)}
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            >
              {roleOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm text-slate-600">
            Категория
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            >
              <option value="">Все категории</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex items-center gap-3 text-sm text-slate-600">
          <input
            type="checkbox"
            checked={isActiveOnly}
            onChange={(event) => setIsActiveOnly(event.target.checked)}
            className="size-4 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
          />
          Только активные пользователи
        </label>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting || !title.trim() || !body.trim()}
            className="rounded-full bg-sky-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Отправка..." : "Отправить рассылку"}
          </button>
          {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
          {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        </div>
      </form>
    </section>
  );
}
