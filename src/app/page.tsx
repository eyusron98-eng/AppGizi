"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from "recharts";
import {
  Utensils,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Plus,
  FileSpreadsheet,
  Building2,
  Clock,
  ArrowUpRight,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge } from "@/components/StatusBadge";

interface AnalyticsData {
  kpi: {
    sppgCount: number;
    kitchenCount: number;
    foodCount: number;
    recipeCount: number;
    totalLogs: number;
    verifiedLogs: number;
    pendingLogs: number;
    totalPortions: number;
    complianceRate: number;
    avgPctEnergi: number;
    avgPctProtein: number;
    avgPctLemak: number;
    avgPctKarbo: number;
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
  dailyTrend: {
    date: string;
    label: string;
    portions: number;
    avgPctEnergi: number;
    avgPctProtein: number;
    logsCount: number;
  }[];
  sppgComparison: {
    sppgId: string;
    sppgCode: string;
    sppgName: string;
    portions: number;
    avgPctEnergi: number;
    avgPctProtein: number;
    complianceRate: number;
    logsCount: number;
  }[];
  complianceDistribution: { status: string; label: string; count: number }[];
  alerts: {
    id: string;
    date: string;
    sppgName: string;
    kitchenName: string;
    targetGroup: string;
    menuTitle: string;
    complianceStatus: string;
    pctAkgEnergi: number;
    pctAkgProtein: number;
    notes: string | null;
  }[];
}

interface SppgOption {
  id: string;
  code: string;
  name: string;
}

export default function DashboardPage() {
  const [sppgs, setSppgs] = useState<SppgOption[]>([]);
  const [selectedSppgId, setSelectedSppgId] = useState("");
  const [startDate, setStartDate] = useState("2026-11-25");
  const [endDate, setEndDate] = useState("2026-12-31");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/sppg")
      .then((r) => (r.ok ? r.json() : { sppgs: [] }))
      .then((d) => setSppgs(d.sppgs || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (selectedSppgId) params.set("sppgId", selectedSppgId);
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);

    fetch(`/api/analytics?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json) setData(json);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSppgId, startDate, endDate]);

  const kpi = data?.kpi;

  return (
    <AppShell
      title="Dashboard Analitik Gizi"
      subtitle="Pemantauan kandungan zat gizi lengkap (Makro, Serat, Mineral & Vitamin), produksi porsi harian, dan status verifikasi lintas SPPG"
      actions={
        <>
          <Link
            href="/kitchen-logs"
            id="btn-quick-log"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span className="hidden sm:inline">Catat Gizi Dapur</span>
            <span className="sm:hidden">Catat</span>
          </Link>
          <Link
            href="/reports"
            id="btn-quick-report"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#14211b] transition-colors"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
            <span className="hidden sm:inline">Handbook &amp; Laporan SPPG</span>
            <span className="sm:hidden">Laporan</span>
          </Link>
        </>
      }
    >
      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-3.5 sm:p-4 mb-5 sm:mb-6 grid grid-cols-2 sm:flex sm:flex-wrap items-end gap-2.5 sm:gap-3">
        <div className="col-span-2 sm:flex-1 sm:min-w-[200px]">
          <label className="block text-xs font-semibold text-[#52635b] mb-1">Unit SPPG</label>
          <select
            id="filter-dashboard-sppg"
            value={selectedSppgId}
            onChange={(e) => setSelectedSppgId(e.target.value)}
            className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm focus:border-emerald-700 focus:outline-none"
          >
            <option value="">Semua SPPG (Konsolidasi Pusat)</option>
            {sppgs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#52635b] mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 sm:px-3 py-2 text-xs sm:text-sm focus:border-emerald-700 focus:outline-none"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[#52635b] mb-1">Sampai Tanggal</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 sm:px-3 py-2 text-xs sm:text-sm focus:border-emerald-700 focus:outline-none"
          />
        </div>
        <div className="text-xs text-[#52635b] ml-auto hidden xl:block">
          Master aktif: <span className="font-num font-semibold text-[#14211b]">{kpi?.foodCount ?? 0}</span> bahan TKPI 2017/2019 &amp; DKBM •{" "}
          <span className="font-num font-semibold text-[#14211b]">{kpi?.recipeCount ?? 0}</span> resep standar
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 mb-5">
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52635b]">Total Porsi Tersaji</span>
            <Utensils className="h-4.5 w-4.5 text-emerald-700" />
          </div>
          <div className="mt-2.5 text-2xl sm:text-3xl font-extrabold font-num text-[#14211b]">
            {loading ? "—" : (kpi?.totalPortions ?? 0).toLocaleString("id-ID")}
          </div>
          <div className="mt-1 text-xs text-[#52635b]">
            Dari <span className="font-num font-semibold">{kpi?.totalLogs ?? 0}</span> log di{" "}
            <span className="font-num font-semibold">{kpi?.kitchenCount ?? 0}</span> dapur ({kpi?.sppgCount ?? 0} SPPG)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52635b]">Kepatuhan Standar AKG</span>
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-700" />
          </div>
          <div className="mt-2.5 text-2xl sm:text-3xl font-extrabold font-num text-emerald-800">
            {loading ? "—" : `${kpi?.complianceRate ?? 0}%`}
          </div>
          <div className="mt-1 text-xs text-[#52635b]">
            Acuan Juknis BGN (PK 20–25% &amp; PB 30–35% AKG)
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52635b]">Rata-rata Energi / Protein</span>
            <Activity className="h-4.5 w-4.5 text-amber-600" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-extrabold font-num text-[#14211b] whitespace-nowrap">
            {loading ? "—" : `${kpi?.avgEnergi ?? 0}`}
            <span className="text-xs font-normal text-[#52635b]"> kkal</span>
            <span className="text-base text-[#52635b] font-semibold"> / {kpi?.avgProtein ?? 0}g</span>
          </div>
          <div className="mt-1 text-xs text-[#52635b]">
            Lemak <span className="font-num font-semibold">{kpi?.avgLemak ?? 0}g</span> • Karbo{" "}
            <span className="font-num font-semibold">{kpi?.avgKarbo ?? 0}g</span> • Serat{" "}
            <span className="font-num font-semibold">{kpi?.avgSerat ?? 0}g</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 sm:p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#52635b]">Status Verifikasi Ahli Gizi</span>
            <Clock className="h-4.5 w-4.5 text-sky-700" />
          </div>
          <div className="mt-2.5 text-2xl sm:text-3xl font-extrabold font-num text-[#14211b]">
            {loading ? "—" : kpi?.verifiedLogs ?? 0}
            <span className="text-base font-medium text-[#52635b]"> / {kpi?.totalLogs ?? 0}</span>
          </div>
          <div className="mt-1 text-xs text-[#52635b]">
            {kpi && kpi.pendingLogs > 0 ? (
              <Link href="/kitchen-logs" className="text-sky-700 font-semibold hover:underline">
                {kpi.pendingLogs} log menunggu verifikasi →
              </Link>
            ) : (
              "Semua log harian sudah terverifikasi"
            )}
          </div>
        </div>
      </div>

      {/* Complete Nutrient Profile Strip (Makro, Serat, Mineral & Vitamin) */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
            Profil Rata-rata Gizi Lengkap per Porsi (Makro, Serat, Mineral &amp; Vitamin)
          </h2>
          <span className="text-[11px] text-[#52635b]">
            Dihitung dari {kpi?.totalLogs ?? 0} log menu pada periode terpilih
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 font-num text-center">
          {[
            { label: "Energi", val: `${kpi?.avgEnergi ?? 0}`, unit: "kkal", tone: "bg-emerald-50/70 border-emerald-200" },
            { label: "Protein", val: `${kpi?.avgProtein ?? 0}`, unit: "g", tone: "bg-emerald-50/70 border-emerald-200" },
            { label: "Lemak", val: `${kpi?.avgLemak ?? 0}`, unit: "g", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Karbohidrat", val: `${kpi?.avgKarbo ?? 0}`, unit: "g", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Serat", val: `${kpi?.avgSerat ?? 0}`, unit: "g", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Kalsium (Ca)", val: `${kpi?.avgKalsium ?? 0}`, unit: "mg", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Zat Besi (Fe)", val: `${kpi?.avgBesi ?? 0}`, unit: "mg", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Zinc (Zn)", val: `${kpi?.avgZinc ?? 0}`, unit: "mg", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Natrium (Na)", val: `${kpi?.avgNatrium ?? 0}`, unit: "mg", tone: "bg-[#f7f8f5] border-[#e7ece6]" },
            { label: "Vitamin A", val: `${kpi?.avgVitA ?? 0}`, unit: "mcg", tone: "bg-amber-50/60 border-amber-200/70" },
            { label: "Vitamin B1", val: `${kpi?.avgVitB1 ?? 0}`, unit: "mg", tone: "bg-amber-50/60 border-amber-200/70" },
            { label: "Vitamin B2", val: `${kpi?.avgVitB2 ?? 0}`, unit: "mg", tone: "bg-amber-50/60 border-amber-200/70" },
            { label: "Vitamin B3", val: `${kpi?.avgVitB3 ?? 0}`, unit: "mg", tone: "bg-amber-50/60 border-amber-200/70" },
            { label: "Vitamin C", val: `${kpi?.avgVitC ?? 0}`, unit: "mg", tone: "bg-amber-50/60 border-amber-200/70" },
          ].map((n) => (
            <div key={n.label} className={`rounded-xl border px-2.5 py-2 ${n.tone}`}>
              <div className="text-[10px] font-sans font-semibold text-[#52635b]">{n.label}</div>
              <div className="text-sm font-extrabold text-[#14211b] mt-0.5">
                {loading ? "—" : n.val}{" "}
                <span className="text-[10px] font-normal text-[#52635b]">{n.unit}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mb-6">
        {/* Daily % AKG Trend */}
        <div className="lg:col-span-8 bg-white rounded-2xl border border-[#dfe5de] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-bold text-[#14211b]">Tren Harian Pencapaian % Target AKG</h2>
              <p className="text-xs text-[#52635b]">
                Perbandingan rata-rata realisasi Energi &amp; Protein harian terhadap standar Juknis BGN (1× makan MBG/hari)
              </p>
            </div>
          </div>
          <div className="h-72 w-full">
            {data && data.dailyTrend.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrend} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradEnergi" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0f5132" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#0f5132" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gradProtein" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#d97706" stopOpacity={0.18} />
                      <stop offset="95%" stopColor="#d97706" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ebefea" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fill: "#52635b" }} />
                  <YAxis domain={[50, 150]} tick={{ fontSize: 12, fill: "#52635b" }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #dfe5de",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <ReferenceLine y={100} stroke="#0f5132" strokeDasharray="4 4" label={{ value: "Target 100%", position: "insideTopRight", fill: "#0f5132", fontSize: 11 }} />
                  <ReferenceLine y={80} stroke="#b91c1c" strokeDasharray="3 3" />
                  <Area
                    type="monotone"
                    dataKey="avgPctEnergi"
                    name="% AKG Energi"
                    stroke="#0f5132"
                    strokeWidth={2.5}
                    fill="url(#gradEnergi)"
                  />
                  <Area
                    type="monotone"
                    dataKey="avgPctProtein"
                    name="% AKG Protein"
                    stroke="#d97706"
                    strokeWidth={2.2}
                    fill="url(#gradProtein)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#52635b]">
                Belum ada data pencatatan pada rentang tanggal ini.
              </div>
            )}
          </div>
        </div>

        {/* Per-SPPG Comparison Bar Chart */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-[#dfe5de] p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-[#14211b]">Perbandingan Lintas SPPG</h2>
              <p className="text-xs text-[#52635b]">Rata-rata % AKG Energi &amp; Protein</p>
            </div>
            <Building2 className="h-4.5 w-4.5 text-emerald-700" />
          </div>
          <div className="h-72 w-full">
            {data && data.sppgComparison.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.sppgComparison} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ebefea" />
                  <XAxis dataKey="sppgCode" interval={0} tick={{ fontSize: 10, fill: "#52635b" }} />
                  <YAxis domain={[0, 150]} tick={{ fontSize: 11, fill: "#52635b" }} unit="%" />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "12px",
                      border: "1px solid #dfe5de",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px" }} />
                  <Bar dataKey="avgPctEnergi" name="% Energi" fill="#0f5132" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="avgPctProtein" name="% Protein" fill="#d97706" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#52635b]">
                Belum ada data perbandingan SPPG.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Row: SPPG Summary Table + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#dfe5de] p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#14211b]">Ringkasan Performa Per SPPG</h2>
            <Link
              href="/reports"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
            >
              Cetak Laporan Periodik <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#dfe5de] text-left text-xs font-semibold text-[#52635b]">
                  <th className="pb-2.5 pr-3">Unit SPPG</th>
                  <th className="pb-2.5 px-3 text-right">Total Porsi</th>
                  <th className="pb-2.5 px-3 text-right">% Energi</th>
                  <th className="pb-2.5 px-3 text-right">% Protein</th>
                  <th className="pb-2.5 pl-3 text-right">Kepatuhan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ec]">
                {data?.sppgComparison.map((s) => (
                  <tr key={s.sppgId} className="hover:bg-[#f7f8f5]">
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-[#14211b]">{s.sppgName}</div>
                      <div className="text-xs text-[#52635b] font-num">{s.sppgCode} • {s.logsCount} log</div>
                    </td>
                    <td className="py-3 px-3 text-right font-num font-semibold">
                      {s.portions.toLocaleString("id-ID")}
                    </td>
                    <td className="py-3 px-3 text-right font-num">{s.avgPctEnergi}%</td>
                    <td className="py-3 px-3 text-right font-num">{s.avgPctProtein}%</td>
                    <td className="py-3 pl-3 text-right">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-num font-semibold ${
                          s.complianceRate >= 85
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {s.complianceRate}%
                      </span>
                    </td>
                  </tr>
                ))}
                {(!data || data.sppgComparison.length === 0) && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-[#52635b]">
                      Belum ada data pencatatan SPPG.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Deficit Alerts */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-[#dfe5de] p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4.5 w-4.5 text-amber-600" />
              <h2 className="text-base font-bold text-[#14211b]">Peringatan Kepatuhan Gizi</h2>
            </div>
            <span className="text-xs font-num font-semibold text-[#52635b]">
              {data?.alerts.length ?? 0} temuan
            </span>
          </div>
          {data && data.alerts.length > 0 ? (
            <div className="space-y-3">
              {data.alerts.map((al) => (
                <div
                  key={al.id}
                  className="rounded-xl border border-amber-200/80 bg-amber-50/40 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#14211b]">
                      {al.kitchenName} • {al.date}
                    </span>
                    <ComplianceBadge status={al.complianceStatus} />
                  </div>
                  <div className="mt-1 text-xs text-[#52635b]">
                    {al.sppgName} ({al.targetGroup})
                  </div>
                  <div className="mt-1.5 text-xs font-num text-[#14211b]">
                    Energi: <strong>{al.pctAkgEnergi}%</strong> • Protein: <strong>{al.pctAkgProtein}%</strong>
                  </div>
                  {al.notes && (
                    <p className="mt-1.5 text-[11px] text-[#52635b] italic">&ldquo;{al.notes}&rdquo;</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-5 text-center">
              <CheckCircle2 className="h-7 w-7 text-emerald-700 mx-auto mb-2" />
              <div className="text-sm font-semibold text-emerald-900">Semua Dapur Memenuhi Standar</div>
              <p className="text-xs text-emerald-800/80 mt-1">
                Tidak ada log dengan defisit atau kelebihan gizi ekstrem pada periode ini.
              </p>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
