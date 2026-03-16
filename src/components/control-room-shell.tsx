import Link from "next/link";
import type { ReactNode } from "react";

import { formatUpdatedAt } from "@/lib/lead-routing-presentation";
import {
  controlRoomSections,
  getControlRoomSection,
  type ControlRoomSectionKey,
} from "@/lib/control-room-navigation";

type ShellMetric = {
  label: string;
  value: string;
  detail: string;
};

type ShellAction = {
  href: string;
  label: string;
  primary?: boolean;
};

type ShellBadge = {
  label: string;
  tone?: "neutral" | "success" | "warning" | "danger";
};

type ControlRoomShellProps = {
  active: ControlRoomSectionKey;
  eyebrow: string;
  title: string;
  description: string;
  metrics: ShellMetric[];
  actions?: ShellAction[];
  badges?: ShellBadge[];
  backendReachable?: boolean;
  updatedAt: string;
  compact?: boolean;
  children: ReactNode;
};

const badgeToneMap: Record<NonNullable<ShellBadge["tone"]>, string> = {
  neutral: "border-sky-200 bg-sky-50 text-sky-800",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700",
  warning: "border-amber-200 bg-amber-50 text-amber-800",
  danger: "border-rose-200 bg-rose-50 text-rose-700",
};

export function ControlRoomShell({
  active,
  eyebrow,
  title,
  description,
  metrics,
  actions = [],
  badges = [],
  backendReachable = true,
  updatedAt,
  compact = false,
  children,
}: ControlRoomShellProps) {
  const currentSection = getControlRoomSection(active);
  const offlineMessage = "Сервер временно недоступен. Живые данные не удалось загрузить, поэтому показан безопасный резервный режим.";

  return (
    <main className="min-h-screen bg-transparent text-slate-950">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <section className="overflow-hidden rounded-[2.2rem] border border-white/60 bg-[linear-gradient(180deg,rgba(255,255,255,0.95),rgba(246,251,253,0.9))] p-5 shadow-[0_24px_80px_rgba(15,23,42,0.08)] backdrop-blur xl:p-8">
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,420px)] xl:items-end">
            <div className="max-w-4xl">
              <p className="text-xs uppercase tracking-[0.32em] text-sky-700">{eyebrow}</p>
              <h1
                className={`mt-3 max-w-4xl font-heading leading-[0.94] tracking-[-0.05em] text-balance text-slate-950 ${
                  compact
                    ? "text-[2.2rem] sm:text-[2.8rem] xl:text-[3.2rem]"
                    : "text-[2.5rem] sm:text-[3.8rem] xl:text-[5rem]"
                }`}
              >
                {title}
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
                {description}
              </p>

              {(actions.length > 0 || badges.length > 0) && (
                <div className="mt-6 flex flex-col gap-4">
                  {actions.length > 0 ? (
                    <div className="flex flex-wrap gap-3">
                      {actions.map((action) => (
                        <Link
                          key={action.href}
                          href={action.href}
                          className={`rounded-full px-5 py-3 text-sm font-semibold transition ${
                            action.primary
                              ? "bg-[linear-gradient(135deg,#12a6df,#0c8fd8)] text-white shadow-[0_16px_32px_rgba(14,165,233,0.28)] hover:translate-y-[-1px] hover:brightness-105"
                              : "border border-slate-200 bg-white text-slate-700 hover:border-sky-300 hover:text-slate-950"
                          }`}
                        >
                          {action.label}
                        </Link>
                      ))}
                    </div>
                  ) : null}

                  {badges.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {badges.map((badge) => (
                        <span
                          key={badge.label}
                          className={`rounded-full border px-3 py-1 text-sm ${
                            badgeToneMap[badge.tone ?? "neutral"]
                          }`}
                        >
                          {badge.label}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {metrics.map((metric) => (
                <article
                  key={metric.label}
                  className="rounded-[1.7rem] border border-slate-200 bg-white/90 px-5 py-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)]"
                >
                  <p className="text-sm text-slate-500">{metric.label}</p>
                  <p className="mt-2 text-[2rem] font-semibold tracking-[-0.04em] text-slate-950">
                    {metric.value}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{metric.detail}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <nav className="rounded-[1.7rem] border border-sky-200/80 bg-[linear-gradient(135deg,rgba(20,169,225,0.98),rgba(10,137,211,0.94))] p-4 shadow-[0_20px_50px_rgba(15,23,42,0.12)]">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="max-w-xl min-w-0">
              <p className="text-[11px] uppercase tracking-[0.24em] text-white/80">Рабочая зона</p>
              <p className="mt-1 text-sm font-medium text-white">{currentSection.description}</p>
              <p className="mt-1 text-xs text-white/75">Обновлено {formatUpdatedAt(updatedAt)}</p>
            </div>
            <div className="flex min-w-0 gap-2 overflow-x-auto pb-1 xl:flex-wrap xl:justify-end xl:overflow-visible xl:pb-0">
              {controlRoomSections.map((section) => {
                const activeClass =
                  section.key === active
                    ? "border-white bg-white text-sky-700 shadow-sm"
                    : "border-white/25 bg-white/8 text-white hover:border-white/60 hover:bg-white/16";

                return (
                  <Link
                    key={section.key}
                    href={section.href}
                    className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition ${activeClass}`}
                  >
                    {section.label}
                  </Link>
                );
              })}
            </div>
          </div>
        </nav>

        {!backendReachable ? (
          <section className="rounded-[1.5rem] border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-900 shadow-sm">
            {offlineMessage}
          </section>
        ) : null}

        {children}
      </div>
    </main>
  );
}

