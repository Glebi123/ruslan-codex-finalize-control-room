"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { QualificationCategory } from "@/lib/control-room-categories-backend";
import type {
  ManagementCitySummary,
  SpecialistWhitelistCreatePayload,
  SpecialistWhitelistSummary,
} from "@/lib/control-room-specialist-whitelist-backend";

type SpecialistWhitelistPanelProps = {
  entries: SpecialistWhitelistSummary[];
  categories: QualificationCategory[];
  cities: ManagementCitySummary[];
};

type CategoryDraft = {
  selected: boolean;
  monthlyFeeAmount: string;
  leadSharePercent: string;
  callSharePercent: string;
  isTestPeriod: boolean;
  testPeriodEndAt: string;
};

function createInitialDraft(categories: QualificationCategory[]) {
  return categories.reduce<Record<string, CategoryDraft>>((draft, category) => {
    draft[category.id] = {
      selected: false,
      monthlyFeeAmount: "0",
      leadSharePercent: "100",
      callSharePercent: "100",
      isTestPeriod: false,
      testPeriodEndAt: "",
    };
    return draft;
  }, {});
}

export function SpecialistWhitelistPanel({
  entries,
  categories,
  cities,
}: SpecialistWhitelistPanelProps) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [cityId, setCityId] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [categoryDrafts, setCategoryDrafts] = useState(() =>
    createInitialDraft(categories),
  );

  useEffect(() => {
    setCategoryDrafts(createInitialDraft(categories));
  }, [categories]);

  const sortedEntries = useMemo(
    () =>
      [...entries].sort((left, right) => {
        if (left.isActive !== right.isActive) {
          return left.isActive ? -1 : 1;
        }

        return right.createdAt.localeCompare(left.createdAt);
      }),
    [entries],
  );

  const cityOptions = useMemo(
    () =>
      [...cities]
        .sort((left, right) => left.name.localeCompare(right.name, "ru"))
        .map((city) => ({
          id: city.id,
          name: city.name,
          isActive: city.isActive,
        })),
    [cities],
  );

  function resetForm() {
    setPhone("");
    setCityId("");
    setNote("");
    setCategoryDrafts(createInitialDraft(categories));
  }

  async function handleCreate() {
    const selectedCategories = Object.entries(categoryDrafts)
      .filter(([, value]) => value.selected)
      .map(([categoryId, value]) => ({
        categoryId,
        monthlyFeeAmount: Number(value.monthlyFeeAmount || "0"),
        leadSharePercent: Number(value.leadSharePercent || "0"),
        callSharePercent: Number(value.callSharePercent || "0"),
        isTestPeriod: value.isTestPeriod,
        testPeriodEndAt:
          value.isTestPeriod && value.testPeriodEndAt ? value.testPeriodEndAt : null,
      }));

    if (!phone.trim()) {
      setMessage("Р’РІРµРґРёС‚Рµ РЅРѕРјРµСЂ С‚РµР»РµС„РѕРЅР° СЃРїРµС†РёР°Р»РёСЃС‚Р°.");
      return;
    }

    if (selectedCategories.length === 0) {
      setMessage("Р’С‹Р±РµСЂРёС‚Рµ С…РѕС‚СЏ Р±С‹ РѕРґРЅСѓ РєР°С‚РµРіРѕСЂРёСЋ.");
      return;
    }

    startTransition(async () => {
      setMessage(null);

      const payload: SpecialistWhitelistCreatePayload = {
        phone: phone.trim(),
        cityId: cityId.trim() || null,
        note: note.trim() || null,
        categories: selectedCategories,
      };

      const response = await fetch("/api/specialist-whitelist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | {
              error?: {
                message?: string;
              };
            }
          | null;
        setMessage(body?.error?.message ?? "РќРµ СѓРґР°Р»РѕСЃСЊ РґРѕР±Р°РІРёС‚СЊ РЅРѕРјРµСЂ РІ СЃРїРёСЃРѕРє РґРѕРїСѓСЃРєР°.");
        return;
      }

      resetForm();
      setMessage("Р—Р°РїРёСЃСЊ РґРѕР±Р°РІР»РµРЅР° РІ СЃРїРёСЃРѕРє РґРѕРїСѓСЃРєР°.");
      router.refresh();
    });
  }

  function updateCategoryDraft(
    categoryId: string,
    updater: (current: CategoryDraft) => CategoryDraft,
  ) {
    setCategoryDrafts((current) => ({
      ...current,
      [categoryId]: updater(current[categoryId]),
    }));
  }

  async function handleDeactivate(entryId: string) {
    startTransition(async () => {
      const response = await fetch(
        `/api/specialist-whitelist/${encodeURIComponent(entryId)}/deactivate`,
        {
          method: "PATCH",
        },
      );

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | {
              error?: {
                message?: string;
              };
            }
          | null;
        setMessage(body?.error?.message ?? "РќРµ СѓРґР°Р»РѕСЃСЊ РґРµР°РєС‚РёРІРёСЂРѕРІР°С‚СЊ Р·Р°РїРёСЃСЊ.");
        return;
      }

      setMessage("Р—Р°РїРёСЃСЊ РґРµР°РєС‚РёРІРёСЂРѕРІР°РЅР°.");
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <section className="rounded-[28px] border border-slate-200 bg-white/90 p-6 shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.35em] text-sky-600">СѓРїСЂР°РІР»РµРЅРёРµ</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
              РЎРїРёСЃРѕРє РґРѕРїСѓСЃРєР° СЃРїРµС†РёР°Р»РёСЃС‚РѕРІ (whitelist)
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              РќРѕРјРµСЂР°, РєРѕС‚РѕСЂС‹Рј СЂР°Р·СЂРµС€РµРЅР° СЂРµРіРёСЃС‚СЂР°С†РёСЏ РІ СЂРѕР»Рё СЃРїРµС†РёР°Р»РёСЃС‚Р°.
            </p>
          </div>
          <div className="rounded-full border border-slate-200 bg-slate-50 px-4 py-2 text-sm text-slate-600">
            {entries.filter((entry) => entry.isActive).length} Р°РєС‚РёРІРЅС‹С…
          </div>
        </div>

        <div className="mt-6 space-y-4">
          {sortedEntries.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-200 bg-slate-50 px-5 py-6 text-sm text-slate-500">
              Р’ СЃРїРёСЃРєРµ РґРѕРїСѓСЃРєР° РїРѕРєР° РЅРµС‚ Р·Р°РїРёСЃРµР№.
            </div>
          ) : null}

          {sortedEntries.map((entry) => (
            <article
              key={entry.id}
              className="rounded-3xl border border-slate-200 bg-slate-50/80 p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-semibold text-slate-950">{entry.phone}</h3>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] ${
                        entry.isActive
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-slate-200 text-slate-500"
                      }`}
                    >
                      {entry.isActive ? "РђРєС‚РёРІРЅР°" : "РќРµР°РєС‚РёРІРЅР°"}
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-600">
                    {entry.managerName ?? "РњРµРЅРµРґР¶РµСЂ РЅРµ РЅР°Р·РЅР°С‡РµРЅ"}
                    {entry.cityName ? ` В· ${entry.cityName}` : ""}
                  </p>
                  {entry.note ? (
                    <p className="mt-2 text-sm text-slate-500">{entry.note}</p>
                  ) : null}
                </div>

                {entry.isActive ? (
                  <button
                    type="button"
                    onClick={() => void handleDeactivate(entry.id)}
                    disabled={isPending}
                    className="rounded-full border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-700 transition hover:border-amber-400 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Р”РµР°РєС‚РёРІРёСЂРѕРІР°С‚СЊ
                  </button>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {entry.categories.map((category) => (
                  <div
                    key={`${entry.id}-${category.categoryId}`}
                    className="rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600"
                  >
                    <div className="font-semibold text-slate-900">{category.categoryName}</div>
                    <div className="mt-1">
                      РђР±РѕРЅРїР»Р°С‚Р° {category.monthlyFeeAmount} В· Р»РёРґ {category.leadSharePercent}% В·
                      Р·РІРѕРЅРѕРє {category.callSharePercent}%
                    </div>
                    {category.isTestPeriod ? (
                      <div className="mt-1 text-amber-700">
                        РўРµСЃС‚ РґРѕ {category.testPeriodEndAt ?? "РЅРµ Р·Р°РґР°РЅРѕ"}
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-[28px] border border-slate-200 bg-white/90 p-6 shadow-[0_18px_50px_rgba(15,23,42,0.08)]">
        <p className="text-xs uppercase tracking-[0.35em] text-sky-600">СЃРѕР·РґР°РЅРёРµ</p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
          Р”РѕР±Р°РІРёС‚СЊ РЅРѕРјРµСЂ
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          РЎРѕР·РґР°Р№С‚Рµ Р·Р°РїРёСЃСЊ РІ СЃРїРёСЃРєРµ РґРѕРїСѓСЃРєР° Рё СЃСЂР°Р·Сѓ РїСЂРёРІСЏР¶РёС‚Рµ РєР°С‚РµРіРѕСЂРёРё РґР»СЏ СЂРµРіРёСЃС‚СЂР°С†РёРё СЃРїРµС†РёР°Р»РёСЃС‚Р°.
        </p>

        <div className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">РўРµР»РµС„РѕРЅ</span>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="+77070000000"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">Город</span>
            <select
              value={cityId}
              onChange={(event) => setCityId(event.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white"
            >
              <option value="">Без привязки к городу (необязательно)</option>
              {cityOptions.map((city) => (
                <option key={city.id} value={city.id}>
                  {city.name}
                  {city.isActive ? "" : " (неактивен)"}
                </option>
              ))}
            </select>
          </label>

          <details className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">
              Ввести ID города вручную
            </summary>
            <div className="mt-3">
              <input
                value={cityId}
                onChange={(event) => setCityId(event.target.value)}
                placeholder="UUID города"
                className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-400"
              />
            </div>
          </details>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-slate-700">РџСЂРёРјРµС‡Р°РЅРёРµ</span>
            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              placeholder="РЎР»СѓР¶РµР±РЅР°СЏ Р·Р°РјРµС‚РєР° РґР»СЏ РјРµРЅРµРґР¶РµСЂР°"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-sky-400 focus:bg-white"
            />
          </label>
        </div>

        <div className="mt-6 space-y-4">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-[0.25em] text-slate-500">
              РљР°С‚РµРіРѕСЂРёРё
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              Р’С‹Р±РµСЂРёС‚Рµ РєР°С‚РµРіРѕСЂРёРё, РІ РєРѕС‚РѕСЂС‹С… СЃРїРµС†РёР°Р»РёСЃС‚ СЃРјРѕР¶РµС‚ Р·Р°СЂРµРіРёСЃС‚СЂРёСЂРѕРІР°С‚СЊСЃСЏ.
            </p>
          </div>

          <div className="space-y-4">
            {categories.map((category) => {
              const draft = categoryDrafts[category.id];

              return (
                <div
                  key={category.id}
                  className="rounded-3xl border border-slate-200 bg-slate-50/80 p-4"
                >
                  <label className="flex items-center gap-3 text-sm font-semibold text-slate-900">
                    <input
                      type="checkbox"
                      checked={draft?.selected ?? false}
                      onChange={(event) =>
                        updateCategoryDraft(category.id, (current) => ({
                          ...current,
                          selected: event.target.checked,
                        }))
                      }
                    />
                    {category.name}
                  </label>

                  {draft?.selected ? (
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <label className="block">
                        <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                          РђР±РѕРЅРїР»Р°С‚Р°
                        </span>
                        <input
                          value={draft.monthlyFeeAmount}
                          onChange={(event) =>
                            updateCategoryDraft(category.id, (current) => ({
                              ...current,
                              monthlyFeeAmount: event.target.value,
                            }))
                          }
                          className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                          Р”РѕР»СЏ Р»РёРґРѕРІ %
                        </span>
                        <input
                          value={draft.leadSharePercent}
                          onChange={(event) =>
                            updateCategoryDraft(category.id, (current) => ({
                              ...current,
                              leadSharePercent: event.target.value,
                            }))
                          }
                          className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                          Р”РѕР»СЏ Р·РІРѕРЅРєРѕРІ %
                        </span>
                        <input
                          value={draft.callSharePercent}
                          onChange={(event) =>
                            updateCategoryDraft(category.id, (current) => ({
                              ...current,
                              callSharePercent: event.target.value,
                            }))
                          }
                          className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400"
                        />
                      </label>

                      <label className="block">
                        <span className="mb-2 block text-xs font-medium uppercase tracking-[0.2em] text-slate-500">
                          РћРєРѕРЅС‡Р°РЅРёРµ С‚РµСЃС‚Р°
                        </span>
                        <input
                          type="datetime-local"
                          value={draft.testPeriodEndAt}
                          onChange={(event) =>
                            updateCategoryDraft(category.id, (current) => ({
                              ...current,
                              testPeriodEndAt: event.target.value,
                            }))
                          }
                          disabled={!draft.isTestPeriod}
                          className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-sky-400 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                      </label>

                      <label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-700 md:col-span-2">
                        <input
                          type="checkbox"
                          checked={draft.isTestPeriod}
                          onChange={(event) =>
                            updateCategoryDraft(category.id, (current) => ({
                              ...current,
                              isTestPeriod: event.target.checked,
                              testPeriodEndAt: event.target.checked
                                ? current.testPeriodEndAt
                                : "",
                            }))
                          }
                        />
                        Р’РєР»СЋС‡РёС‚СЊ С‚РµСЃС‚РѕРІС‹Р№ РїРµСЂРёРѕРґ РґР»СЏ СЌС‚РѕР№ РєР°С‚РµРіРѕСЂРёРё
                      </label>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void handleCreate()}
            disabled={isPending}
            className="rounded-full bg-sky-500 px-5 py-3 text-sm font-semibold text-white transition hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? "РЎРѕС…СЂР°РЅРµРЅРёРµ..." : "Р”РѕР±Р°РІРёС‚СЊ РІ СЃРїРёСЃРѕРє РґРѕРїСѓСЃРєР°"}
          </button>
          <button
            type="button"
            onClick={resetForm}
            disabled={isPending}
            className="rounded-full border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            РЎР±СЂРѕСЃРёС‚СЊ
          </button>
        </div>

        {message ? (
          <div className="mt-4 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-slate-700">
            {message}
          </div>
        ) : null}
      </section>
    </div>
  );
}
