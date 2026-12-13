"use client";

import React, { useEffect, useState } from "react";
import {
  Printer,
  FileSpreadsheet,
  CheckCircle2,
  FileText,
  BookOpen,
  Camera,
  AlertTriangle,
  MessageCircle,
  Copy,
  Check,
  X,
  ExternalLink,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  buildWhatsAppShareUrl,
  copyTextToClipboard,
  formatWaNutritionFromLogs,
} from "@/lib/whatsapp-format";

interface SppgOption {
  id: string;
  code: string;
  name: string;
}

interface ReportLogItem {
  id: string;
  foodNameSnap: string;
  foodSourceSnap: string;
  componentType: string;
  inputMode: string;
  quantity: number;
  urtUnitName: string | null;
  effectiveGrams: number;
  bddPctSnap: number;
  energi: number;
  protein: number;
  lemak: number;
  karbohidrat: number;
  serat: number;
  kalsium: number;
  besi: number;
  vitA: number;
  vitB1: number;
  vitB2: number;
  vitB3: number;
  vitC: number;
}

interface ReportResponse {
  sppg: {
    id: string;
    code: string;
    name: string;
    region: string;
    address: string;
    phone: string | null;
    email: string | null;
    headName: string;
    nutritionistName: string;
    letterheadNote: string | null;
  };
  period: { startDate: string; endDate: string; onlyVerified: boolean };
  generatedAt: string;
  summary: {
    totalLogs: number;
    verifiedLogs: number;
    totalPortionsPlanned: number;
    totalPortionsActual: number;
    avgEnergi: number;
    avgProtein: number;
    avgLemak: number;
    avgKarbo: number;
    avgSerat: number;
    avgKalsium: number;
    avgBesi: number;
    avgNatrium: number;
    avgZinc: number;
    avgVitA: number;
    avgVitB1: number;
    avgVitB2: number;
    avgVitB3: number;
    avgVitC: number;
  };
  byKitchen: {
    kitchenId: string;
    code: string;
    name: string;
    picName: string;
    logsCount: number;
    portionsActual: number;
    avgEnergi: number;
    avgProtein: number;
    avgLemak: number;
    avgKarbo: number;
    avgSerat: number;
    avgKalsium: number;
    avgBesi: number;
    avgVitA: number;
    avgVitB1: number;
    avgVitB2: number;
    avgVitB3: number;
    avgVitC: number;
  }[];
  byTargetGroup: {
    groupName: string;
    logsCount: number;
    portionsActual: number;
    avgEnergi: number;
    avgProtein: number;
    avgLemak: number;
    avgKarbo: number;
    avgSerat: number;
    avgBesi: number;
    avgKalsium: number;
    avgNatrium: number;
    avgZinc: number;
    avgVitA: number;
    avgVitB1: number;
    avgVitB2: number;
    avgVitB3: number;
    avgVitC: number;
  }[];
  logs: {
    id: string;
    logDate: string;
    menuTitle: string;
    menuDescription: string | null;
    specialNotes: string | null;
    photoUrl: string | null;
    portionsPlanned: number;
    portionsActual: number;
    status: string;
    notes: string | null;
    snapEnergi: number;
    snapProtein: number;
    snapLemak: number;
    snapKarbo: number;
    snapSerat: number;
    snapKalsium: number;
    snapBesi: number;
    snapNatrium: number;
    snapZinc: number;
    snapVitA: number;
    snapVitB1: number;
    snapVitB2: number;
    snapVitB3: number;
    snapVitC: number;
    kitchen: { name: string };
    targetGroup: { name: string };
    verifiedBy: { name: string } | null;
    items: ReportLogItem[];
  }[];
}

function formatDateId(iso: string): string {
  try {
    const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return d.toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export default function ReportsPage() {
  const [sppgs, setSppgs] = useState<SppgOption[]>([]);
  const [sppgId, setSppgId] = useState("");
  const [periodPreset, setPeriodPreset] = useState<"HARIAN" | "MINGGUAN" | "BULANAN" | "KUSTOM">("BULANAN");
  const [startDate, setStartDate] = useState("2026-11-25");
  const [endDate, setEndDate] = useState("2026-12-31");
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [report, setReport] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [waCopiedKey, setWaCopiedKey] = useState<string | null>(null);
  const [waLastText, setWaLastText] = useState<string>("");
  const [showWaPreview, setShowWaPreview] = useState(false);

  async function handleCopyWa(logsToFormat: ReportResponse["logs"], key: string) {
    const text = formatWaNutritionFromLogs(logsToFormat);
    if (!text) return;
    await copyTextToClipboard(text);
    setWaLastText(text);
    setWaCopiedKey(key);
  }

  useEffect(() => {
    fetch("/api/sppg")
      .then((r) => (r.ok ? r.json() : { sppgs: [] }))
      .then((d) => {
        const list: SppgOption[] = d.sppgs || [];
        setSppgs(list);
        if (list.length > 0) setSppgId(list[0].id);
      });
  }, []);

  function applyPreset(preset: "HARIAN" | "MINGGUAN" | "BULANAN" | "KUSTOM") {
    setPeriodPreset(preset);
    if (preset === "HARIAN") {
      setStartDate("2026-12-09");
      setEndDate("2026-12-09");
    } else if (preset === "MINGGUAN") {
      setStartDate("2026-12-03");
      setEndDate("2026-12-09");
    } else if (preset === "BULANAN") {
      setStartDate("2026-12-01");
      setEndDate("2026-12-31");
    }
  }

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({
      startDate,
      endDate,
      onlyVerified: String(onlyVerified),
    });
    if (sppgId) params.set("sppgId", sppgId);

    fetch(`/api/reports/sppg?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) setReport(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [sppgId, startDate, endDate, onlyVerified]);

  const excelHref = `/api/reports/sppg/excel?sppgId=${encodeURIComponent(sppgId)}&startDate=${startDate}&endDate=${endDate}&onlyVerified=${onlyVerified}`;

  return (
    <AppShell
      title="Handbook Menu & Laporan Gizi SPPG"
      subtitle="Laporan periodik berkop resmi MBG format Handbook PDF (foto, deskripsi, gizi lengkap & daftar bahan) serta export Excel (.xlsx)"
      actions={
        <>
          <button
            id="btn-copy-wa-report"
            type="button"
            disabled={!report || report.logs.length === 0}
            onClick={() => report && handleCopyWa(report.logs, "ALL")}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#25D366]/60 bg-[#ebfdf2] hover:bg-[#d8f9e5] disabled:opacity-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#116434] transition-colors cursor-pointer"
          >
            {waCopiedKey === "ALL" ? (
              <>
                <Check className="h-4 w-4 text-[#15803d]" /> Tersalin WA
              </>
            ) : (
              <>
                <MessageCircle className="h-4 w-4 text-[#16a34a]" /> Salin WA
              </>
            )}
          </button>
          <a
            id="btn-export-excel"
            href={excelHref}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2 text-xs sm:text-sm font-semibold text-emerald-900 transition-colors"
          >
            <FileSpreadsheet className="h-4 w-4" /> Unduh Excel (.xlsx)
          </a>
          <button
            id="btn-print-pdf"
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4" /> Cetak Handbook PDF
          </button>
        </>
      }
    >
      {/* WhatsApp Copy Feedback Banner (hidden when printing) */}
      {waLastText && (
        <div className="no-print mb-4 rounded-2xl border border-[#25D366]/50 bg-[#f0fdf4] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#116434]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16a34a]" />
              <span>Laporan gizi siap kirim WA berhasil disalin ke clipboard!</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowWaPreview((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#bbf7d0] bg-white hover:bg-[#ecfdf5] px-2.5 py-1.5 text-xs font-semibold text-[#116434] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" /> {showWaPreview ? "Sembunyikan Teks" : "Lihat Teks"}
              </button>
              <a
                href={buildWhatsAppShareUrl(waLastText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a] hover:bg-[#15803d] px-3 py-1.5 text-xs font-bold text-white transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Buka WhatsApp <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setWaLastText("");
                  setWaCopiedKey(null);
                  setShowWaPreview(false);
                }}
                aria-label="Tutup notifikasi salin WA"
                className="p-1 rounded-lg text-[#166534] hover:bg-[#dcfce7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {showWaPreview && (
            <pre className="rounded-xl border border-[#bbf7d0] bg-white p-3 text-xs text-[#14211b] whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto select-all">
              {waLastText}
            </pre>
          )}
        </div>
      )}

      {/* Report Controls (hidden when printing) */}
      <div className="no-print bg-white rounded-2xl border border-[#dfe5de] p-3.5 sm:p-4 mb-5 sm:mb-6 space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-2.5 sm:gap-3 items-end">
          <div className="col-span-2 lg:col-span-4">
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Unit SPPG</label>
            <select
              id="select-report-sppg"
              value={sppgId}
              onChange={(e) => setSppgId(e.target.value)}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-semibold"
            >
              {sppgs.map((s) => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </select>
          </div>

          <div className="col-span-2 lg:col-span-3">
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Jenis Periode</label>
            <div className="grid grid-cols-4 gap-1 rounded-xl bg-[#f1f4ee] p-1">
              {(["HARIAN", "MINGGUAN", "BULANAN", "KUSTOM"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer ${
                    periodPreset === p ? "bg-white text-emerald-900 shadow-xs" : "text-[#52635b]"
                  }`}
                >
                  {p === "HARIAN" ? "Hari" : p === "MINGGUAN" ? "Minggu" : p === "BULANAN" ? "Bulan" : "Kustom"}
                </button>
              ))}
            </div>
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Dari Tanggal</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPeriodPreset("KUSTOM");
                setStartDate(e.target.value);
              }}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 sm:px-3 py-2 text-xs sm:text-sm"
            />
          </div>

          <div className="col-span-1 lg:col-span-2">
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Sampai Tanggal</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPeriodPreset("KUSTOM");
                setEndDate(e.target.value);
              }}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 sm:px-3 py-2 text-xs sm:text-sm"
            />
          </div>

          <div className="col-span-2 lg:col-span-1 flex items-center justify-start lg:justify-end pt-1 lg:pt-0 lg:pb-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#14211b] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyVerified}
                onChange={(e) => setOnlyVerified(e.target.checked)}
                className="h-4 w-4 rounded border-emerald-700 accent-emerald-800"
              />
              <span>Hanya Verified</span>
            </label>
          </div>
        </div>
      </div>

      {/* Printable Official A4 Handbook Report Document */}
      {loading || !report ? (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-10 text-center text-sm text-[#52635b]">
          Menyusun handbook laporan gizi SPPG...
        </div>
      ) : (
        <article className="print-container bg-white rounded-2xl border border-[#dfe5de] shadow-xs p-4 sm:p-8 lg:p-10 space-y-5 sm:space-y-6 max-w-5xl mx-auto">
          {/* === HALAMAN 1: KOP RESMI + RINGKASAN GIZI + REKAP PORSI + DAFTAR MENU === */}
          <div className="space-y-4 sm:space-y-5">
            {/* Official MBG / BGN Kop Surat */}
            <header className="border-b-[3px] border-black pb-1">
              <div className="print-kop-row border-b border-black pb-3 flex items-center gap-3 sm:gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-bgn.png"
                  alt="Logo Badan Gizi Nasional"
                  className="print-kop-logo h-14 w-14 sm:h-20 sm:w-20 object-contain shrink-0"
                />
                <div className="flex-1 text-center px-1 sm:px-2">
                  <div className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-black">
                    {report.sppg.letterheadNote || "SATUAN PELAYANAN PEMENUHAN GIZI"}
                  </div>
                  <h2 className="text-sm sm:text-xl font-extrabold uppercase tracking-tight text-black mt-0.5 leading-tight">
                    {report.sppg.name}
                  </h2>
                  <p className="text-[10px] sm:text-xs text-gray-800 mt-0.5 leading-snug max-w-2xl mx-auto">
                    {report.sppg.address}
                  </p>
                  {(report.sppg.phone || report.sppg.email) && (
                    <p className="text-[10px] sm:text-[11px] text-gray-700 mt-0.5 font-num">
                      {report.sppg.phone ? `Telp. ${report.sppg.phone}` : ""}
                      {report.sppg.phone && report.sppg.email ? "  •  " : ""}
                      {report.sppg.email ? `Email: ${report.sppg.email}` : ""}
                    </p>
                  )}
                </div>
                <div className="print-kop-spacer w-14 sm:w-20 shrink-0 hidden sm:block" aria-hidden="true" />
              </div>
            </header>

            {/* Handbook Title */}
            <div className="text-center space-y-0.5">
              <h3 className="text-sm sm:text-lg font-extrabold uppercase tracking-wide text-[#14211b]">
                Handbook Menu &amp; Laporan Kandungan Gizi Dapur
              </h3>
              <p className="text-[11px] sm:text-xs font-semibold text-emerald-900 font-num">
                Periode: {report.period.startDate} s.d. {report.period.endDate} •{" "}
                {report.period.onlyVerified ? "Data Terverifikasi Ahli Gizi" : "Seluruh Catatan Produksi"}
              </p>
              <p className="text-[10px] sm:text-[11px] text-[#52635b]">
                Referensi Nilai Gizi: TKPI 2017 &amp; 2019 Kemenkes RI, DKBM Indonesia, dan Label ING Kemasan
              </p>
            </div>

            {/* 4 Executive Summary Cards (selalu 4 kolom sejajar saat print PDF!) */}
            <div className="print-grid-4 grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-2.5 sm:p-3">
                <div className="text-[10px] text-[#52635b]">Total Menu Tercatat</div>
                <div className="text-base sm:text-xl font-extrabold font-num text-[#14211b] mt-0.5">
                  {report.summary.totalLogs} <span className="text-[10px] font-normal">menu</span>
                </div>
                <div className="text-[9.5px] text-[#52635b] font-num">
                  Terverifikasi: {report.summary.verifiedLogs} menu
                </div>
              </div>
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-2.5 sm:p-3">
                <div className="text-[10px] text-[#52635b]">Total Porsi Tersaji</div>
                <div className="text-base sm:text-xl font-extrabold font-num text-emerald-900 mt-0.5">
                  {report.summary.totalPortionsActual.toLocaleString("id-ID")}
                </div>
                <div className="text-[9.5px] text-[#52635b] font-num">
                  Rencana: {report.summary.totalPortionsPlanned.toLocaleString("id-ID")} porsi
                </div>
              </div>
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-2.5 sm:p-3">
                <div className="text-[10px] text-[#52635b]">Rata-rata Energi / Porsi</div>
                <div className="text-base sm:text-xl font-extrabold font-num text-[#14211b] mt-0.5">
                  {report.summary.avgEnergi} <span className="text-[10px] font-normal">kkal</span>
                </div>
                <div className="text-[9.5px] text-[#52635b] font-num">
                  Prot {report.summary.avgProtein}g • Lemak {report.summary.avgLemak}g
                </div>
              </div>
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-2.5 sm:p-3">
                <div className="text-[10px] text-[#52635b]">Rata-rata Karbo &amp; Serat</div>
                <div className="text-base sm:text-xl font-extrabold font-num text-[#14211b] mt-0.5">
                  {report.summary.avgKarbo} <span className="text-[10px] font-normal">g KH</span>
                </div>
                <div className="text-[9.5px] text-[#52635b] font-num">
                  Serat: {report.summary.avgSerat} g / porsi
                </div>
              </div>
            </div>

            {/* 14-Nutrient Strip (selalu 7 kolom × 2 baris rapi saat print PDF!) */}
            <div className="rounded-xl border border-[#dfe5de] p-3">
              <div className="text-[11px] font-bold text-[#14211b] mb-2 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-emerald-700 shrink-0" /> Profil Rata-rata Zat Gizi Lengkap per Porsi (Makro, Serat, Mineral &amp; Vitamin)
              </div>
              <div className="print-grid-7 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5 text-center font-num text-[11px]">
                {[
                  { l: "Energi", v: `${report.summary.avgEnergi} kkal` },
                  { l: "Protein", v: `${report.summary.avgProtein} g` },
                  { l: "Lemak", v: `${report.summary.avgLemak} g` },
                  { l: "Karbo", v: `${report.summary.avgKarbo} g` },
                  { l: "Serat", v: `${report.summary.avgSerat} g` },
                  { l: "Kalsium", v: `${report.summary.avgKalsium} mg` },
                  { l: "Zat Besi", v: `${report.summary.avgBesi} mg` },
                  { l: "Natrium", v: `${report.summary.avgNatrium} mg` },
                  { l: "Zinc", v: `${report.summary.avgZinc} mg` },
                  { l: "Vit A", v: `${report.summary.avgVitA} mcg` },
                  { l: "Vit B1", v: `${report.summary.avgVitB1} mg` },
                  { l: "Vit B2", v: `${report.summary.avgVitB2} mg` },
                  { l: "Vit B3", v: `${report.summary.avgVitB3} mg` },
                  { l: "Vit C", v: `${report.summary.avgVitC} mg` },
                ].map((m) => (
                  <div key={m.l} className="rounded-lg bg-[#f7f8f5] border border-[#eef1ec] py-1.5 px-1">
                    <div className="text-[9px] font-sans text-[#52635b]">{m.l}</div>
                    <div className="font-bold text-[#14211b] text-[10.5px]">{m.v}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Section 1: Rekap per Kelompok Porsi */}
            {report.byTargetGroup.length > 0 && (
              <section className="page-break-avoid">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 mb-1.5">
                  1. Rekapitulasi Kandungan Gizi Rata-rata per Kelompok Porsi
                </h4>
                <div className="overflow-x-auto print-overflow-visible">
                  <table className="w-full text-[11px] border border-[#dfe5de]">
                    <thead className="bg-[#f1f4ee] text-[#14211b]">
                      <tr>
                        <th className="py-1.5 px-2 text-left">Kelompok Porsi</th>
                        <th className="py-1.5 px-1.5 text-right">Menu</th>
                        <th className="py-1.5 px-1.5 text-right">Porsi</th>
                        <th className="py-1.5 px-1.5 text-right">Energi</th>
                        <th className="py-1.5 px-1.5 text-right">Prot</th>
                        <th className="py-1.5 px-1.5 text-right">Lemak</th>
                        <th className="py-1.5 px-1.5 text-right">Karbo</th>
                        <th className="py-1.5 px-1.5 text-right">Serat</th>
                        <th className="py-1.5 px-1.5 text-right">Ca / Fe</th>
                        <th className="py-1.5 px-1.5 text-right">Vit A / C</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef1ec] font-num">
                      {report.byTargetGroup.map((g) => (
                        <tr key={g.groupName}>
                          <td className="py-1.5 px-2 font-sans font-semibold text-[#14211b]">{g.groupName}</td>
                          <td className="py-1.5 px-1.5 text-right">{g.logsCount}</td>
                          <td className="py-1.5 px-1.5 text-right font-bold">{g.portionsActual.toLocaleString("id-ID")}</td>
                          <td className="py-1.5 px-1.5 text-right font-bold">{g.avgEnergi}</td>
                          <td className="py-1.5 px-1.5 text-right">{g.avgProtein}g</td>
                          <td className="py-1.5 px-1.5 text-right">{g.avgLemak}g</td>
                          <td className="py-1.5 px-1.5 text-right">{g.avgKarbo}g</td>
                          <td className="py-1.5 px-1.5 text-right">{g.avgSerat}g</td>
                          <td className="py-1.5 px-1.5 text-right">{g.avgKalsium}/{g.avgBesi}</td>
                          <td className="py-1.5 px-1.5 text-right">{g.avgVitA}/{g.avgVitC}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Section 2: Daftar Ringkasan Menu Periode Ini (Mengisi Halaman 1 secara proporsional & menjadi Daftar Isi Handbook) */}
            {report.logs.length > 0 && (
              <section>
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900 mb-1.5">
                  2. Daftar Ringkasan Sajian Menu ({report.logs.length} Menu)
                </h4>
                <div className="overflow-x-auto print-overflow-visible">
                  <table className="w-full text-[10.5px] border border-[#dfe5de]">
                    <thead className="bg-[#f1f4ee] text-[#14211b]">
                      <tr>
                        <th className="py-1.5 px-1.5 text-center w-7">#</th>
                        <th className="py-1.5 px-2 text-left">Tanggal</th>
                        <th className="py-1.5 px-2 text-left">Varian</th>
                        <th className="py-1.5 px-2 text-left">Nama Menu</th>
                        <th className="py-1.5 px-1.5 text-right">Porsi</th>
                        <th className="py-1.5 px-1.5 text-right">Energi</th>
                        <th className="py-1.5 px-1.5 text-right">Prot</th>
                        <th className="py-1.5 px-1.5 text-right">Lemak</th>
                        <th className="py-1.5 px-1.5 text-right">KH</th>
                        <th className="py-1.5 px-1.5 text-right">Serat</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef1ec] font-num">
                      {report.logs.map((l, idx) => {
                        const isBalita = l.menuTitle.includes("[Porsi Kecil - Balita]");
                        const isKecil = l.menuTitle.includes("[Porsi Kecil]");
                        const shortVar = isBalita ? "Balita" : isKecil ? "PK" : "PB";
                        const cleanTitle = l.menuTitle.replace(/^\[[^\]]+\]\s*/, "");
                        return (
                          <tr key={`idx-${l.id}`}>
                            <td className="py-1 px-1.5 text-center font-bold">{idx + 1}</td>
                            <td className="py-1 px-2 whitespace-nowrap">{l.logDate.slice(0, 10)}</td>
                            <td className="py-1 px-2 font-sans font-semibold">{shortVar}</td>
                            <td className="py-1 px-2 font-sans text-[#14211b]">{cleanTitle}</td>
                            <td className="py-1 px-1.5 text-right">{l.portionsActual.toLocaleString("id-ID")}</td>
                            <td className="py-1 px-1.5 text-right font-bold">{l.snapEnergi}</td>
                            <td className="py-1 px-1.5 text-right">{l.snapProtein}g</td>
                            <td className="py-1 px-1.5 text-right">{l.snapLemak}g</td>
                            <td className="py-1 px-1.5 text-right">{l.snapKarbo}g</td>
                            <td className="py-1 px-1.5 text-right">{l.snapSerat}g</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </div>

          {/* === HALAMAN 2+: HANDBOOK KARTU MENU HARIAN (Mulai bersih di halaman baru saat print PDF) === */}
          <section className={report.logs.length > 0 ? "print-page-break space-y-4" : "space-y-4"}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dfe5de] pb-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-emerald-700" />
                3. Handbook Kartu Menu Harian Dapur ({report.logs.length} Sajian Menu)
              </h4>
              <span className="text-[10.5px] text-[#52635b]">
                {report.sppg.name} • {report.period.startDate} s.d. {report.period.endDate}
              </span>
            </div>

            {report.logs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#dfe5de] py-10 text-center text-xs text-[#52635b]">
                Tidak ada catatan produksi menu pada periode yang dipilih.
              </div>
            ) : (
              <div className="space-y-4">
                {report.logs.map((l, idx) => {
                  const isBalita = l.menuTitle.includes("[Porsi Kecil - Balita]");
                  const isKecil = l.menuTitle.includes("[Porsi Kecil]");
                  const cleanTitle = l.menuTitle.replace(/^\[[^\]]+\]\s*/, "");
                  const variantBadge = isBalita
                    ? "Porsi Kecil — Khusus Balita / B3"
                    : isKecil
                    ? "Porsi Kecil (PK)"
                    : l.menuTitle.includes("[Porsi Besar]")
                    ? "Porsi Besar (PB)"
                    : l.targetGroup.name;

                  return (
                    <div
                      key={l.id}
                      className="print-card rounded-2xl border border-[#cfd8cf] bg-white overflow-hidden"
                    >
                      {/* Menu Card Header */}
                      <div className="bg-[#f1f5f1] border-b border-[#dfe5de] px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                          <span className="inline-flex items-center justify-center rounded-md bg-[#0f5132] text-white font-num font-bold text-[10px] px-1.5 py-0.5">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-extrabold text-[#14211b]">
                            {formatDateId(l.logDate)}
                          </span>
                          <span className="text-[11px] text-[#52635b]">• {l.kitchen.name}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[10.5px]">
                          <span
                            className={`rounded-full px-2 py-0.5 font-bold ${
                              isBalita
                                ? "bg-sky-100 text-sky-900 border border-sky-200"
                                : "bg-emerald-100 text-emerald-900 border border-emerald-200"
                            }`}
                          >
                            {variantBadge}
                          </span>
                          <span className="font-num font-bold text-[#14211b]">
                            {l.portionsActual.toLocaleString("id-ID")} porsi
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const dateKey = l.logDate.slice(0, 10);
                              const sameDayLogs = report.logs.filter(
                                (item) =>
                                  item.logDate.slice(0, 10) === dateKey &&
                                  item.kitchen.name === l.kitchen.name
                              );
                              handleCopyWa(sameDayLogs.length > 0 ? sameDayLogs : [l], `DAY-${dateKey}`);
                            }}
                            title="Salin nilai gizi hari ini (PB, PK, Balita) untuk WhatsApp"
                            className="no-print inline-flex items-center gap-1 rounded-lg border border-[#25D366]/60 bg-[#ebfdf2] hover:bg-[#d8f9e5] px-2 py-0.5 text-[10.5px] font-bold text-[#116434] cursor-pointer"
                          >
                            {waCopiedKey === `DAY-${l.logDate.slice(0, 10)}` ? (
                              <>
                                <Check className="h-3 w-3 text-[#15803d]" /> Tersalin
                              </>
                            ) : (
                              <>
                                <MessageCircle className="h-3 w-3 text-[#16a34a]" /> Salin WA
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="print-compact-pad p-3.5 sm:p-4 space-y-3">
                        {/* Top Row: Photo + Menu Title, Description & Special Notes */}
                        <div
                          className={
                            l.photoUrl
                              ? "print-menu-top grid grid-cols-1 sm:grid-cols-12 gap-3 items-start"
                              : "print-menu-top-nophoto grid grid-cols-1 sm:grid-cols-12 gap-3 items-start"
                          }
                        >
                          {l.photoUrl ? (
                            <div className="sm:col-span-4">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={l.photoUrl}
                                alt={cleanTitle}
                                className="print-menu-photo w-full h-40 sm:h-36 object-cover rounded-xl border border-[#dfe5de]"
                              />
                            </div>
                          ) : (
                            <div className="no-print sm:col-span-3 rounded-xl border border-dashed border-[#cbd5cb] bg-[#f9faf8] h-24 flex flex-col items-center justify-center text-center p-2 text-[10px] text-[#52635b]">
                              <Camera className="h-4 w-4 text-[#8ea096] mb-1" />
                              Belum ada foto menu
                            </div>
                          )}

                          <div className={l.photoUrl ? "sm:col-span-8 space-y-1.5" : "sm:col-span-9 space-y-1.5"}>
                            <div>
                              <div className="text-[9.5px] font-bold uppercase tracking-wider text-emerald-800">
                                Nama &amp; Deskripsi Menu
                              </div>
                              <h5 className="text-sm font-extrabold text-[#14211b] mt-0.5 leading-snug">
                                {cleanTitle}
                              </h5>
                              <p className="text-[11px] text-[#3b4c43] mt-0.5 leading-relaxed">
                                {l.menuDescription ||
                                  (l.items.length > 0
                                    ? `Komposisi sajian terdiri dari ${l.items
                                        .slice(0, 6)
                                        .map((it) => it.foodNameSnap)
                                        .join(", ")}${l.items.length > 6 ? `, dan ${l.items.length - 6} bahan pelengkap lainnya` : ""}.`
                                    : "Menu harian produksi dapur SPPG.")}
                              </p>
                            </div>

                            {l.specialNotes && (
                              <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[10.5px] text-amber-950 flex items-start gap-1.5">
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" />
                                <div>
                                  <strong>Catatan Khusus (Alergi / Balita):</strong> {l.specialNotes}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Complete Nutrition Box (selalu 7 kolom × 2 baris saat print PDF!) */}
                        <div>
                          <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#52635b] mb-1">
                            Informasi Nilai Gizi per Porsi (Kandungan Gizi Aktual)
                          </div>
                          <div className="print-grid-7 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5 text-center font-num text-[10.5px]">
                            {[
                              { k: "Energi", v: `${l.snapEnergi} kkal`, hi: true },
                              { k: "Protein", v: `${l.snapProtein} g`, hi: true },
                              { k: "Lemak", v: `${l.snapLemak} g` },
                              { k: "Karbo", v: `${l.snapKarbo} g` },
                              { k: "Serat", v: `${l.snapSerat} g` },
                              { k: "Kalsium", v: `${l.snapKalsium} mg` },
                              { k: "Zat Besi", v: `${l.snapBesi} mg` },
                              { k: "Natrium", v: `${l.snapNatrium} mg` },
                              { k: "Zinc", v: `${l.snapZinc} mg` },
                              { k: "Vit A", v: `${l.snapVitA} mcg` },
                              { k: "Vit B1", v: `${l.snapVitB1} mg` },
                              { k: "Vit B2", v: `${l.snapVitB2} mg` },
                              { k: "Vit B3", v: `${l.snapVitB3} mg` },
                              { k: "Vit C", v: `${l.snapVitC} mg` },
                            ].map((n) => (
                              <div
                                key={n.k}
                                className={`rounded-lg border px-1 py-1 ${
                                  n.hi
                                    ? "bg-emerald-50/70 border-emerald-200"
                                    : "bg-[#f8faf8] border-[#e6ece6]"
                                }`}
                              >
                                <div className="text-[8.5px] font-sans text-[#52635b]">{n.k}</div>
                                <div className="font-bold text-[#14211b] text-[10px]">{n.v}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Ingredient & Grammage Table */}
                        {l.items.length > 0 && (
                          <div>
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#52635b] mb-1">
                              Daftar Bahan &amp; Gramasi per Porsi ({l.items.length} bahan)
                            </div>
                            <div className="overflow-x-auto print-overflow-visible">
                              <table className="w-full text-[10px] border border-[#dfe5de]">
                                <thead className="bg-[#f7f8f5] text-[#14211b]">
                                  <tr>
                                    <th className="py-1 px-2 text-left">Bahan Pangan (TKPI/DKBM)</th>
                                    <th className="py-1 px-1.5 text-right">Berat</th>
                                    <th className="py-1 px-1.5 text-right">BDD</th>
                                    <th className="py-1 px-1.5 text-right">Energi</th>
                                    <th className="py-1 px-1.5 text-right">Prot</th>
                                    <th className="py-1 px-1.5 text-right">Lemak</th>
                                    <th className="py-1 px-1.5 text-right">Karbo</th>
                                    <th className="py-1 px-1.5 text-right">Serat</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#eef1ec] font-num">
                                  {l.items.map((it) => (
                                    <tr key={it.id}>
                                      <td className="py-1 px-2 font-sans text-[#14211b] font-medium">
                                        {it.foodNameSnap}
                                      </td>
                                      <td className="py-1 px-1.5 text-right whitespace-nowrap">
                                        {it.urtUnitName ? `${it.quantity} ${it.urtUnitName}` : `${it.quantity}g`}
                                      </td>
                                      <td className="py-1 px-1.5 text-right whitespace-nowrap">{it.effectiveGrams}g</td>
                                      <td className="py-1 px-1.5 text-right font-semibold">{it.energi}</td>
                                      <td className="py-1 px-1.5 text-right">{it.protein}g</td>
                                      <td className="py-1 px-1.5 text-right">{it.lemak}g</td>
                                      <td className="py-1 px-1.5 text-right">{it.karbohidrat}g</td>
                                      <td className="py-1 px-1.5 text-right">{it.serat}g</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Signature Block */}
          <footer className="page-break-avoid print-sig-grid pt-5 border-t border-[#dfe5de] grid grid-cols-2 gap-6 sm:gap-8 text-center text-xs">
            <div>
              <div className="text-[#52635b]">Disusun &amp; Diverifikasi Oleh,</div>
              <div className="font-bold text-[#14211b] mt-0.5">Ahli Gizi Penanggung Jawab</div>
              <div className="h-14" />
              <div className="font-bold underline text-[#14211b]">{report.sppg.nutritionistName}</div>
              <div className="text-[10.5px] text-[#52635b]">{report.sppg.name}</div>
            </div>
            <div>
              <div className="text-[#52635b]">Mengetahui &amp; Mengesahkan,</div>
              <div className="font-bold text-[#14211b] mt-0.5">Kepala Satuan Pelayanan Pemenuhan Gizi</div>
              <div className="h-14" />
              <div className="font-bold underline text-[#14211b]">{report.sppg.headName}</div>
              <div className="text-[10.5px] text-[#52635b]">{report.sppg.name}</div>
            </div>
          </footer>

          <div className="text-[9.5px] text-[#52635b] flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#eef1ec]">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3 text-emerald-700" /> Dihasilkan otomatis oleh AppGizi SPPG (Handbook Gizi Resmi)
            </span>
            <span className="font-num">Dicetak: {new Date(report.generatedAt).toLocaleString("id-ID")}</span>
          </div>
        </article>
      )}
    </AppShell>
  );
}
