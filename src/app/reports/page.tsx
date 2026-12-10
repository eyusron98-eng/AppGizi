"use client";

import React, { useEffect, useState } from "react";
import { Printer, FileSpreadsheet, CheckCircle2, FileText } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge } from "@/components/StatusBadge";
import { COMPLIANCE_LABELS, MEAL_TIME_SHORT_LABELS } from "@/lib/constants";

interface SppgOption {
  id: string;
  code: string;
  name: string;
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
    compliantCount: number;
    complianceRate: number;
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
    avgVitC: number;
    avgPctAkgEnergi: number;
    avgPctAkgProtein: number;
    avgPctAkgLemak: number;
    avgPctAkgKarbo: number;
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
    avgPctEnergi: number;
    avgPctProtein: number;
    complianceRate: number;
  }[];
  byTargetGroup: {
    groupName: string;
    logsCount: number;
    portionsActual: number;
    avgEnergi: number;
    targetEnergi: number;
    avgPctEnergi: number;
    avgProtein: number;
    targetProtein: number;
    avgPctProtein: number;
    avgSerat: number;
    avgBesi: number;
    avgKalsium: number;
  }[];
  logs: {
    id: string;
    logDate: string;
    mealTime: string;
    menuTitle: string;
    portionsActual: number;
    status: string;
    snapEnergi: number;
    snapProtein: number;
    snapLemak: number;
    snapKarbo: number;
    snapSerat: number;
    snapBesi: number;
    snapKalsium: number;
    pctAkgEnergi: number;
    pctAkgProtein: number;
    complianceStatus: string;
    kitchen: { name: string };
    targetGroup: { name: string };
  }[];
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
      title="Laporan Periodik SPPG"
      subtitle="Rekapitulasi gizi harian, mingguan, dan bulanan per SPPG siap cetak (PDF) & export Excel (.xlsx)"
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
            <Printer className="h-4 w-4" /> Cetak / Simpan PDF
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

      {/* Printable Official A4 Report Document */}
      {loading || !report ? (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-12 text-center text-sm text-[#52635b]">
          Menyusun laporan periodik SPPG...
        </div>
      ) : (
        <article className="print-container bg-white rounded-2xl border border-[#dfe5de] shadow-xs p-6 sm:p-10 space-y-7 max-w-5xl mx-auto">
          {/* Kop Surat SPPG */}
          <header className="border-b-2 border-[#0f5132] pb-5 flex items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              <img src="/icon.svg" alt="Logo" className="h-14 w-14 rounded-xl shrink-0" />
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-emerald-800">
                  Satuan Pelayanan Pemenuhan Gizi (SPPG)
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-[#14211b] mt-0.5">
                  {report.sppg.name}
                </h2>
                <p className="text-xs text-[#52635b] mt-0.5">{report.sppg.address}</p>
                {report.sppg.letterheadNote && (
                  <p className="text-[11px] text-[#52635b] italic mt-0.5">{report.sppg.letterheadNote}</p>
                )}
              </div>
            </div>
            <div className="text-right text-xs font-num shrink-0">
              <div className="font-bold text-[#14211b]">{report.sppg.code}</div>
              <div className="text-[#52635b] mt-1">Periode Laporan:</div>
              <div className="font-semibold text-emerald-900">
                {report.period.startDate} s.d. {report.period.endDate}
              </div>
            </div>
          </header>

          {/* Report Title */}
          <div className="text-center">
            <h3 className="text-base sm:text-lg font-extrabold uppercase tracking-wide text-[#14211b]">
              Laporan Periodik Pemenuhan &amp; Pengawasan Gizi
            </h3>
            <p className="text-xs text-[#52635b] mt-1">
              Acuan: TKPI Kemenkes RI, DKBM, &amp; AKG Permenkes No. 28 Tahun 2019 •{" "}
              {report.period.onlyVerified ? "Hanya Data Terverifikasi Ahli Gizi" : "Seluruh Catatan Produksi"}
            </p>
          </div>

          {/* Executive Summary Grid */}
          <section className="page-break-avoid grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
              <div className="text-[11px] text-[#52635b]">Total Porsi Tersaji</div>
              <div className="text-xl font-extrabold font-num text-[#14211b] mt-1">
                {report.summary.totalPortionsActual.toLocaleString("id-ID")}
              </div>
              <div className="text-[11px] text-[#52635b] font-num">
                Rencana: {report.summary.totalPortionsPlanned.toLocaleString("id-ID")}
              </div>
            </div>

            <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
              <div className="text-[11px] text-[#52635b]">Kepatuhan Standar AKG</div>
              <div className="text-xl font-extrabold font-num text-emerald-800 mt-1">
                {report.summary.complianceRate}%
              </div>
              <div className="text-[11px] text-[#52635b] font-num">
                {report.summary.compliantCount} / {report.summary.totalLogs} log memenuhi
              </div>
            </div>

            <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
              <div className="text-[11px] text-[#52635b]">Rata-rata Energi / Porsi</div>
              <div className="text-xl font-extrabold font-num text-[#14211b] mt-1">
                {report.summary.avgEnergi} <span className="text-xs font-normal">kkal</span>
              </div>
              <div className="text-[11px] text-emerald-800 font-num font-semibold">
                {report.summary.avgPctAkgEnergi}% dari target waktu makan
              </div>
            </div>

            <div className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3.5">
              <div className="text-[11px] text-[#52635b]">Rata-rata Protein / Porsi</div>
              <div className="text-xl font-extrabold font-num text-[#14211b] mt-1">
                {report.summary.avgProtein} <span className="text-xs font-normal">g</span>
              </div>
              <div className="text-[11px] text-emerald-800 font-num font-semibold">
                {report.summary.avgPctAkgProtein}% dari target waktu makan
              </div>
            </div>
          </section>

          {/* Macro & Micro Average Strip */}
          <section className="page-break-avoid rounded-xl border border-[#dfe5de] p-4">
            <div className="text-xs font-bold text-[#14211b] mb-2.5 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 text-emerald-700" /> Profil Rata-rata Zat Gizi Makro &amp; Mikronutrien Kunci per Porsi
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center font-num text-xs">
              {[
                { l: "Lemak", v: `${report.summary.avgLemak} g` },
                { l: "Karbohidrat", v: `${report.summary.avgKarbo} g` },
                { l: "Serat", v: `${report.summary.avgSerat} g` },
                { l: "Zat Besi (Fe)", v: `${report.summary.avgBesi} mg` },
                { l: "Kalsium (Ca)", v: `${report.summary.avgKalsium} mg` },
                { l: "Vit A / Vit C", v: `${report.summary.avgVitA} / ${report.summary.avgVitC}` },
              ].map((m) => (
                <div key={m.l} className="rounded-lg bg-[#f7f8f5] py-2 px-1">
                  <div className="text-[10px] font-sans text-[#52635b]">{m.l}</div>
                  <div className="font-bold text-[#14211b] mt-0.5">{m.v}</div>
                </div>
              ))}
            </div>
          </section>

          {/* Table 1: Rekap per Dapur */}
          <section className="page-break-avoid">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
              1. Rekapitulasi per Dapur Produksi
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-[#dfe5de]">
                <thead className="bg-[#f1f4ee] text-[#14211b]">
                  <tr>
                    <th className="py-2 px-3 text-left">Dapur</th>
                    <th className="py-2 px-2 text-left">PIC Dapur</th>
                    <th className="py-2 px-2 text-right">Log</th>
                    <th className="py-2 px-2 text-right">Total Porsi</th>
                    <th className="py-2 px-2 text-right">Avg Energi</th>
                    <th className="py-2 px-2 text-right">% AKG E / P</th>
                    <th className="py-2 px-3 text-right">Kepatuhan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec] font-num">
                  {report.byKitchen.map((k) => (
                    <tr key={k.kitchenId}>
                      <td className="py-2 px-3 font-sans font-semibold text-[#14211b]">
                        {k.name} <span className="text-[10px] text-[#52635b]">({k.code})</span>
                      </td>
                      <td className="py-2 px-2 font-sans">{k.picName}</td>
                      <td className="py-2 px-2 text-right">{k.logsCount}</td>
                      <td className="py-2 px-2 text-right font-bold">{k.portionsActual.toLocaleString("id-ID")}</td>
                      <td className="py-2 px-2 text-right">{k.avgEnergi} kkal</td>
                      <td className="py-2 px-2 text-right">{k.avgPctEnergi}% / {k.avgPctProtein}%</td>
                      <td className="py-2 px-3 text-right font-bold text-emerald-800">{k.complianceRate}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Table 2: Rekap per Kelompok Sasaran MBG */}
          <section className="page-break-avoid">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
              2. Rekapitulasi Kecukupan Gizi per Kelompok Sasaran MBG
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border border-[#dfe5de]">
                <thead className="bg-[#f1f4ee] text-[#14211b]">
                  <tr>
                    <th className="py-2 px-3 text-left">Kelompok Sasaran</th>
                    <th className="py-2 px-2 text-right">Total Porsi</th>
                    <th className="py-2 px-2 text-right">Energi / Target</th>
                    <th className="py-2 px-2 text-right">Protein / Target</th>
                    <th className="py-2 px-2 text-right">Serat</th>
                    <th className="py-2 px-2 text-right">Fe (mg)</th>
                    <th className="py-2 px-3 text-right">Kalsium (mg)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec] font-num">
                  {report.byTargetGroup.map((g) => (
                    <tr key={g.groupName}>
                      <td className="py-2 px-3 font-sans font-semibold text-[#14211b]">{g.groupName}</td>
                      <td className="py-2 px-2 text-right font-bold">{g.portionsActual.toLocaleString("id-ID")}</td>
                      <td className="py-2 px-2 text-right">
                        {g.avgEnergi} / {g.targetEnergi} kkal ({g.avgPctEnergi}%)
                      </td>
                      <td className="py-2 px-2 text-right">
                        {g.avgProtein} / {g.targetProtein} g ({g.avgPctProtein}%)
                      </td>
                      <td className="py-2 px-2 text-right">{g.avgSerat} g</td>
                      <td className="py-2 px-2 text-right">{g.avgBesi}</td>
                      <td className="py-2 px-3 text-right">{g.avgKalsium}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Table 3: Detail Log Harian */}
          <section>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 mb-2">
              3. Rincian Log Produksi &amp; Kandungan Gizi Harian ({report.logs.length} Catatan)
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border border-[#dfe5de]">
                <thead className="bg-[#f1f4ee] text-[#14211b]">
                  <tr>
                    <th className="py-2 px-2 text-left">Tanggal</th>
                    <th className="py-2 px-2 text-left">Dapur &amp; Sasaran</th>
                    <th className="py-2 px-2 text-right">Porsi</th>
                    <th className="py-2 px-2 text-right">E (kkal)</th>
                    <th className="py-2 px-2 text-right">P (g)</th>
                    <th className="py-2 px-2 text-right">L (g)</th>
                    <th className="py-2 px-2 text-right">KH (g)</th>
                    <th className="py-2 px-2 text-right">Fe</th>
                    <th className="py-2 px-2 text-right">% AKG E/P</th>
                    <th className="py-2 px-2 text-left">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec] font-num">
                  {report.logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-1.5 px-2 whitespace-nowrap">
                        {l.logDate.slice(0, 10)}
                        <div className="text-[10px] font-sans text-[#52635b]">
                          {MEAL_TIME_SHORT_LABELS[l.mealTime]}
                        </div>
                      </td>
                      <td className="py-1.5 px-2 font-sans">
                        <div className="font-semibold text-[#14211b]">
                          {l.kitchen.name} — {l.targetGroup.name}
                        </div>
                        <div className="text-[10px] text-[#52635b] line-clamp-1">{l.menuTitle}</div>
                      </td>
                      <td className="py-1.5 px-2 text-right font-semibold">{l.portionsActual}</td>
                      <td className="py-1.5 px-2 text-right font-bold">{l.snapEnergi}</td>
                      <td className="py-1.5 px-2 text-right">{l.snapProtein}</td>
                      <td className="py-1.5 px-2 text-right">{l.snapLemak}</td>
                      <td className="py-1.5 px-2 text-right">{l.snapKarbo}</td>
                      <td className="py-1.5 px-2 text-right">{l.snapBesi}</td>
                      <td className="py-1.5 px-2 text-right">
                        {l.pctAkgEnergi}% / {l.pctAkgProtein}%
                      </td>
                      <td className="py-1.5 px-2 font-sans">
                        <span className="no-print">
                          <ComplianceBadge status={l.complianceStatus} />
                        </span>
                        <span className="hidden print-only font-semibold">
                          {COMPLIANCE_LABELS[l.complianceStatus]}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {report.logs.length === 0 && (
                    <tr>
                      <td colSpan={10} className="py-6 text-center font-sans text-[#52635b]">
                        Tidak ada catatan produksi pada periode yang dipilih.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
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
              <CheckCircle2 className="h-3 w-3 text-emerald-700" /> Dihasilkan otomatis oleh AppGizi SPPG (Snapshot Audit-Ready)
            </span>
            <span className="font-num">Dicetak: {new Date(report.generatedAt).toLocaleString("id-ID")}</span>
          </div>
        </article>
      )}
    </AppShell>
  );
}
