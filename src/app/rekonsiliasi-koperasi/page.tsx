"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  AlertTriangle,
  CheckCircle2,
  Handshake,
  Lock,
  RefreshCw,
  Scale,
  X,
} from "lucide-react";
import type { RekonsiliasiBulananResult } from "@/lib/koperasi-bridge";

interface DapurOpt {
  id: string;
  kode: string;
  namaResmi: string;
}

interface NotaKoperasiRow {
  id: string;
  noNota: string;
  tglBelanja: string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  status: "DRAF" | "FINAL" | "KOREKSI";
  keterangan: string | null;
  dapur: { kode: string; namaResmi: string };
  pemasok: { kode: string; nama: string };
  periode: { kode: string };
}

function formatRp(n: number): string {
  const pref = n < 0 ? "-Rp " : "Rp ";
  return `${pref}${Math.abs(Math.round(n)).toLocaleString("id-ID")}`;
}

function currentMonthWib(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

export default function RekonsiliasiKoperasiPage() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [bulan, setBulan] = useState(currentMonthWib());
  const [dapurKode, setDapurKode] = useState("");
  const [canConfirm, setCanConfirm] = useState(false);
  const [dapurList, setDapurList] = useState<DapurOpt[]>([]);
  const [summary, setSummary] = useState({
    jumlahNota: 0,
    jumlahMenungguKonfirmasi: 0,
    totalNotaFinal: 0,
    totalNotaDraf: 0,
  });
  const [notaList, setNotaList] = useState<NotaKoperasiRow[]>([]);

  // Modal konfirmasi terima qty dapur
  const [confirmTarget, setConfirmTarget] = useState<NotaKoperasiRow | null>(null);
  const [qtyDiterima, setQtyDiterima] = useState("");
  const [catatanTerima, setCatatanTerima] = useState("");

  // Rekonsiliasi bulanan (tempel CSV/TSV faktur koperasi: no_faktur, dapur, tanggal, total_jual)
  const [fakturText, setFakturText] = useState("");
  const [rekonHasil, setRekonHasil] = useState<RekonsiliasiBulananResult | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ bulan });
      if (dapurKode) qs.set("dapurKode", dapurKode);
      const res = await fetch(`/api/integrasi/koperasi/rekonsiliasi?${qs.toString()}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat data rekonsiliasi");
      setCanConfirm(Boolean(data.canConfirm));
      setDapurList(data.dapurList || []);
      setSummary(data.summary);
      setNotaList(data.notaList || []);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal memuat data" });
    } finally {
      setLoading(false);
    }
  }, [bulan, dapurKode]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleConfirmDelivery(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmTarget) return;
    setBusy(true);
    setMsg(null);
    try {
      const qtyNum = Number(qtyDiterima.replace(",", "."));
      const res = await fetch(`/api/nota/${confirmTarget.id}/konfirmasi-terima`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qtyDiterima: qtyNum,
          catatanPenerimaan: catatanTerima || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengonfirmasi penerimaan");
      setMsg({
        type: "ok",
        text: `Nota ${confirmTarget.noNota} dikonfirmasi diterima (${qtyNum} ${confirmTarget.satuan}) dan berstatus FINAL.`,
      });
      setConfirmTarget(null);
      await loadData();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal konfirmasi terima" });
    } finally {
      setBusy(false);
    }
  }

  async function handleRunRekonsiliasi() {
    setBusy(true);
    setMsg(null);
    try {
      const fakturKoperasi = fakturText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .filter((l) => !/^no_?faktur/i.test(l))
        .map((l) => {
          const cols = (l.includes("\t") ? l.split("\t") : l.split(/[;,]/)).map((c) => c.trim());
          return {
            noFaktur: cols[0] || "",
            dapurKode: (cols[1] || "").toUpperCase(),
            tanggal: cols[2] || "",
            totalHargaJual: Number(String(cols[3] || "0").replace(/[^0-9.-]/g, "")) || 0,
          };
        })
        .filter((f) => f.noFaktur && f.dapurKode);

      const res = await fetch("/api/integrasi/koperasi/rekonsiliasi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bulan,
          dapurKode: dapurKode || undefined,
          fakturKoperasi,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menjalankan rekonsiliasi");
      setRekonHasil(data.hasil);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Gagal rekonsiliasi" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Konfirmasi Kiriman & Rekonsiliasi Koperasi ISS"
      subtitle="Buku Koperasi (KOP) dan Yayasan (YYS) tetap terpisah • Hanya terhubung lewat nomor faktur & harga jual (harga beli koperasi tidak pernah terlihat di sini)"
      actions={
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
        </button>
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

      {/* Filter Bulan & Dapur */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Bulan Rekonsiliasi</label>
          <input
            type="month"
            value={bulan}
            onChange={(e) => setBulan(e.target.value)}
            className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Dapur</label>
          <select
            value={dapurKode}
            onChange={(e) => setDapurKode(e.target.value)}
            className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
          >
            <option value="">Semua Dapur (Hak Akses)</option>
            {dapurList.map((d) => (
              <option key={d.id} value={d.kode}>
                {d.kode} — {d.namaResmi}
              </option>
            ))}
          </select>
        </div>
        <div className="ml-auto inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-900">
          <Lock className="h-3.5 w-3.5" /> Hanya menampilkan harga jual faktur
        </div>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b]">Total Nota Koperasi</div>
          <div className="text-2xl font-bold font-num mt-1">{summary.jumlahNota}</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b]">Menunggu Konfirmasi Terima</div>
          <div
            className={`text-2xl font-bold font-num mt-1 ${
              summary.jumlahMenungguKonfirmasi > 0 ? "text-amber-700" : "text-emerald-900"
            }`}
          >
            {summary.jumlahMenungguKonfirmasi}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b]">Total Nota Dapur (FINAL)</div>
          <div className="text-lg font-bold font-num text-emerald-900 mt-1">
            {formatRp(summary.totalNotaFinal)}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b]">Total Draf Belum Konfirmasi</div>
          <div className="text-lg font-bold font-num text-amber-800 mt-1">
            {formatRp(summary.totalNotaDraf)}
          </div>
        </div>
      </div>

      {/* Daftar Kiriman dari Koperasi ISS */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden mb-5">
        <div className="px-4 py-3 border-b border-[#dfe5de] text-xs font-bold text-[#14211b] flex items-center gap-1.5">
          <Handshake className="h-4 w-4 text-emerald-700" /> Daftar Nota Kiriman Koperasi ISS ({bulan})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f4f7f4] text-[#52635b]">
              <tr>
                <th className="px-3 py-2">No Faktur / Nota</th>
                <th className="px-3 py-2">Dapur &amp; Tanggal</th>
                <th className="px-3 py-2">Barang</th>
                <th className="px-3 py-2 text-right">Qty × Harga Jual = Total</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Konfirmasi Dapur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#edf1ec]">
              {notaList.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[#52635b]">
                    Belum ada kiriman dari Koperasi pada bulan ini.
                  </td>
                </tr>
              ) : (
                notaList.map((n) => (
                  <tr key={n.id}>
                    <td className="px-3 py-2 font-mono font-bold">{n.noNota}</td>
                    <td className="px-3 py-2 text-[11px]">
                      <strong>{n.dapur.kode}</strong> • {n.tglBelanja}
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-semibold">{n.uraian}</div>
                      {n.keterangan && <div className="text-[10px] text-[#52635b]">{n.keterangan}</div>}
                    </td>
                    <td className="px-3 py-2 text-right font-num">
                      {n.qty} {n.satuan} × {formatRp(n.hargaSatuan)} ={" "}
                      <strong>{formatRp(n.total)}</strong>
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          n.status === "FINAL"
                            ? "bg-emerald-100 text-emerald-900"
                            : n.status === "KOREKSI"
                              ? "bg-purple-100 text-purple-900"
                              : "bg-amber-100 text-amber-900"
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canConfirm && n.status === "DRAF" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmTarget(n);
                            setQtyDiterima(String(n.qty));
                            setCatatanTerima("");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#0f5132] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Konfirmasi Terima
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#52635b]">Terkonfirmasi</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Rekonsiliasi Bulanan (Bandingkan Faktur Koperasi vs Nota Dapur) */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-3">
        <div className="flex items-center gap-1.5 text-sm font-bold text-[#14211b]">
          <Scale className="h-4 w-4 text-emerald-700" /> Uji Rekonsiliasi Bulanan (Faktur Koperasi vs Nota Dapur)
        </div>
        <p className="text-xs text-[#52635b]">
          Tempel rekap faktur Koperasi (format <code>no_faktur,dapur,tanggal,total_harga_jual</code>{" "}
          per baris) atau jalankan langsung dari aplikasi <strong>Koperasi ISS</strong> untuk
          melihat daftar selisih per dapur.
        </p>
        <textarea
          rows={4}
          value={fakturText}
          onChange={(e) => setFakturText(e.target.value)}
          placeholder={"no_faktur,dapur,tanggal,total_harga_jual\nKOP-20261215-CPK2-001,CPK2,2026-12-15,725000"}
          className="w-full rounded-xl border border-[#dfe5de] p-3 font-mono text-[11px]"
        />
        <button
          type="button"
          disabled={busy}
          onClick={handleRunRekonsiliasi}
          className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          {busy ? "Membandingkan..." : "Jalankan Rekonsiliasi Bulanan"}
        </button>

        {rekonHasil && (
          <div className="space-y-3 pt-3 border-t border-[#dfe5de]">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl border border-[#e7ece6] p-3">
                <div className="text-[#52635b]">Total Faktur Koperasi</div>
                <div className="font-bold font-num mt-0.5">{formatRp(rekonHasil.totalFakturKoperasi)}</div>
              </div>
              <div className="rounded-xl border border-[#e7ece6] p-3">
                <div className="text-[#52635b]">Total Nota Dapur (FINAL)</div>
                <div className="font-bold font-num mt-0.5">{formatRp(rekonHasil.totalNotaDapurFinal)}</div>
              </div>
              <div
                className={`rounded-xl border p-3 ${
                  rekonHasil.selisihTotal !== 0
                    ? "border-rose-300 bg-rose-50 text-rose-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                }`}
              >
                <div className="font-semibold">Selisih Total</div>
                <div className="font-bold font-num mt-0.5">{formatRp(rekonHasil.selisihTotal)}</div>
              </div>
              <div className="rounded-xl border border-[#e7ece6] p-3">
                <div className="text-[#52635b]">Cocok / Selisih</div>
                <div className="font-bold font-num mt-0.5">
                  {rekonHasil.jumlahCocok} cocok • {rekonHasil.jumlahSelisih} selisih
                </div>
              </div>
            </div>

            {rekonHasil.daftarSelisih.length > 0 ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 space-y-1.5 text-xs">
                <div className="font-bold text-rose-900 flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5" /> Daftar Selisih ({rekonHasil.daftarSelisih.length})
                </div>
                {rekonHasil.daftarSelisih.map((s) => (
                  <div key={`${s.dapurKode}-${s.noFaktur}`} className="flex flex-wrap justify-between gap-2">
                    <span>
                      <strong>{s.dapurKode}</strong> • <span className="font-mono">{s.noFaktur}</span> ({s.status})
                    </span>
                    <span className="font-num">
                      Koperasi: {formatRp(s.totalFakturKoperasi)} | Dapur Final: {formatRp(s.totalNotaDapurFinal)} |
                      Selisih: <strong>{formatRp(s.selisih)}</strong>
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 font-semibold">
                Semua faktur cocok 100% antara Koperasi ISS dan Nota Dapur!
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modal Konfirmasi Qty Diterima */}
      {confirmTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleConfirmDelivery}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-[#14211b]">
                Konfirmasi Barang Diterima — {confirmTarget.noNota}
              </h3>
              <button type="button" onClick={() => setConfirmTarget(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs text-[#52635b] bg-[#f6f8f5] rounded-xl p-3">
              Barang: <strong>{confirmTarget.uraian}</strong>
              <br />
              Jumlah di faktur Koperasi: <strong>{confirmTarget.qty} {confirmTarget.satuan}</strong> @{" "}
              {formatRp(confirmTarget.hargaSatuan)}
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                Jumlah Benar-Benar Diterima ({confirmTarget.satuan})
              </label>
              <input
                required
                type="number"
                step="any"
                min="0.001"
                value={qtyDiterima}
                onChange={(e) => setQtyDiterima(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Catatan Penerimaan (opsional)</label>
              <input
                value={catatanTerima}
                onChange={(e) => setCatatanTerima(e.target.value)}
                placeholder="Mis. kondisi segar, kurang 1 kg saat timbang"
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmTarget(null)}
                className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {busy ? "Menyimpan..." : "Konfirmasi & Finalisasi Nota"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
