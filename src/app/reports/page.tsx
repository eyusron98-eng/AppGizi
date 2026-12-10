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
} from "lucide-react";
import { AppShell } from "@/components/AppShell";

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
      {/* Report Controls (hidden when printing) */}
      <div className="no-print bg-white rounded-2xl border border-[#dfe5de] p-4 mb-6 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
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

          <div className="lg:col-span-3">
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

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Dari Tanggal</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => {
                setPeriodPreset("KUSTOM");
                setStartDate(e.target.value);
              }}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Sampai Tanggal</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => {
                setPeriodPreset("KUSTOM");
                setEndDate(e.target.value);
              }}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
            />
          </div>

          <div className="lg:col-span-1 flex items-center justify-end">
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14211b] cursor-pointer">
              <input
                type="checkbox"
                checked={onlyVerified}
                onChange={(e) => setOnlyVerified(e.target.checked)}
                className="rounded border-emerald-700 accent-emerald-800"
              />
              Verified
            </label>
          </div>
        </div>
      </div>

      {/* Printable Official A4 Handbook Report Document */}
      {loading || !report ? (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-12 text-center text-sm text-[#52635b]">
          Menyusun handbook laporan gizi SPPG...
        </div>
      ) : (
        <article className="print-container bg-white rounded-2xl border border-[#dfe5de] shadow-xs p-6 sm:p-10 space-y-7 max-w-5xl mx-auto">
          {/* Official MBG / BGN Kop Surat (sesuai format laporan keuangan MBG) */}
          <header className="border-b-[3px] border-black pb-1">
            <div className="border-b border-black pb-4 flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-bgn.png"
                alt="Logo Badan Gizi Nasional"
                className="h-20 w-20 sm:h-24 sm:w-24 object-contain shrink-0"
              />
              <div className="flex-1 text-center px-2">
                <div className="text-xs sm:text-sm font-bold uppercase tracking-wider text-black">
                  {report.sppg.letterheadNote || "SATUAN PELAYANAN PEMENUHAN GIZI"}
                </div>
                <h2 className="text-lg sm:text-2xl font-extrabold uppercase tracking-tight text-black mt-0.5 leading-tight">
                  {report.sppg.name}
                </h2>
                <p className="text-[11px] sm:text-xs text-gray-800 mt-1 leading-snug max-w-2xl mx-auto">
                  {report.sppg.address}
                </p>
                {(report.sppg.phone || report.sppg.email) && (
                  <p className="text-[11px] text-gray-700 mt-0.5 font-num">
                    {report.sppg.phone ? `Telp. ${report.sppg.phone}` : ""}
                    {report.sppg.phone && report.sppg.email ? "  •  " : ""}
                    {report.sppg.email ? `Email: ${report.sppg.email}` : ""}
                  </p>
                )}
              </div>
              <div className="w-20 sm:w-24 shrink-0 hidden sm:block" aria-hidden="true" />
            </div>
          </header>

          {/* Handbook Title */}
          <div className="text-center space-y-1">
            <h3 className="text-base sm:text-lg font-extrabold uppercase tracking-wide text-[#14211b]">
              Handbook Menu &amp; Laporan Kandungan Gizi Dapur
            </h3>
            <p className="text-xs font-semibold text-emerald-900 font-num">
              Periode: {report.period.startDate} s.d. {report.period.endDate} •{" "}
              {report.period.onlyVerified ? "Data Terverifikasi Ahli Gizi" : "Seluruh Catatan Produksi"}
            </p>
            <p className="text-[11px] text-[#52635b]">
              Referensi Nilai Gizi: TKPI 2017 &amp; 2019 Kemenkes RI, DKBM Indonesia, dan Label ING Kemasan
            </p>
          </div>

          {/* Section 1: Ringkasan Produksi & Rata-rata Gizi Lengkap (Tanpa Target) */}
          <section className="page-break-avoid space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
                <div className="text-[11px] text-[#52635b]">Total Menu Tercatat</div>
                <div className="text-xl font-extrabold font-num text-[#14211b] mt-0.5">
                  {report.summary.totalLogs} <span className="text-xs font-normal">menu</span>
                </div>
                <div className="text-[10px] text-[#52635b] font-num">
                  Terverifikasi: {report.summary.verifiedLogs} menu
                </div>
              </div>
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
                <div className="text-[11px] text-[#52635b]">Total Porsi Tersaji</div>
                <div className="text-xl font-extrabold font-num text-emerald-900 mt-0.5">
                  {report.summary.totalPortionsActual.toLocaleString("id-ID")}
                </div>
                <div className="text-[10px] text-[#52635b] font-num">
                  Rencana: {report.summary.totalPortionsPlanned.toLocaleString("id-ID")} porsi
                </div>
              </div>
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
                <div className="text-[11px] text-[#52635b]">Rata-rata Energi / Porsi</div>
                <div className="text-xl font-extrabold font-num text-[#14211b] mt-0.5">
                  {report.summary.avgEnergi} <span className="text-xs font-normal">kkal</span>
                </div>
                <div className="text-[10px] text-[#52635b] font-num">
                  Protein {report.summary.avgProtein} g • Lemak {report.summary.avgLemak} g
                </div>
              </div>
              <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
                <div className="text-[11px] text-[#52635b]">Rata-rata Karbo &amp; Serat</div>
                <div className="text-xl font-extrabold font-num text-[#14211b] mt-0.5">
                  {report.summary.avgKarbo} <span className="text-xs font-normal">g KH</span>
                </div>
                <div className="text-[10px] text-[#52635b] font-num">
                  Serat: {report.summary.avgSerat} g / porsi
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-[#dfe5de] p-4">
              <div className="text-xs font-bold text-[#14211b] mb-2.5 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-emerald-700" /> Profil Rata-rata Zat Gizi Lengkap per Porsi (Makro, Serat, Mineral &amp; Vitamin)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-center font-num text-xs">
                {[
                  { l: "Energi", v: `${report.summary.avgEnergi} kkal` },
                  { l: "Protein", v: `${report.summary.avgProtein} g` },
                  { l: "Lemak", v: `${report.summary.avgLemak} g` },
                  { l: "Karbohidrat", v: `${report.summary.avgKarbo} g` },
                  { l: "Serat", v: `${report.summary.avgSerat} g` },
                  { l: "Kalsium (Ca)", v: `${report.summary.avgKalsium} mg` },
                  { l: "Zat Besi (Fe)", v: `${report.summary.avgBesi} mg` },
                  { l: "Natrium (Na)", v: `${report.summary.avgNatrium} mg` },
                  { l: "Zinc (Zn)", v: `${report.summary.avgZinc} mg` },
                  { l: "Vitamin A", v: `${report.summary.avgVitA} mcg` },
                  { l: "Vitamin B1", v: `${report.summary.avgVitB1} mg` },
                  { l: "Vitamin B2", v: `${report.summary.avgVitB2} mg` },
                  { l: "Vitamin B3", v: `${report.summary.avgVitB3} mg` },
                  { l: "Vitamin C", v: `${report.summary.avgVitC} mg` },
                ].map((m) => (
                  <div key={m.l} className="rounded-lg bg-[#f7f8f5] border border-[#eef1ec] py-2 px-1">
                    <div className="text-[10px] font-sans text-[#52635b]">{m.l}</div>
                    <div className="font-bold text-[#14211b] mt-0.5">{m.v}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Section 2: Rekap per Kelompok Porsi (Porsi Besar / Porsi Kecil — Tanpa Target) */}
          {report.byTargetGroup.length > 0 && (
            <section className="page-break-avoid">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
                1. Rekapitulasi Kandungan Gizi Rata-rata per Kelompok Porsi
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px] border border-[#dfe5de]">
                  <thead className="bg-[#f1f4ee] text-[#14211b]">
                    <tr>
                      <th className="py-2 px-2.5 text-left">Kelompok Porsi</th>
                      <th className="py-2 px-2 text-right">Menu</th>
                      <th className="py-2 px-2 text-right">Total Porsi</th>
                      <th className="py-2 px-2 text-right">Energi</th>
                      <th className="py-2 px-2 text-right">Prot</th>
                      <th className="py-2 px-2 text-right">Lemak</th>
                      <th className="py-2 px-2 text-right">Karbo</th>
                      <th className="py-2 px-2 text-right">Serat</th>
                      <th className="py-2 px-2 text-right">Ca / Fe</th>
                      <th className="py-2 px-2 text-right">Vit A / C</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef1ec] font-num">
                    {report.byTargetGroup.map((g) => (
                      <tr key={g.groupName}>
                        <td className="py-2 px-2.5 font-sans font-semibold text-[#14211b]">{g.groupName}</td>
                        <td className="py-2 px-2 text-right">{g.logsCount}</td>
                        <td className="py-2 px-2 text-right font-bold">{g.portionsActual.toLocaleString("id-ID")}</td>
                        <td className="py-2 px-2 text-right font-bold">{g.avgEnergi} kkal</td>
                        <td className="py-2 px-2 text-right">{g.avgProtein} g</td>
                        <td className="py-2 px-2 text-right">{g.avgLemak} g</td>
                        <td className="py-2 px-2 text-right">{g.avgKarbo} g</td>
                        <td className="py-2 px-2 text-right">{g.avgSerat} g</td>
                        <td className="py-2 px-2 text-right">{g.avgKalsium} / {g.avgBesi} mg</td>
                        <td className="py-2 px-2 text-right">{g.avgVitA} / {g.avgVitC}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* Section 3: Handbook Menu Harian (Kartu Menu: Foto, Deskripsi, Nilai Gizi Lengkap & Daftar Bahan) */}
          <section className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#dfe5de] pb-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                <BookOpen className="h-4 w-4 text-emerald-700" />
                2. Handbook Menu Harian Dapur ({report.logs.length} Sajian Menu)
              </h4>
              <span className="text-[11px] text-[#52635b]">
                Disusun kronologis berdasarkan tanggal produksi
              </span>
            </div>

            {report.logs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#dfe5de] py-10 text-center text-xs text-[#52635b]">
                Tidak ada catatan produksi menu pada periode yang dipilih.
              </div>
            ) : (
              <div className="space-y-5">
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
                      className="page-break-avoid rounded-2xl border border-[#cfd8cf] bg-white overflow-hidden"
                    >
                      {/* Menu Card Header */}
                      <div className="bg-[#f1f5f1] border-b border-[#dfe5de] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center justify-center rounded-md bg-[#0f5132] text-white font-num font-bold text-[11px] px-2 py-0.5">
                            #{idx + 1}
                          </span>
                          <span className="text-xs font-extrabold text-[#14211b]">
                            {formatDateId(l.logDate)}
                          </span>
                          <span className="text-xs text-[#52635b]">• {l.kitchen.name}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px]">
                          <span
                            className={`rounded-full px-2.5 py-0.5 font-bold ${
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
                        </div>
                      </div>

                      <div className="p-4 space-y-4">
                        {/* Top Row: Photo + Menu Title, Description & Special Notes */}
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                          {l.photoUrl ? (
                            <div className="sm:col-span-4">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={l.photoUrl}
                                alt={cleanTitle}
                                className="w-full h-40 object-cover rounded-xl border border-[#dfe5de]"
                              />
                            </div>
                          ) : (
                            <div className="no-print sm:col-span-3 rounded-xl border border-dashed border-[#cbd5cb] bg-[#f9faf8] h-28 flex flex-col items-center justify-center text-center p-2 text-[10px] text-[#52635b]">
                              <Camera className="h-4 w-4 text-[#8ea096] mb-1" />
                              Belum ada foto menu
                            </div>
                          )}

                          <div className={l.photoUrl ? "sm:col-span-8 space-y-2" : "sm:col-span-9 print:col-span-12 space-y-2"}>
                            <div>
                              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
                                Nama &amp; Deskripsi Menu
                              </div>
                              <h5 className="text-sm sm:text-base font-extrabold text-[#14211b] mt-0.5">
                                {cleanTitle}
                              </h5>
                              <p className="text-xs text-[#3b4c43] mt-1 leading-relaxed">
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
                              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-950 flex items-start gap-1.5">
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0 mt-0.5" />
                                <div>
                                  <strong>Catatan Khusus (Alergi / Balita):</strong> {l.specialNotes}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Complete Nutrition Box (Makro, Serat, Mineral & Vitamin — Tanpa Target) */}
                        <div>
                          <div className="text-[10px] font-bold uppercase tracking-wider text-[#52635b] mb-1.5">
                            Informasi Nilai Gizi per Porsi (AKG / Kandungan Gizi Aktual)
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-7 gap-1.5 text-center font-num text-[11px]">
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
                                className={`rounded-lg border px-1.5 py-1.5 ${
                                  n.hi
                                    ? "bg-emerald-50/70 border-emerald-200"
                                    : "bg-[#f8faf8] border-[#e6ece6]"
                                }`}
                              >
                                <div className="text-[9px] font-sans text-[#52635b]">{n.k}</div>
                                <div className="font-bold text-[#14211b]">{n.v}</div>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Ingredient & Grammage Table */}
                        {l.items.length > 0 && (
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#52635b] mb-1.5">
                              Daftar Bahan &amp; Gramasi per Porsi ({l.items.length} bahan)
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-[10.5px] border border-[#dfe5de]">
                                <thead className="bg-[#f7f8f5] text-[#14211b]">
                                  <tr>
                                    <th className="py-1.5 px-2 text-left">Bahan Pangan (TKPI/DKBM)</th>
                                    <th className="py-1.5 px-1.5 text-right">Berat</th>
                                    <th className="py-1.5 px-1.5 text-right">BDD Eff.</th>
                                    <th className="py-1.5 px-1.5 text-right">Energi</th>
                                    <th className="py-1.5 px-1.5 text-right">Prot</th>
                                    <th className="py-1.5 px-1.5 text-right">Lemak</th>
                                    <th className="py-1.5 px-1.5 text-right">Karbo</th>
                                    <th className="py-1.5 px-2 text-right">Serat</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#eef1ec] font-num">
                                  {l.items.map((it) => (
                                    <tr key={it.id}>
                                      <td className="py-1 px-2 font-sans text-[#14211b] font-medium">
                                        {it.foodNameSnap}
                                      </td>
                                      <td className="py-1 px-1.5 text-right whitespace-nowrap">
                                        {it.urtUnitName ? `${it.quantity} ${it.urtUnitName}` : `${it.quantity} g`}
                                      </td>
                                      <td className="py-1 px-1.5 text-right whitespace-nowrap">{it.effectiveGrams} g</td>
                                      <td className="py-1 px-1.5 text-right font-semibold">{it.energi}</td>
                                      <td className="py-1 px-1.5 text-right">{it.protein}g</td>
                                      <td className="py-1 px-1.5 text-right">{it.lemak}g</td>
                                      <td className="py-1 px-1.5 text-right">{it.karbohidrat}g</td>
                                      <td className="py-1 px-2 text-right">{it.serat}g</td>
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
          <footer className="page-break-avoid pt-6 border-t border-[#dfe5de] grid grid-cols-2 gap-8 text-center text-xs">
            <div>
              <div className="text-[#52635b]">Disusun &amp; Diverifikasi Oleh,</div>
              <div className="font-bold text-[#14211b] mt-0.5">Ahli Gizi Penanggung Jawab</div>
              <div className="h-16" />
              <div className="font-bold underline text-[#14211b]">{report.sppg.nutritionistName}</div>
              <div className="text-[11px] text-[#52635b]">{report.sppg.name}</div>
            </div>
            <div>
              <div className="text-[#52635b]">Mengetahui &amp; Mengesahkan,</div>
              <div className="font-bold text-[#14211b] mt-0.5">Kepala Satuan Pelayanan Pemenuhan Gizi</div>
              <div className="h-16" />
              <div className="font-bold underline text-[#14211b]">{report.sppg.headName}</div>
              <div className="text-[11px] text-[#52635b]">{report.sppg.name}</div>
            </div>
          </footer>

          <div className="text-[10px] text-[#52635b] flex items-center justify-between pt-2 border-t border-[#eef1ec]">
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
