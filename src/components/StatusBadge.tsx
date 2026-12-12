"use client";

import { COMPLIANCE_LABELS, LOG_STATUS_LABELS, FOOD_SOURCE_LABELS } from "@/lib/constants";

export function ComplianceBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    MEMENUHI: "bg-emerald-50 text-emerald-800 border-emerald-200",
    MENDEKATI: "bg-amber-50 text-amber-800 border-amber-200",
    KURANG: "bg-red-50 text-red-800 border-red-200",
    BERLEBIH: "bg-orange-50 text-orange-800 border-orange-200",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
        styles[status] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
          status === "MEMENUHI"
            ? "bg-emerald-600"
            : status === "MENDEKATI"
            ? "bg-amber-500"
            : status === "KURANG"
            ? "bg-red-600"
            : "bg-orange-500"
        }`}
      />
      {COMPLIANCE_LABELS[status] || status}
    </span>
  );
}

export function LogStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    VERIFIED: "bg-emerald-50 text-emerald-800 border-emerald-200",
    SUBMITTED: "bg-sky-50 text-sky-800 border-sky-200",
    DRAFT: "bg-slate-100 text-slate-700 border-slate-200",
    REJECTED: "bg-rose-50 text-rose-800 border-rose-200",
  };
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${
        styles[status] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {LOG_STATUS_LABELS[status] || status}
    </span>
  );
}

export function FoodSourceBadge({ source, year }: { source: string; year?: number | null }) {
  const styles: Record<string, string> = {
    TKPI: "bg-emerald-50 text-emerald-800 border-emerald-200",
    DKBM: "bg-teal-50 text-teal-800 border-teal-200",
    CUSTOM_ING: "bg-amber-50 text-amber-800 border-amber-200",
    FATSECRET: "bg-sky-50 text-sky-800 border-sky-200",
  };
  const label =
    source === "TKPI" && year
      ? `TKPI ${year}`
      : FOOD_SOURCE_LABELS[source] || source;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium ${
        styles[source] || "bg-slate-100 text-slate-700 border-slate-200"
      }`}
    >
      {label}
    </span>
  );
}
