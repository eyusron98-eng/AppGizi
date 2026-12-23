"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Printer,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import type { BeritaAcaraSummary } from "@/lib/berita-acara";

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
interface RiwayatBa {
  id: string;
  nomor: string;
  tanggalCetak: string;
  status: "DRAF" | "DISETUJUI";
  jumlahNota: number;
  totalNominal: number;
  kodeVerifikasi: string;
  catatan: string | null;
  dibuatOleh: { name: string; role: string };
  disetujuiOleh: { name: string; role: string } | null;
  disetujuiAt: string | null;
}

function formatRp(n: number): string {
  const pref = n < 0 ? "-Rp " : "Rp ";
  return `${pref}${Math.abs(Math.round(n)).toLocaleString("id-ID")}`;
}

export default function BeritaAcaraPage() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [permissions, setPermissions] = useState({ canGenerate: false, canApprove: false });
  const [dapurList, setDapurList] = useState<DapurOpt[]>([]);
  const [periodeList, setPeriodeList] = useState<PeriodeOpt[]>([]);
  const [dapurKode, setDapurKode] = useState("");
  const [periodeKode, setPeriodeKode] = useState("");
  const [activeDapur, setActiveDapur] = useState<DapurOpt | null>(null);
  const [activePeriode, setActivePeriode] = useState<PeriodeOpt | null>(null);
  const [live, setLive] = useState<BeritaAcaraSummary | null>(null);
  const [riwayat, setRiwayat] = useState<RiwayatBa[]>([]);
  const [catatan, setCatatan] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (dapurKode) qs.set("dapurKode", dapurKode);
      if (periodeKode) qs.set("periodeKode", periodeKode);

      const res = await fetch(`/api/berita-acara?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat Berita Acara");

      setPermissions(data.permissions);
      setDapurList(data.dapurList || []);
      setPeriodeList(data.periodeList || []);
      setActiveDapur(data.activeDapur || null);
      setActivePeriode(data.activePeriode || null);
      setLive(data.live || null);
      setRiwayat(data.riwayat || []);

      if (!dapurKode && data.activeDapur?.kode) setDapurKode(data.activeDapur.kode);
      if (!periodeKode && data.activePeriode?.kode) setPeriodeKode(data.activePeriode.kode);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal memuat Berita Acara" });
    } finally {
      setLoading(false);
    }
  }, [dapurKode, periodeKode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleTerbitkan() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/berita-acara", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dapurKode, periodeKode, catatan: catatan || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menerbitkan Berita Acara");
      setCatatan("");
      setMsg({
        type: "ok",
        text: `Berita Acara ${data.item.nomor} berhasil diterbitkan (Kode Verifikasi: ${data.item.kodeVerifikasi}).`,
      });
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal terbitkan BA" });
    } finally {
      setBusy(false);
    }
  }

  async function handleSetujui(id: string, nomor: string) {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/berita-acara/${id}/setujui`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyetujui Berita Acara");
      setMsg({ type: "ok", text: `Berita Acara ${nomor} berstatus DISETUJUI.` });
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal setujui BA" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Berita Acara Pertanggungjawaban Belanja"
      subtitle="Dihasilkan otomatis 100% dari tabel Nota per periode (tidak diketik ulang) • Dilengkapi kode verifikasi SHA-256"
      actions={
        <div className="flex gap-2 print:hidden">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Cetak / PDF
          </button>
        </div>
      }
    >
      {msg && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between print:hidden ${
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

      {/* Filter Dapur & Periode */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-4 flex flex-wrap items-end gap-3 print:hidden">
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
        {permissions.canGenerate && live && (
          <div className="flex-1 flex flex-wrap items-end gap-2 justify-end">
            <input
              value={catatan}
              onChange={(e) => setCatatan(e.target.value)}
              placeholder="Catatan BA (opsional)"
              className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs min-w-[200px]"
            />
            <button
              type="button"
              disabled={busy || live.jumlahNota === 0 || live.jumlahDraf > 0}
              onClick={handleTerbitkan}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <FileCheck2 className="h-3.5 w-3.5" /> Terbitkan Snapshot BA
            </button>
          </div>
        )}
      </div>

      {/* Peringatan jika masih ada nota DRAF */}
      {live && live.jumlahDraf > 0 && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 flex items-center gap-2 print:hidden">
          <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
          <span>
            Masih ada <strong>{live.jumlahDraf} nota berstatus DRAF</strong> pada periode ini.
            Finalisasi seluruh nota di halaman <strong>Nota Belanja</strong> sebelum menerbitkan
            Berita Acara resmi.
          </span>
        </div>
      )}

      {/* Dokumen Berita Acara Cetak */}
      {live && activeDapur && activePeriode && (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-6 mb-5 space-y-5">
          <div className="border-b border-[#dfe5de] pb-4 flex flex-wrap justify-between gap-4">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wide text-emerald-800">
                Yayasan Sinergi Insan Cendekia
              </div>
              <h2 className="text-lg font-bold text-[#14211b] mt-0.5">
                BERITA ACARA PERTANGGUNGJAWABAN BELANJA DAPUR
              </h2>
              <div className="text-xs text-[#52635b] mt-1">
                {activeDapur.namaResmi} ({activeDapur.kode}) • Periode{" "}
                <strong className="font-num">{activePeriode.kode}</strong> (
                {activePeriode.tanggalMulai.slice(0, 10)} s.d.{" "}
                {activePeriode.tanggalSelesai.slice(0, 10)})
              </div>
            </div>
            <div className="text-right">
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-mono font-bold text-emerald-900">
                <ShieldCheck className="h-4 w-4" /> {live.kodeVerifikasi}
              </div>
              <div className="text-[11px] text-[#52635b] mt-1">
                Total Netto: <strong className="text-[#14211b] font-num">{formatRp(live.totalNominal)}</strong> (
                {live.jumlahNota} nota)
              </div>
            </div>
          </div>

          {/* Ringkasan per Pos & Pemasok */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-[#e7ece6] p-3.5">
              <div className="text-xs font-bold text-[#14211b] mb-2">Rekap per Pos Biaya</div>
              {live.ringkasanPos.length === 0 ? (
                <div className="text-xs text-[#52635b]">Belum ada nota.</div>
              ) : (
                <div className="space-y-1 text-xs">
                  {live.ringkasanPos.map((p) => (
                    <div key={p.kode} className="flex justify-between">
                      <span>
                        <strong>{p.kode}</strong> — {p.nama} ({p.jumlahNota})
                      </span>
                      <span className="font-num font-semibold">{formatRp(p.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-[#e7ece6] p-3.5">
              <div className="text-xs font-bold text-[#14211b] mb-2">Rekap per Pemasok</div>
              {live.ringkasanPemasok.length === 0 ? (
                <div className="text-xs text-[#52635b]">Belum ada nota.</div>
              ) : (
                <div className="space-y-1 text-xs">
                  {live.ringkasanPemasok.map((s) => (
                    <div key={s.kode} className="flex justify-between">
                      <span>
                        <strong>{s.kode}</strong> — {s.nama}
                        {s.pihakBerelasi ? " [Pihak Berelasi]" : ""} ({s.jumlahNota})
                      </span>
                      <span className="font-num font-semibold">{formatRp(s.total)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Tabel Rincian Baris Nota */}
          <div className="overflow-x-auto border border-[#dfe5de] rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f4f7f4] text-[#52635b]">
                <tr>
                  <th className="px-2.5 py-2">No</th>
                  <th className="px-2.5 py-2">Tanggal &amp; No Nota</th>
                  <th className="px-2.5 py-2">Pemasok &amp; Pos</th>
                  <th className="px-2.5 py-2">Uraian</th>
                  <th className="px-2.5 py-2 text-right">Qty × Harga</th>
                  <th className="px-2.5 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ec]">
                {live.baris.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-[#52635b]">
                      Belum ada nota pada dapur dan periode ini.
                    </td>
                  </tr>
                ) : (
                  live.baris.map((b) => (
                    <tr key={b.noNota}>
                      <td className="px-2.5 py-2 font-num">{b.no}</td>
                      <td className="px-2.5 py-2">
                        <div className="font-mono font-semibold">{b.noNota}</div>
                        <div className="text-[10px] text-[#52635b]">{b.tglBelanja} • {b.status}</div>
                      </td>
                      <td className="px-2.5 py-2 text-[11px]">
                        <div>{b.pemasok}</div>
                        <div className="text-[#52635b]">{b.posBiaya}</div>
                      </td>
                      <td className="px-2.5 py-2">
                        {b.uraian}
                        {b.koreksiDariNoNota && (
                          <div className="text-[10px] text-purple-800">
                            Koreksi dari {b.koreksiDariNoNota}
                          </div>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-right font-num text-[11px]">
                        {b.qty} {b.satuan} × {formatRp(b.hargaSatuan)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-num font-bold">{formatRp(b.total)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Riwayat Berita Acara Tersimpan */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden print:hidden">
        <div className="px-4 py-3 border-b border-[#dfe5de] text-xs font-bold text-[#14211b]">
          Riwayat Snapshot Berita Acara ({riwayat.length})
        </div>
        <div className="divide-y divide-[#edf1ec]">
          {riwayat.length === 0 ? (
            <div className="p-4 text-xs text-[#52635b]">Belum ada Berita Acara yang diterbitkan untuk periode ini.</div>
          ) : (
            riwayat.map((r) => (
              <div key={r.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-mono font-bold text-[#14211b]">{r.nomor}</div>
                  <div className="text-[11px] text-[#52635b] mt-0.5">
                    Kode Verifikasi: <span className="font-mono font-semibold">{r.kodeVerifikasi}</span> •{" "}
                    {r.jumlahNota} nota • <strong className="font-num">{formatRp(r.totalNominal)}</strong>
                  </div>
                  <div className="text-[11px] text-[#52635b]">
                    Disusun: {r.dibuatOleh.name}
                    {r.disetujuiOleh ? ` • Disetujui: ${r.disetujuiOleh.name}` : ""}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      r.status === "DISETUJUI"
                        ? "bg-emerald-100 text-emerald-900"
                        : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {r.status}
                  </span>
                  {permissions.canApprove && r.status === "DRAF" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSetujui(r.id, r.nomor)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Setujui BA
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </AppShell>
  );
}
