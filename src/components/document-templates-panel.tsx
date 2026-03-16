"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { DocumentTemplateSummary } from "@/lib/control-room-document-templates-backend";

type Props = {
  templates: DocumentTemplateSummary[];
};

type TemplateDraft = DocumentTemplateSummary & {
  variablesDraft: string;
  saving: boolean;
  error: string;
};

const documentTypeOptions = [
  { value: "completion_act", label: "Акт" },
  { value: "warranty_card", label: "Гарантия" },
  { value: "contract", label: "Договор" },
  { value: "addendum", label: "Допсоглашение" },
];

function toDraft(template: DocumentTemplateSummary): TemplateDraft {
  return {
    ...template,
    variablesDraft: template.variables.join(", "),
    saving: false,
    error: "",
  };
}

function parseVariables(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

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

export function DocumentTemplatesPanel({ templates }: Props) {
  const router = useRouter();
  const [items, setItems] = useState(() => templates.map(toDraft));
  const [creating, setCreating] = useState(false);
  const [isRefreshing, startRefreshTransition] = useTransition();
  const [createForm, setCreateForm] = useState({
    templateName: "",
    documentType: "completion_act",
    bodyHtml: "",
    variablesDraft: "",
    error: "",
  });

  useEffect(() => {
    setItems(templates.map(toDraft));
  }, [templates]);

  const activeCount = useMemo(
    () => items.filter((item) => item.isActive).length,
    [items],
  );

  async function handleCreate() {
    // ТЗ раздел 5.1 пункт 4
    setCreating(true);
    setCreateForm((current) => ({ ...current, error: "" }));

    const response = await fetch("/api/document-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateName: createForm.templateName,
        documentType: createForm.documentType,
        bodyHtml: createForm.bodyHtml,
        variables: parseVariables(createForm.variablesDraft),
        isActive: true,
      }),
    });

    if (!response.ok) {
      setCreating(false);
      setCreateForm((current) => ({
        ...current,
        error: "Не удалось создать шаблон.",
      }));
      return;
    }

    const created = await parseJsonSafely<DocumentTemplateSummary>(response);
    if (!created?.id) {
      setCreating(false);
      setCreateForm((current) => ({
        ...current,
        error: "Ответ сервера пустой. Шаблон не отображен в интерфейсе.",
      }));
      return;
    }
    setItems((current) => [toDraft(created), ...current]);
    setCreateForm({
      templateName: "",
      documentType: "completion_act",
      bodyHtml: "",
      variablesDraft: "",
      error: "",
    });
    setCreating(false);
    startRefreshTransition(() => {
      router.refresh();
    });
  }

  async function handleSave(templateId: string) {
    // ТЗ раздел 5.1 пункт 4
    const currentItem = items.find((item) => item.id === templateId);
    if (!currentItem) {
      return;
    }

    setItems((current) =>
      current.map((item) =>
        item.id === templateId ? { ...item, saving: true, error: "" } : item,
      ),
    );

    const response = await fetch(`/api/document-templates/${templateId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateName: currentItem.templateName,
        documentType: currentItem.documentType,
        bodyHtml: currentItem.bodyHtml,
        variables: parseVariables(currentItem.variablesDraft),
        isActive: currentItem.isActive,
      }),
    });

    if (!response.ok) {
      setItems((current) =>
        current.map((item) =>
          item.id === templateId
            ? { ...item, saving: false, error: "Не удалось сохранить шаблон." }
            : item,
        ),
      );
      return;
    }

    const updated = await parseJsonSafely<DocumentTemplateSummary>(response);
    if (!updated?.id) {
      setItems((current) =>
        current.map((item) =>
          item.id === templateId
            ? { ...item, saving: false, error: "Ответ сервера пустой." }
            : item,
        ),
      );
      return;
    }
    setItems((current) =>
      current.map((item) => (item.id === templateId ? toDraft(updated) : item)),
    );
    startRefreshTransition(() => {
      router.refresh();
    });
  }

  async function handleDeactivate(templateId: string) {
    // ТЗ раздел 5.1 пункт 4
    setItems((current) =>
      current.map((item) =>
        item.id === templateId ? { ...item, saving: true, error: "" } : item,
      ),
    );

    const response = await fetch(`/api/document-templates/${templateId}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      setItems((current) =>
        current.map((item) =>
          item.id === templateId
            ? { ...item, saving: false, error: "Не удалось отключить шаблон." }
            : item,
        ),
      );
      return;
    }

    const updated = await parseJsonSafely<DocumentTemplateSummary>(response);
    if (!updated?.id) {
      setItems((current) =>
        current.map((item) =>
          item.id === templateId
            ? { ...item, saving: false, error: "Ответ сервера пустой." }
            : item,
        ),
      );
      return;
    }
    setItems((current) =>
      current.map((item) => (item.id === templateId ? toDraft(updated) : item)),
    );
    startRefreshTransition(() => {
      router.refresh();
    });
  }

  return (
    <section className="grid gap-6 xl:grid-cols-[minmax(0,1.08fr)_360px]">
      <div className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
        <div className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.22em] text-sky-800">
          Шаблоны
        </div>
        <p className="mt-3 text-sm uppercase tracking-[0.22em] text-sky-700">
          Документы
        </p>
        <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
          Шаблоны документов
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Акты, гарантии и договоры, которые используются при генерации
          документов.
        </p>

        <div className="mt-5 space-y-4">
          {items.length === 0 ? (
            <div className="rounded-[1.5rem] border border-dashed border-slate-300 bg-[#f9fbfc] px-4 py-8 text-center text-sm text-slate-600">
              Шаблонов пока нет.
            </div>
          ) : null}

          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-semibold text-slate-950">
                      {item.templateName}
                    </h3>
                    <span
                      className={`rounded-full border px-3 py-1 text-xs ${
                        item.isActive
                          ? "border-sky-200 bg-sky-50 text-sky-700"
                          : "border-slate-300 bg-white text-slate-700"
                      }`}
                    >
                      {item.isActive ? "Активен" : "Отключен"}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate-500">
                    {item.documentType} • {item.updatedAt}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={item.saving || isRefreshing}
                    onClick={() => void handleSave(item.id)}
                    className="rounded-full border border-sky-200 bg-white px-4 py-2 text-sm font-medium text-sky-700 transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {item.saving ? "Сохранение..." : "Сохранить"}
                  </button>
                  <button
                    type="button"
                    disabled={item.saving || isRefreshing || !item.isActive}
                    onClick={() => void handleDeactivate(item.id)}
                    className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-rose-300 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Отключить
                  </button>
                </div>
              </div>

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="grid gap-2 text-sm text-slate-700">
                  <span>Название</span>
                  <input
                    value={item.templateName}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((entry) =>
                          entry.id === item.id
                            ? {
                                ...entry,
                                templateName: event.target.value,
                                error: "",
                              }
                            : entry,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-sky-300"
                  />
                </label>
                <label className="grid gap-2 text-sm text-slate-700">
                  <span>Тип документа</span>
                  <select
                    value={item.documentType}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((entry) =>
                          entry.id === item.id
                            ? {
                                ...entry,
                                documentType: event.target.value,
                                error: "",
                              }
                            : entry,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-sky-300"
                  >
                    {documentTypeOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="mt-4 grid gap-2 text-sm text-slate-700">
                <span>Переменные (через запятую)</span>
                <input
                  value={item.variablesDraft}
                  onChange={(event) =>
                    setItems((current) =>
                      current.map((entry) =>
                        entry.id === item.id
                          ? {
                              ...entry,
                              variablesDraft: event.target.value,
                              error: "",
                            }
                          : entry,
                      ),
                    )
                  }
                  className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 outline-none transition focus:border-sky-300"
                />
              </label>

              <label className="mt-4 grid gap-2 text-sm text-slate-700">
                <span>HTML шаблона</span>
                <textarea
                  value={item.bodyHtml}
                  onChange={(event) =>
                    setItems((current) =>
                      current.map((entry) =>
                        entry.id === item.id
                          ? {
                              ...entry,
                              bodyHtml: event.target.value,
                              error: "",
                            }
                          : entry,
                      ),
                    )
                  }
                  className="min-h-56 rounded-[1rem] border border-slate-200 bg-white px-4 py-3 font-mono text-sm outline-none transition focus:border-sky-300"
                />
              </label>

              {item.error ? (
                <p className="mt-3 text-sm text-rose-600">{item.error}</p>
              ) : null}
            </article>
          ))}
        </div>
      </div>

      <aside className="grid gap-6">
        <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
          <p className="text-sm uppercase tracking-[0.22em] text-sky-700">
            Текущий статус
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <div className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] px-4 py-4">
              <p className="text-sm text-slate-500">Всего шаблонов</p>
              <p className="mt-2 text-[2rem] font-semibold tracking-[-0.04em] text-slate-950">
                {items.length}
              </p>
            </div>
            <div className="rounded-[1.5rem] border border-slate-200 bg-[#f9fbfc] px-4 py-4">
              <p className="text-sm text-slate-500">Активные</p>
              <p className="mt-2 text-[2rem] font-semibold tracking-[-0.04em] text-slate-950">
                {activeCount}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-[2rem] border border-sky-200 bg-sky-50 p-5 shadow-lg shadow-slate-900/5 md:p-6">
          <p className="text-sm uppercase tracking-[0.22em] text-sky-700">
            Новый шаблон
          </p>
          <div className="mt-4 grid gap-3">
            <input
              value={createForm.templateName}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  templateName: event.target.value,
                }))
              }
              placeholder="Название шаблона"
              className="rounded-[1rem] border border-sky-200 bg-white px-4 py-3 outline-none transition focus:border-sky-300"
            />
            <select
              value={createForm.documentType}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  documentType: event.target.value,
                }))
              }
              className="rounded-[1rem] border border-sky-200 bg-white px-4 py-3 outline-none transition focus:border-sky-300"
            >
              {documentTypeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <input
              value={createForm.variablesDraft}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  variablesDraft: event.target.value,
                }))
              }
              placeholder="Переменные: orderNumber, clientName"
              className="rounded-[1rem] border border-sky-200 bg-white px-4 py-3 outline-none transition focus:border-sky-300"
            />
            <textarea
              value={createForm.bodyHtml}
              onChange={(event) =>
                setCreateForm((current) => ({
                  ...current,
                  bodyHtml: event.target.value,
                }))
              }
              placeholder="<section>...</section>"
              className="min-h-56 rounded-[1rem] border border-sky-200 bg-white px-4 py-3 font-mono text-sm outline-none transition focus:border-sky-300"
            />
            {createForm.error ? (
              <p className="text-sm text-rose-600">{createForm.error}</p>
            ) : null}
            <button
              type="button"
              disabled={creating || isRefreshing}
              onClick={() => void handleCreate()}
              className="rounded-full bg-sky-500 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {creating ? "Создание..." : "Создать шаблон"}
            </button>
          </div>
        </section>
      </aside>
    </section>
  );
}
