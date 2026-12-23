"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import type { LpdhComputedReport } from "@/lib/lpdh";

interface DapurOpt {
  id: string;
  kode: string;
  namaResmi: string;
  kodeBgn: string | null;
}
interface PeriodeOpt {
  id: string;
  kode: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  hariLayanan: number;
}
interface LpdhRecord {
  id: string;
  nomor: string;
  status: "DRAF" | "FINAL";
  kodeVerifikasi: string;
  disusunOleh: { name: string; role: string };
  difinalisasiOleh: { name: string; role: string } | null;
  difinalisasiAt: string | null;
}

function formatRp(n: number): string {
  const pref = n < 0 ? "-Rp " : "Rp ";
  return `${pref}${Math.abs(Math.round(n)).toLocaleString("id-ID")}`;
}

export default function LpdhPage() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [canManage, setCanManage] = useState(false);
  const [dapurList, setDapurList] = useState<DapurOpt[]>([]);
  const [periodeList, setPeriodeList] = useState<PeriodeOpt[]>([]);
  const [dapurKode, setDapurKode] = useState("");
  const [periodeKode, setPeriodeKode] = useState("");
  const [report, setReport] = useState<LpdhComputedReport | null>(null);
  const [record, setRecord] = useState<LpdhRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (dapurKode) qs.set("dapurKode", dapurKode);
      if (periodeKode) qs.set("periodeKode", periodeKode);

      const res = await fetch(`/api/lpdh?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat LPDH");

      setCanManage(Boolean(data.canManage));
      setDapurList(data.dapurList || []);
      setPeriodeList(data.periodeList || []);
      setReport(data.report || null);
      setRecord(data.record || null);

      if (!dapurKode && data.activeDapur?.kode) setDapurKode(data.activeDapur.kode);
      if (!periodeKode && data.activePeriode?.kode) setPeriodeKode(data.activePeriode.kode);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal memuat LPDH" });
    } finally {
      setLoading(false);
    }
  }, [dapurKode, periodeKode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAction(action: "simpan_draf" | "finalisasi") {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/lpdh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, dapurKode, periodeKode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memperbarui status LPDH");
      setMsg({
        type: "ok",
        text:
          action === "finalisasi"
            ? `LPDH ${data.record.nomor} telah DIFINALISASI & dikunci.`
            : `Draf LPDH ${data.record.nomor} berhasil disinkronkan dari tabel Nota.`,
      });
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal proses LPDH" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="LPDH Periode (Format Resmi PPK 14-Sheet)"
      subtitle="Seluruh angka LPDH dihitung otomatis dari tabel Nota & PM SPS (tidak diketik ulang) • Ekspor Excel LPDH_SPPG.xlsx siap serah PPK"
      actions={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
          </button>
          {dapurKode && periodeKode && (
            <a
              href={`/api/lpdh/excel?dapurKode=${encodeURIComponent(dapurKode)}&periodeKode=${encodeURIComponent(periodeKode)}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0c4128]"
            >
              <Download className="h-3.5 w-3.5" /> Unduh Excel LPDH (.xlsx)
            </a>
          )}
        </div>
      }
    >
      {msg && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between ${
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{msg.text}</span>
          <button type="button" onClick={() => setMsg(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filter & Status LPDH */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Dapur (SPPG)</label>
            <select
              value={dapurKode}
              onChange={(e) => setDapurKode(e.target.value)}
              className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            >
              {dapurList.map((d) => (
                <option key={d.id} value={d.kode}>
                  {d.kode} — {d.namaResmi}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Periode BGN</label>
            <select
              value={periodeKode}
              onChange={(e) => setPeriodeKode(e.target.value)}
              className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            >
              {periodeList.map((p) => (
                <option key={p.id} value={p.kode}>
                  {p.kode} ({p.tanggalMulai.slice(0, 10)} s.d. {p.tanggalSelesai.slice(0, 10)})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
              record?.status === "FINAL"
                ? "bg-emerald-100 text-emerald-900"
                : record?.status === "DRAF"
                  ? "bg-amber-100 text-amber-900"
                  : "bg-gray-100 text-gray-700"
            }`}
          >
            {record?.status === "FINAL" && <Lock className="h-3 w-3" />}
            Status LPDH: {record ? record.status : "BELUM DISUSUN"}
          </span>

          {canManage && record?.status !== "FINAL" && report && (
            <>
              <button
                type="button"
                disabled={busy || report.jumlahNota === 0}
                onClick={() => handleAction("simpan_draf")}
                className="inline-flex items-center gap-1 rounded-xl border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" /> Simpan Draf
              </button>
              <button
                type="button"
                disabled={busy || report.jumlahNota === 0 || report.jumlahNotaDraf > 0}
                onClick={() => handleAction("finalisasi")}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0f5132] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Finalisasi LPDH
              </button>
            </>
          )}
        </div>
      </div>

      {report && (
        <div className="space-y-4">
          {/* Peringatan indikator bahaya kamus-data Bagian 11 */}
          {(report.serapanAnggaranPct > 100 || report.porsiRelawanPct > 55 || report.jumlahNotaTelat > 0) && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-rose-600" /> Peringatan Indikator Kamus Data
              </div>
              {report.serapanAnggaranPct > 100 && (
                <div>• Serapan anggaran melebihi 100% ({report.serapanAnggaranPct}%).</div>
              )}
              {report.porsiRelawanPct > 55 && (
                <div>• Porsi insentif relawan melebihi 55% ({report.porsiRelawanPct}%).</div>
              )}
              {report.jumlahNotaTelat > 0 && (
                <div>• Terdapat {report.jumlahNotaTelat} nota telat input (&gt; 2 hari).</div>
              )}
            </div>
          )}

          {/* KPI 4 Komponen LPDH */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
              <div className="text-[11px] font-semibold text-[#52635b]">B. Bahan Baku</div>
              <div className="text-lg font-bold text-[#14211b] font-num mt-1">
                {formatRp(report.totalBahanBaku)}
              </div>
              <div className="text-[10px] text-[#52635b] mt-0.5">
                {report.bahanBakuRows.length} nota • Tambahan: {report.porsiTambahanBbPct}%
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
              <div className="text-[11px] font-semibold text-[#52635b]">C. Operasional</div>
              <div className="text-lg font-bold text-[#14211b] font-num mt-1">
                {formatRp(report.totalOperasional)}
              </div>
              <div className="text-[10px] text-[#52635b] mt-0.5">15 baris tetap PPK</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
              <div className="text-[11px] font-semibold text-[#52635b]">C1. Insentif Relawan</div>
              <div className="text-lg font-bold text-[#14211b] font-num mt-1">
                {formatRp(report.totalRelawan)}
              </div>
              <div
                className={`text-[10px] font-semibold mt-0.5 ${
                  report.porsiRelawanPct > 55 ? "text-rose-700" : "text-[#52635b]"
                }`}
              >
                Porsi: {report.porsiRelawanPct}% dari total
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
              <div className="text-[11px] font-semibold text-[#52635b]">Total Belanja Periode</div>
              <div className="text-lg font-bold text-emerald-900 font-num mt-1">
                {formatRp(report.totalBelanja)}
              </div>
              <div className="text-[10px] text-[#52635b] mt-0.5">{report.jumlahNota} nota</div>
            </div>
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
              <div className="text-[11px] font-semibold text-[#52635b]">Serapan vs Pagu 3.000</div>
              <div
                className={`text-lg font-bold font-num mt-1 ${
                  report.serapanAnggaranPct > 100 ? "text-rose-700" : "text-emerald-900"
                }`}
              >
                {report.serapanAnggaranPct}%
              </div>
              <div className="text-[10px] text-[#52635b] mt-0.5">
                PM SPS: {report.totalPmSps.toLocaleString("id-ID")} × {report.hariLayanan} hr
              </div>
            </div>
          </div>

          {/* Tabel 15 Baris Tetap C_Operasional */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dfe5de] text-xs font-bold text-[#14211b]">
              Sheet C_Operasional (15 Baris Tetap Templat PPK — Otomatis dari Pos Biaya Nota)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f4f7f4] text-[#52635b]">
                  <tr>
                    <th className="px-3 py-2">Baris Excel</th>
                    <th className="px-3 py-2">Uraian Pos Resmi PPK</th>
                    <th className="px-3 py-2 text-right">Jml Nota</th>
                    <th className="px-3 py-2 text-right">Total (Rp)</th>
                    <th className="px-3 py-2">Nomor Nota</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ec]">
                  {report.operasionalRows.map((o) => (
                    <tr key={o.baris} className={o.jumlahNota === 0 ? "text-[#8a9991]" : ""}>
                      <td className="px-3 py-2 font-num">Baris {o.baris}</td>
                      <td className="px-3 py-2 font-medium">{o.label}</td>
                      <td className="px-3 py-2 text-right font-num">{o.jumlahNota}</td>
                      <td className="px-3 py-2 text-right font-num font-bold">{formatRp(o.total)}</td>
                      <td className="px-3 py-2 font-mono text-[10px]">{o.daftarNoNota || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Tabel B_BahanBaku */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dfe5de] text-xs font-bold text-[#14211b]">
              Sheet B_BahanBaku ({report.bahanBakuRows.length} baris dari Nota)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f4f7f4] text-[#52635b]">
                  <tr>
                    <th className="px-3 py-2">Tanggal &amp; No Nota</th>
                    <th className="px-3 py-2">Uraian &amp; Kelompok</th>
                    <th className="px-3 py-2">Pemasok</th>
                    <th className="px-3 py-2 text-right">Qty × Harga</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edf1ec]">
                  {report.bahanBakuRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-[#52635b]">
                        Belum ada nota bahan baku pada periode ini.
                      </td>
                    </tr>
                  ) : (
                    report.bahanBakuRows.map((b) => (
                      <tr key={b.noNota}>
                        <td className="px-3 py-2">
                          <div className="font-mono font-semibold">{b.noNota}</div>
                          <div className="text-[10px] text-[#52635b]">{b.tglBelanja}</div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-semibold">{b.uraian}</div>
                          <div className="text-[10px] text-[#52635b]">{b.kelompokBahan}</div>
                        </td>
                        <td className="px-3 py-2 text-[11px]">{b.pemasok}</td>
                        <td className="px-3 py-2 text-right font-num text-[11px]">
                          {b.qty} {b.satuan} × {formatRp(b.hargaSatuan)}
                        </td>
                        <td className="px-3 py-2 text-right font-num font-bold">{formatRp(b.total)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
