"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";

import type {
  CreateTenantRequest,
  TenantSummary,
  UpdateTenantRequest,
} from "@/lib/control-room-tenants-backend";
import type { ManagementCitySummary } from "@/lib/control-room-specialist-whitelist-backend";

type Props = {
  tenants: TenantSummary[];
  backendReachable: boolean;
  cities: ManagementCitySummary[];
};

type EditableTenant = TenantSummary;

const defaultCityId = "11111111-1111-1111-1111-111111111111";

function resolveDefaultCityId(cities: ManagementCitySummary[]) {
  return cities.find((city) => city.isActive)?.id ?? cities[0]?.id ?? defaultCityId;
}

function createInitialTenantForm(cities: ManagementCitySummary[]): CreateTenantRequest {
  return {
    fullName: "",
    phone: "",
    cityId: resolveDefaultCityId(cities),
    description: "",
  };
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

async function readApiError(response: Response, fallbackMessage: string) {
  const payload = (await parseJsonSafely<{ message?: string; code?: string }>(
    response,
  )) as
    | { message?: string; code?: string }
    | null;
  return payload?.message ?? payload?.code ?? fallbackMessage;
}

export function TenantManagementPanel({ tenants, backendReachable, cities }: Props) {
  const [items, setItems] = useState<EditableTenant[]>(tenants);
  const [form, setForm] = useState<CreateTenantRequest>(() => createInitialTenantForm(cities));
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    setItems(tenants);
  }, [tenants]);

  const cityOptions = useMemo(
    () => [...cities].sort((left, right) => left.name.localeCompare(right.name, "ru")),
    [cities],
  );

  const sortedItems = useMemo(
    () =>
      [...items].sort((left, right) => {
        if (left.isActive !== right.isActive) {
          return left.isActive ? -1 : 1;
        }
        return left.fullName.localeCompare(right.fullName, "ru");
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
      const response = await fetch("/api/tenants", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(form),
      });

      if (!response.ok) {
        setError(await readApiError(response, "Не удалось создать профиль исполнителя."));
        return;
      }

      const created = await parseJsonSafely<TenantSummary>(response);
      if (!created?.id) {
        setError("Ответ сервера пустой. Профиль не отображён в интерфейсе.");
        return;
      }
      setItems((current) => [created, ...current]);
      setForm(createInitialTenantForm(cities));
      setMessage("Профиль исполнителя создан.");
    } catch {
      setError("Бэкенд недоступен. Профиль исполнителя не создан.");
    } finally {
      setSubmitting(false);
    }
  }

  async function saveTenant(tenant: EditableTenant) {
    if (!backendReachable) {
      setError("Бэкенд недоступен. Обновление отключено в резервном режиме.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setError("");

    const patch: UpdateTenantRequest = {
      fullName: tenant.fullName,
      phone: tenant.phone,
      email: tenant.email ?? undefined,
      cityId: tenant.cityId ?? undefined,
      description: tenant.description ?? undefined,
      isApproved: tenant.isApproved,
      isOnTestPeriod: tenant.isOnTestPeriod,
      testPeriodEndAt: tenant.testPeriodEndAt ?? undefined,
      isActive: tenant.isActive,
    };

    try {
      const response = await fetch(`/api/tenants/${tenant.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(patch),
      });

      if (!response.ok) {
        setError(await readApiError(response, "Не удалось обновить профиль исполнителя."));
        return;
      }

      const updated = await parseJsonSafely<TenantSummary>(response);
      if (!updated?.id) {
        setError("Ответ сервера пустой. Изменения не отображены в интерфейсе.");
        return;
      }
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setMessage("Профиль исполнителя обновлён.");
    } catch {
      setError("Бэкенд недоступен. Профиль исполнителя не обновлён.");
    } finally {
      setSubmitting(false);
    }
  }

  async function deactivateTenant(tenantId: string) {
    if (!backendReachable) {
      setError("Бэкенд недоступен. Деактивация отключена в резервном режиме.");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setError("");

    try {
      const response = await fetch(`/api/tenants/${tenantId}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        setError(await readApiError(response, "Не удалось деактивировать профиль исполнителя."));
        return;
      }

      const updated = await parseJsonSafely<TenantSummary>(response);
      if (!updated?.id) {
        setError("Ответ сервера пустой. Изменение не отображено в интерфейсе.");
        return;
      }
      setItems((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setMessage("Профиль исполнителя деактивирован.");
    } catch {
      setError("Бэкенд недоступен. Профиль исполнителя не деактивирован.");
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(tenant: EditableTenant) {
    await saveTenant({ ...tenant, isActive: !tenant.isActive });
  }

  return (
    <section className="grid gap-6 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
      <form
        onSubmit={handleCreate}
        className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6"
      >
        <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Создание</p>
        <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
          Новый профиль исполнителя
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Создайте профиль специалиста для онбординга и назначения заказов.
        </p>

        {!backendReachable ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Бэкенд недоступен. Живые данные не загружены. Показано безопасное резервное состояние.
          </div>
        ) : null}

        <div className="mt-6 grid gap-4">
          <label className="grid gap-2 text-sm text-slate-600">
            ФИО
            <input
              value={form.fullName}
              onChange={(event) =>
                setForm((current) => ({ ...current, fullName: event.target.value }))
              }
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
              placeholder="Алексей Иванов"
            />
          </label>
          <label className="grid gap-2 text-sm text-slate-600">
            Телефон
            <input
              value={form.phone}
              onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))}
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
              placeholder="+77070000000"
            />
          </label>
          <label className="grid gap-2 text-sm text-slate-600">
            Город
            <select
              value={form.cityId ?? ""}
              onChange={(event) =>
                setForm((current) => ({ ...current, cityId: event.target.value || undefined }))
              }
              className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
            >
              <option value="">Без привязки к городу</option>
              {cityOptions.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                  {city.isActive ? "" : " (неактивен)"}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm text-slate-600">
            Описание
            <textarea
              value={form.description ?? ""}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
              className="min-h-28 rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
              placeholder="Краткая информация о специалисте"
            />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting || !backendReachable || !form.fullName?.trim() || !form.phone?.trim()}
            className="rounded-full bg-sky-600 px-5 py-3 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Сохранение..." : "Создать профиль"}
          </button>
          {message ? <p className="text-sm text-emerald-600">{message}</p> : null}
          {error ? <p className="text-sm text-rose-600">{error}</p> : null}
        </div>
      </form>

      <section className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-lg shadow-slate-900/5 md:p-6">
        <p className="text-sm uppercase tracking-[0.22em] text-sky-700">Каталог</p>
        <h2 className="mt-2 font-heading text-3xl tracking-[-0.03em] text-slate-950">
          Профили исполнителей
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Обновляйте контакты, статусы согласования и активность.
        </p>

        {sortedItems.length === 0 ? (
          <div className="mt-6 rounded-[1.5rem] border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center text-sm text-slate-600">
            {backendReachable
              ? "Профилей исполнителей пока нет."
              : "Живые данные не загружены. Показано безопасное пустое состояние."}
          </div>
        ) : (
          <div className="mt-6 grid gap-4">
            {sortedItems.map((tenant) => (
              <article
                key={tenant.id}
                className="rounded-[1.5rem] border border-slate-200 bg-slate-50 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{tenant.fullName}</p>
                    <p className="text-sm text-slate-600">{tenant.phone}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        tenant.isActive
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {tenant.isActive ? "Активен" : "Неактивен"}
                    </span>
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        tenant.isApproved
                          ? "bg-sky-100 text-sky-700"
                          : "bg-amber-100 text-amber-700"
                      }`}
                    >
                      {tenant.isApproved ? "Согласован" : "На проверке"}
                    </span>
                  </div>
                </div>

                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  <input
                    value={tenant.fullName}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === tenant.id ? { ...item, fullName: event.target.value } : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    disabled={!backendReachable || submitting}
                  />
                  <input
                    value={tenant.phone}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === tenant.id ? { ...item, phone: event.target.value } : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    disabled={!backendReachable || submitting}
                  />
                  <input
                    value={tenant.email ?? ""}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === tenant.id
                            ? { ...item, email: event.target.value || null }
                            : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    placeholder="email@company.ru"
                    disabled={!backendReachable || submitting}
                  />
                  <select
                    value={tenant.cityId ?? ""}
                    onChange={(event) =>
                      setItems((current) =>
                        current.map((item) =>
                          item.id === tenant.id
                            ? { ...item, cityId: event.target.value || null }
                            : item,
                        ),
                      )
                    }
                    className="rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                    disabled={!backendReachable || submitting}
                  >
                    <option value="">Без привязки к городу</option>
                    {tenant.cityId &&
                    !cityOptions.some((city) => city.id === tenant.cityId) ? (
                      <option value={tenant.cityId}>{`Текущий ID (${tenant.cityId.slice(0, 8)}...)`}</option>
                    ) : null}
                    {cityOptions.map((city) => (
                      <option key={city.id} value={city.id}>
                        {city.name}
                        {city.isActive ? "" : " (неактивен)"}
                      </option>
                    ))}
                  </select>
                </div>

                <textarea
                  value={tenant.description ?? ""}
                  onChange={(event) =>
                    setItems((current) =>
                      current.map((item) =>
                        item.id === tenant.id
                          ? { ...item, description: event.target.value || null }
                          : item,
                      ),
                    )
                  }
                  className="mt-3 min-h-24 w-full rounded-[1rem] border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-300"
                  placeholder="Описание профиля"
                  disabled={!backendReachable || submitting}
                />

                <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-600">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={tenant.isApproved}
                      onChange={(event) =>
                        setItems((current) =>
                          current.map((item) =>
                            item.id === tenant.id
                              ? { ...item, isApproved: event.target.checked }
                              : item,
                          ),
                        )
                      }
                      disabled={!backendReachable || submitting}
                    />
                    Согласован
                  </label>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={tenant.isOnTestPeriod}
                      onChange={(event) =>
                        setItems((current) =>
                          current.map((item) =>
                            item.id === tenant.id
                              ? { ...item, isOnTestPeriod: event.target.checked }
                              : item,
                          ),
                        )
                      }
                      disabled={!backendReachable || submitting}
                    />
                    Тестовый период
                  </label>
                </div>

                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void saveTenant(tenant)}
                    disabled={submitting || !backendReachable}
                    className="rounded-full bg-sky-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Сохранить
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleActive(tenant)}
                    disabled={submitting || !backendReachable}
                    className="rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:border-sky-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {tenant.isActive ? "Пауза" : "Активировать"}
                  </button>
                  {tenant.isActive ? (
                    <button
                      type="button"
                      onClick={() => void deactivateTenant(tenant.id)}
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

