"use client";

import { useState } from "react";

import type { QualificationCategory } from "@/lib/control-room-categories-backend";

type Props = {
  categories: QualificationCategory[];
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

export function QualificationConfigPanel({ categories }: Props) {
  const [items, setItems] = useState(
    categories.map((category) => ({
      ...category,
      draft: JSON.stringify(category.qualifierConfig ?? {}, null, 2),
      saving: false,
      error: "",
      saved: false,
    })),
  );

  async function handleSave(categoryId: string) {
    setItems((current) =>
      current.map((item) =>
        item.id === categoryId
          ? { ...item, saving: true, error: "", saved: false }
          : item,
      ),
    );

    const currentItem = items.find((item) => item.id === categoryId);
    if (!currentItem) {
      return;
    }

    let qualifierConfig: Record<string, unknown>;
    try {
      qualifierConfig = JSON.parse(currentItem.draft) as Record<string, unknown>;
    } catch {
      setItems((current) =>
        current.map((item) =>
          item.id === categoryId
            ? {
                ...item,
                saving: false,
                error: "Некорректный JSON в qualifier_config",
                saved: false,
              }
            : item,
        ),
      );
      return;
    }

    try {
      const response = await fetch(`/api/categories/${categoryId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ qualifierConfig }),
      });

      if (!response.ok) {
        setItems((current) =>
          current.map((item) =>
            item.id === categoryId
              ? {
                  ...item,
                  saving: false,
                  error: "Не удалось сохранить qualifier_config",
                  saved: false,
                }
              : item,
          ),
        );
        return;
      }

      const updated = await parseJsonSafely<QualificationCategory>(response);
      if (!updated?.id) {
        setItems((current) =>
          current.map((item) =>
            item.id === categoryId
              ? {
                  ...item,
                  saving: false,
                  error: "Ответ сервера пустой. Конфиг не обновлён в интерфейсе.",
                  saved: false,
                }
              : item,
          ),
        );
        return;
      }
      setItems((current) =>
        current.map((item) =>
          item.id === categoryId
            ? {
                ...item,
                qualifierConfig: updated.qualifierConfig,
                draft: JSON.stringify(updated.qualifierConfig ?? {}, null, 2),
                saving: false,
                error: "",
                saved: true,
              }
            : item,
        ),
      );
    } catch {
      setItems((current) =>
        current.map((item) =>
          item.id === categoryId
            ? {
                ...item,
                saving: false,
                error: "Бэкенд недоступен. Конфиг не сохранён.",
                saved: false,
              }
            : item,
        ),
      );
    }
  }

  return (
    <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
      <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Конфиг квалификатора</p>
      <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
        Настройки по категориям
      </h2>
      <p className="mt-2 text-sm text-slate-600">
        Отредактируйте JSON-конфиг для каждой категории и сохраните изменения.
      </p>
      <div className="mt-5 grid gap-4">
        {items.map((item) => (
          <article
            key={item.id}
            className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-950">{item.name}</h3>
                <p className="text-sm text-slate-500">
                  {item.slug} · {item.kind}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSave(item.id)}
                disabled={item.saving}
                className="rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-medium text-sky-700 transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {item.saving ? "Сохранение..." : "Сохранить"}
              </button>
            </div>
            <textarea
              value={item.draft}
              onChange={(event) =>
                setItems((current) =>
                  current.map((entry) =>
                    entry.id === item.id
                      ? { ...entry, draft: event.target.value, saved: false, error: "" }
                      : entry,
                  ),
                )
              }
              className="mt-4 min-h-56 w-full rounded-[1.25rem] border border-slate-200 bg-white px-4 py-3 font-mono text-sm text-slate-800 outline-none transition focus:border-sky-300"
            />
            {item.error ? (
              <p className="mt-3 text-sm text-rose-600">{item.error}</p>
            ) : null}
            {item.saved ? (
              <p className="mt-3 text-sm text-emerald-600">Конфиг сохранён.</p>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
