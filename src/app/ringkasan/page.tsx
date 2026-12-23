"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  MessageCircle,
  Printer,
  RefreshCw,
} from "lucide-react";
import type { RingkasanIndikatorDapur } from "@/lib/ringkasan";

interface PeriodeOpt {
  id: string;
  kode: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  hariLayanan: number;
}

function formatRp(n: number): string {
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

export default function RingkasanMingguanPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const [periodeList, setPeriodeList] = useState<PeriodeOpt[]>([]);
  const [periodeKode, setPeriodeKode] = useState("");
  const [minggu, setMinggu] = useState<"semua" | "1" | "2">("semua");
  const [rentangLabel, setRentangLabel] = useState("");
  const [items, setItems] = useState<RingkasanIndikatorDapur[]>([]);
  const [whatsapp, setWhatsapp] = useState({ text: "", waUrl: "" });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ minggu });
      if (periodeKode) qs.set("periodeKode", periodeKode);
      const res = await fetch(`/api/ringkasan?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat ringkasan mingguan");

      setPeriodeList(data.periodeList || []);
      setRentangLabel(data.rentangLabel || "");
      setItems(data.items || []);
      setWhatsapp(data.whatsapp || { text: "", waUrl: "" });
      if (!periodeKode && data.activePeriode?.kode) {
        setPeriodeKode(data.activePeriode.kode);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat ringkasan");
    } finally {
      setLoading(false);
    }
  }, [periodeKode, minggu]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleCopyWa() {
    if (!whatsapp.text) return;
    await navigator.clipboard.writeText(whatsapp.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const totalBahayaSemua = items.reduce((acc, i) => acc + i.jumlahTandaBahaya, 0);

  return (
    <AppShell
      title="Ringkasan Mingguan per Dapur"
      subtitle="6 indikator kendali Yayasan (kamus-data Bagian 11) • Dihitung otomatis dari Buku Nota, PM SPS, Log Distribusi, & Status LPDH"
      actions={
        <div className="flex flex-wrap gap-2 print:hidden">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
          </button>
          <button
            type="button"
            disabled={!whatsapp.text}
            onClick={handleCopyWa}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5" /> {copied ? "Tersalin!" : "Salin Teks WA"}
          </button>
          {whatsapp.waUrl && (
            <a
              href={whatsapp.waUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-3.5 w-3.5" /> Kirim WhatsApp
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Ekspor PDF
          </button>
        </div>
      }
    >
      {error && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          {error}
        </div>
      )}

      {/* Filter Periode & Minggu */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-4 flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="flex flex-wrap gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Periode BGN</label>
            <select
              value={periodeKode}
              onChange={(e) => setPeriodeKode(e.target.value)}
              className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            >
              {periodeList.map((p) => (
                <option key={p.id} value={p.kode}>
                  {p.kode} ({p.tanggalMulai} s.d. {p.tanggalSelesai})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Rentang Mingguan</label>
            <select
              value={minggu}
              onChange={(e) => setMinggu(e.target.value as "semua" | "1" | "2")}
              className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            >
              <option value="semua">1 Periode Penuh (2 Minggu / 10 Hari)</option>
              <option value="1">Minggu 1 (Hari 1–7)</option>
              <option value="2">Minggu 2 (Hari 8–Selesai)</option>
            </select>
          </div>
        </div>

        <div
          className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold ${
            totalBahayaSemua > 0
              ? "bg-rose-100 text-rose-900"
              : "bg-emerald-100 text-emerald-900"
          }`}
        >
          {totalBahayaSemua > 0 ? (
            <>
              <AlertTriangle className="h-3.5 w-3.5" /> {totalBahayaSemua} Tanda Bahaya Terdeteksi
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" /> Semua Indikator Dalam Batas Aman
            </>
          )}
        </div>
      </div>

      {/* Header Cetak PDF */}
      <div className="hidden print:block mb-4 border-b border-gray-300 pb-3">
        <div className="text-xs font-bold uppercase text-emerald-800">Yayasan Sinergi Insan Cendekia</div>
        <h2 className="text-lg font-bold">RINGKASAN MINGGUAN PENGENDALIAN DAPUR MBG</h2>
        <div className="text-xs text-gray-600">
          Periode {periodeKode} • {rentangLabel}
        </div>
      </div>

      {/* Kartu per Dapur */}
      {items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-8 text-center text-xs text-[#52635b]">
          {loading ? "Menghitung ringkasan mingguan..." : "Tidak ada data dapur untuk periode ini."}
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((d) => (
            <div
              key={d.dapurKode}
              className={`bg-white rounded-2xl border p-5 ${
                d.jumlahTandaBahaya > 0 ? "border-rose-300" : "border-[#dfe5de]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-[#edf1ec]">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-emerald-100 text-emerald-900 font-bold px-2.5 py-0.5 text-xs">
                      {d.dapurKode}
                    </span>
                    <h3 className="text-base font-bold text-[#14211b]">{d.dapurNama}</h3>
                  </div>
                  <div className="text-[11px] text-[#52635b] mt-0.5">
                    Periode {periodeKode} ({rentangLabel}) • Status Dapur: {d.statusDapur}
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold ${
                    d.jumlahTandaBahaya > 0
                      ? "bg-rose-100 text-rose-800"
                      : "bg-emerald-100 text-emerald-900"
                  }`}
                >
                  {d.jumlahTandaBahaya > 0
                    ? `${d.jumlahTandaBahaya} Tanda Bahaya`
                    : "Aman (0 Tanda Bahaya)"}
                </span>
              </div>

              {/* 6 Indikator Kamus Data Bagian 11 */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div
                  className={`rounded-xl border p-3 ${
                    d.bahayaPmDiAtasSps
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[#e7ece6] bg-[#fafcfa]"
                  }`}
                >
                  <div className="font-semibold text-[11px]">1. PM Diantar vs PM SPS</div>
                  <div className="text-base font-bold font-num mt-1">
                    {d.pmDiantarMaks.toLocaleString("id-ID")} / {d.pmSps.toLocaleString("id-ID")}
                  </div>
                  <div className="text-[11px] mt-0.5">
                    Selisih: <strong>{d.selisihPmDiAtasSps >= 0 ? `+${d.selisihPmDiAtasSps}` : d.selisihPmDiAtasSps}</strong>{" "}
                    (batas &le; 0)
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    d.bahayaSerapanAnggaran
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[#e7ece6] bg-[#fafcfa]"
                  }`}
                >
                  <div className="font-semibold text-[11px]">2. Serapan Anggaran (Pagu Rp 3.000)</div>
                  <div className="text-base font-bold font-num mt-1">{d.serapanAnggaranPct}%</div>
                  <div className="text-[11px] mt-0.5 font-num">
                    {formatRp(d.totalBelanja)} / {formatRp(d.paguAnggaran)}
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    d.bahayaPorsiRelawan
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[#e7ece6] bg-[#fafcfa]"
                  }`}
                >
                  <div className="font-semibold text-[11px]">3. Porsi Insentif Relawan (SDM-REL)</div>
                  <div className="text-base font-bold font-num mt-1">{d.porsiRelawanPct}%</div>
                  <div className="text-[11px] mt-0.5 font-num">
                    {formatRp(d.totalRelawan)} (batas &le; 55%)
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    d.bahayaBelanjaTambahanNaik
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[#e7ece6] bg-[#fafcfa]"
                  }`}
                >
                  <div className="font-semibold text-[11px]">4. Belanja Tambahan vs Total BB</div>
                  <div className="text-base font-bold font-num mt-1">{d.porsiTambahanPct}%</div>
                  <div className="text-[11px] mt-0.5 font-num">
                    {formatRp(d.totalBelanjaTambahan)}
                    {d.porsiTambahanPeriodeLaluPct !== null
                      ? ` (periode lalu: ${d.porsiTambahanPeriodeLaluPct}%)`
                      : ""}
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    d.bahayaNotaTelat
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[#e7ece6] bg-[#fafcfa]"
                  }`}
                >
                  <div className="font-semibold text-[11px]">5. Nota Telat Input (&gt; 2 Hari)</div>
                  <div className="text-base font-bold font-num mt-1">{d.jumlahNotaTelat} nota</div>
                  <div className="text-[11px] mt-0.5">
                    Dari {d.jumlahNota} total nota (batas = 0)
                  </div>
                </div>

                <div
                  className={`rounded-xl border p-3 ${
                    d.bahayaStatusLpdh
                      ? "border-rose-300 bg-rose-50 text-rose-900"
                      : "border-[#e7ece6] bg-[#fafcfa]"
                  }`}
                >
                  <div className="font-semibold text-[11px]">6. Status LPDH Periode Berjalan</div>
                  <div className="text-base font-bold mt-1">{d.statusLpdh}</div>
                  <div className="text-[11px] mt-0.5">
                    {d.bahayaStatusLpdh ? "Belum FINAL pada/lewat akhir periode" : "Terkendali"}
                  </div>
                </div>
              </div>

              {d.daftarTandaBahaya.length > 0 && (
                <div className="mt-3 rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900">
                  <strong>Catatan Merah:</strong> {d.daftarTandaBahaya.join(" • ")}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Pratinjau Teks WhatsApp */}
      {whatsapp.text && (
        <div className="mt-5 bg-white rounded-2xl border border-[#dfe5de] p-4 print:hidden">
          <div className="text-xs font-bold text-[#14211b] mb-2">Pratinjau Ekspor Teks WhatsApp</div>
          <pre className="whitespace-pre-wrap rounded-xl bg-[#f6f8f5] border border-[#e7ece6] p-3 text-[11px] font-mono text-[#14211b]">
            {whatsapp.text}
          </pre>
        </div>
      )}
    </AppShell>
  );
}
