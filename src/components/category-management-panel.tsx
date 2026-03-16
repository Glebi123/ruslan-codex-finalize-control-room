"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import type {
  CategoryKind,
  QualificationCategory,
} from "@/lib/control-room-categories-backend";

type Props = {
  categories: QualificationCategory[];
  backendReachable: boolean;
};

type EditableCategory = {
  id: string;
  name: string;
  slug: string;
  kind: CategoryKind;
  isActive: boolean;
};

const kindOptions: { value: CategoryKind; label: string }[] = [
  { value: "service", label: "Услуга" },
  { value: "product", label: "Товар" },
];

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

async function readApiError(response: Response, fallbackMessage: string) {
  const payload = (await parseJsonSafely<{ message?: string }>(response)) as
    | { message?: string }
    | null;
  return payload?.message ?? fallbackMessage;
}

export function CategoryManagementPanel({ categories, backendReachable }: Props) {
  const [items, setItems] = useState<EditableCategory[]>(
    categories.map((category) => ({
      id: category.id,
      name: category.name,
      slug: category.slug,
      kind: category.kind,
      isActive: category.isActive,
    })),
  );
  const [form, setForm] = useState({
    name: "",
    slug: "",
    kind: "service" as CategoryKind,
  });
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setItems(
      categories.map((category) => ({
        id: category.id,
        name: category.name,
        slug: category.slug,
        kind: category.kind,
        isActive: category.isActive,
      })),
    );
  }, [categories]);

  const sortedItems = useMemo(
    () =>
      [...items].sort((left, right) => {
        if (left.isActive !== right.isActive) {
          return left.isActive ? -1 : 1;
        }
        return left.name.localeCompare(right.name, "ru");
      }),
    [items],
  );

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!backendReachable) {
      setError("Бэкенд недоступен. Создание отключено в резервном режиме.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch("/api/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      if (!response.ok) {
        setError(await readApiError(response, "Не удалось создать категорию."));
        return;
      }

      const created = await parseJsonSafely<QualificationCategory>(response);
      if (!created?.id) {
        setError("Ответ сервера пустой. Категория не добавлена в интерфейсе.");
        return;
      }
      setItems((current) => [
        {
          id: created.id,
          name: created.name,
          slug: created.slug,
          kind: created.kind,
          isActive: created.isActive,
        },
        ...current,
      ]);
      setForm({ name: "", slug: "", kind: "service" });
      setMessage("Категория создана.");
    } catch {
      setError("Бэкенд недоступен. Категория не создана.");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveCategory(category: EditableCategory) {
    if (!backendReachable) {
      setError("Бэкенд недоступен. Обновление отключено в резервном режиме.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`/api/categories/${category.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: category.name,
          slug: category.slug,
          kind: category.kind,
        }),
      });

      if (!response.ok) {
        setError(await readApiError(response, "Не удалось обновить категорию."));
        return;
      }

      const updated = await parseJsonSafely<QualificationCategory>(response);
      if (!updated?.id) {
        setError("Ответ сервера пустой. Изменения не сохранены в интерфейсе.");
        return;
      }
      setItems((current) =>
        current.map((item) =>
          item.id === updated.id
            ? {
                id: updated.id,
                name: updated.name,
                slug: updated.slug,
                kind: updated.kind,
                isActive: updated.isActive,
              }
            : item,
        ),
      );
      setMessage("Категория обновлена.");
    } catch {
      setError("Бэкенд недоступен. Категория не обновлена.");
    } finally {
      setSubmitting(false);
    }
  }

  async function deactivateCategory(categoryId: string) {
    if (!backendReachable) {
      setError("Бэкенд недоступен. Деактивация отключена в резервном режиме.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`/api/categories/${categoryId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        setError(await readApiError(response, "Не удалось деактивировать категорию."));
        return;
      }

      const updated = await parseJsonSafely<QualificationCategory>(response);
      if (!updated?.id) {
        setError("Ответ сервера пустой. Изменение не сохранено в интерфейсе.");
        return;
      }
      setItems((current) =>
        current.map((item) =>
          item.id === updated.id ? { ...item, isActive: updated.isActive } : item,
        ),
      );
      setMessage("Категория деактивирована.");
    } catch {
      setError("Бэкенд недоступен. Категория не деактивирована.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="grid gap-6 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
      <form
        onSubmit={handleCreate}
        className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6"
      >
        <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Создание</p>
        <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
          Новая категория
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Добавьте категорию для квалификации и маршрутизации.
        </p>

        {!backendReachable ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Бэкенд недоступен. Живые данные не загружены. Показано безопасное резервное состояние.
          </div>
        ) : null}

        <div className="mt-6 grid gap-4">
          <label className="grid gap-2 text-sm text-slate-600">
            Название
            <input
              value={form.name}
              onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
              placeholder="Монтаж кухни"
            />
          </label>

          <label className="grid gap-2 text-sm text-slate-600">
            Код категории (slug)
            <input
              value={form.slug}
              onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))}
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
              placeholder="kitchen-installation"
            />
          </label>

          <label className="grid gap-2 text-sm text-slate-600">
            Тип
            <select
              value={form.kind}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  kind: event.target.value as CategoryKind,
                }))
              }
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            >
              {kindOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting || !backendReachable || !form.name.trim() || !form.slug.trim()}
            className="rounded-full bg-sky-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Сохранение..." : "Создать категорию"}
          </button>
          {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
          {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        </div>
      </form>

      <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
        <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Каталог</p>
        <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
          Категории
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Редактируйте ключевые свойства и статус активности.
        </p>

        {sortedItems.length === 0 ? (
          <div className="mt-6 rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
            {backendReachable
              ? "Категорий пока нет."
              : "Живые данные не загружены. Показано безопасное пустое состояние."}
          </div>
        ) : (
          <div className="mt-6 grid gap-4">
            {sortedItems.map((category) => (
              <article
                key={category.id}
                className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{category.name}</p>
                    <p className="text-xs uppercase tracking-[0.18em] text-slate-500">
                      {category.slug}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      category.isActive
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {category.isActive ? "Активна" : "Неактивна"}
                  </span>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-3">
                  <input
                    value={category.name}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === category.id ? { ...item, name: event.target.value } : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    disabled={!backendReachable || submitting}
                  />
                  <input
                    value={category.slug}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === category.id ? { ...item, slug: event.target.value } : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    disabled={!backendReachable || submitting}
                  />
                  <select
                    value={category.kind}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === category.id
                            ? { ...item, kind: event.target.value as CategoryKind }
                            : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    disabled={!backendReachable || submitting}
                  >
                    {kindOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void saveCategory(category)}
                    disabled={submitting || !backendReachable}
                    className="rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Сохранить
                  </button>
                  {category.isActive ? (
                    <button
                      type="button"
                      onClick={() => void deactivateCategory(category.id)}
                      disabled={submitting || !backendReachable}
                      className="rounded-full border border-rose-200 bg-white px-4 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      Деактивировать
                    </button>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
