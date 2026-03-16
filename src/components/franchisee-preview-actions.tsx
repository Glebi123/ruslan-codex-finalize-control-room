"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import type { DashboardData, Lead } from "@/lib/lead-routing-types";

type PreviewAction = NonNullable<DashboardData["franchiseeAppPreview"]>["actions"][number];

type FranchiseePreviewActionsProps = {
  leadId: string;
  actions: ReadonlyArray<PreviewAction>;
};

function buildActionPayload(action: PreviewAction): Partial<
  Pick<Lead, "status" | "nextStep" | "reviewReason">
> | null {
  switch (action.code) {
    case "accept":
      return {
        status: "AI completed",
        nextStep: "\u0417\u0430\u044f\u0432\u043a\u0430 \u043f\u0440\u0438\u043d\u044f\u0442\u0430 \u0432 \u0440\u0430\u0431\u043e\u0442\u0443.",
        reviewReason: undefined,
      };
    case "open_whatsapp_bridge":
      return {
        nextStep:
          "WhatsApp-\u043c\u043e\u0441\u0442 \u043e\u0442\u043a\u0440\u044b\u0442, \u0434\u0438\u0430\u043b\u043e\u0433 \u043f\u0435\u0440\u0435\u0432\u0435\u0434\u0435\u043d \u0432 \u0440\u0430\u0431\u043e\u0447\u0438\u0439 \u043a\u0430\u043d\u0430\u043b.",
      };
    case "return_to_review":
      return {
        status: "Need review",
        nextStep: "\u0417\u0430\u044f\u0432\u043a\u0430 \u0432\u043e\u0437\u0432\u0440\u0430\u0449\u0435\u043d\u0430 \u043d\u0430 \u0434\u043e\u0431\u043e\u0440.",
        reviewReason:
          "\u0412\u043e\u0437\u0432\u0440\u0430\u0442 \u0438\u0437 \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0438 \u0441\u043f\u0435\u0446\u0438\u0430\u043b\u0438\u0441\u0442\u0430 \u043d\u0430 \u043f\u043e\u0432\u0442\u043e\u0440\u043d\u044b\u0439 \u043f\u043e\u0434\u0431\u043e\u0440.",
      };
    case "start_request":
      return {
        status: "AI completed",
        nextStep: "\u0417\u0430\u044f\u0432\u043a\u0430 \u043d\u0430\u0447\u0430\u0442\u0430 \u0441\u043f\u0435\u0446\u0438\u0430\u043b\u0438\u0441\u0442\u043e\u043c.",
        reviewReason: undefined,
      };
    case "reject":
      return {
        status: "Need review",
        nextStep: "\u0417\u0430\u044f\u0432\u043a\u0430 \u043e\u0442\u043a\u043b\u043e\u043d\u0435\u043d\u0430 \u0441\u043f\u0435\u0446\u0438\u0430\u043b\u0438\u0441\u0442\u043e\u043c.",
        reviewReason:
          "\u041e\u0442\u043a\u043b\u043e\u043d\u0435\u043d\u043e \u0438\u0437 \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0438 \u0441\u043f\u0435\u0446\u0438\u0430\u043b\u0438\u0441\u0442\u0430.",
      };
    case "call_via_ats":
      return {
        nextStep:
          "\u0418\u043d\u0438\u0446\u0438\u0438\u0440\u043e\u0432\u0430\u043d \u0437\u0432\u043e\u043d\u043e\u043a \u0447\u0435\u0440\u0435\u0437 \u0410\u0422\u0421.",
      };
    default:
      return null;
  }
}

function buttonClass(code: PreviewAction["code"]) {
  if (code === "accept" || code === "start_request") {
    return "bg-[linear-gradient(135deg,#14a9e1,#0b9cd2)] border-transparent text-white";
  }

  if (code === "return_to_review" || code === "reject") {
    return "border-slate-300 bg-white text-slate-900";
  }

  return "border-sky-200 bg-white text-sky-800";
}

export function FranchiseePreviewActions({
  leadId,
  actions,
}: FranchiseePreviewActionsProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [pendingCode, setPendingCode] = useState<PreviewAction["code"] | null>(null);
  const [, startTransition] = useTransition();

  async function runAction(action: PreviewAction) {
    const payload = buildActionPayload(action);
    if (!payload) {
      return;
    }

    setPendingCode(action.code);
    setMessage(null);

    const response = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const error = (await response.json().catch(() => null)) as
        | {
            error?: {
              message?: string;
            };
          }
        | null;
      setMessage(
        error?.error?.message ??
          "\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u0432\u044b\u043f\u043e\u043b\u043d\u0438\u0442\u044c \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0435.",
      );
      setPendingCode(null);
      return;
    }

    setMessage(
      `\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u0435 \u0432\u044b\u043f\u043e\u043b\u043d\u0435\u043d\u043e: ${action.label}.`,
    );
    setPendingCode(null);
    startTransition(() => {
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-3">
        {actions.map((action) => (
          <button
            key={action.code}
            type="button"
            onClick={() => void runAction(action)}
            disabled={pendingCode !== null}
            className={`rounded-2xl border px-4 py-3 text-center text-sm font-medium transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 ${buttonClass(
              action.code,
            )}`}
          >
            {pendingCode === action.code
              ? "\u0412\u044b\u043f\u043e\u043b\u043d\u044f\u0435\u0442\u0441\u044f..."
              : action.label}
          </button>
        ))}
      </div>
      <div role="status" aria-live="polite" className="min-h-5 text-sm text-slate-600">
        {message}
      </div>
    </div>
  );
}
