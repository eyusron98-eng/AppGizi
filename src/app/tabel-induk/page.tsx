"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Lock, Plus, RefreshCw, ShieldCheck } from "lucide-react";
import {
  JENIS_PEMASOK_LABELS,
  JENJANG_LABELS,
  STATUS_DAPUR_LABELS,
} from "@/lib/tabel-induk";

type TabId =
  | "entitas"
  | "dapur"
  | "periode"
  | "titik-layanan"
  | "pemasok"
  | "bahan"
  | "pos-biaya";

interface EntitasRow {
  id: string;
  kode: string;
  nama: string;
  bukuSendiri: boolean;
  catatan: string | null;
}

interface DapurRow {
  id: string;
  kode: string;
  namaResmi: string;
  aliasNamaLama: string | null;
  kodeBgn: string | null;
  status: string;
  entitas: { kode: string; nama: string };
  sppg: { code: string; name: string } | null;
}

interface PeriodeRow {
  id: string;
  kode: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  hariLayanan: number;
  catatan: string | null;
}

interface TitikRow {
  id: string;
  kodeTitik: string;
  namaTitik: string;
  jenjang: string;
  pmSps: number;
  spsVersi: string;
  berlakuMulai: string;
  dapur: { kode: string; namaResmi: string };
}

interface PemasokRow {
  id: string;
  kode: string;
  nama: string;
  jenis: string;
  pihakBerelasi: boolean;
  komoditas: string[];
  dapurDilayani: string[];
  catatan: string | null;
}

interface BahanRow {
  id: string;
  kode: string;
  kelompok: string;
  satuanBaku: string;
  keterangan: string | null;
  konversiSatuan: { id: string; satuanPemasok: string; faktorKeSatuanBaku: number; catatan: string | null }[];
}

interface PosBiayaRow {
  id: string;
  kode: string;
  nama: string;
  kelompokPos: string;
  lpdhSheet: string;
  lpdhBaris: number | null;
}

const TABS: { id: TabId; label: string }[] = [
  { id: "entitas", label: "1. Entitas" },
  { id: "dapur", label: "2. Dapur (SPPG)" },
  { id: "periode", label: "3. Periode" },
  { id: "titik-layanan", label: "4. Titik Layanan & PM" },
  { id: "pemasok", label: "5. Pemasok" },
  { id: "bahan", label: "6. Bahan & Konversi" },
  { id: "pos-biaya", label: "7. Pos Biaya (LPDH)" },
];

export default function TabelIndukPage() {
  const [tab, setTab] = useState<TabId>("dapur");
  const [loading, setLoading] = useState(true);
  const [canEdit, setCanEdit] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [entitas, setEntitas] = useState<EntitasRow[]>([]);
  const [dapur, setDapur] = useState<DapurRow[]>([]);
  const [periode, setPeriode] = useState<PeriodeRow[]>([]);
  const [titikLayanan, setTitikLayanan] = useState<TitikRow[]>([]);
  const [pemasok, setPemasok] = useState<PemasokRow[]>([]);
  const [bahan, setBahan] = useState<BahanRow[]>([]);
  const [posBiaya, setPosBiaya] = useState<PosBiayaRow[]>([]);

  // Form tambah cepat (hanya aktif bagi ADMIN_PUSAT)
  const [showAdd, setShowAdd] = useState(false);
  const [periodeForm, setPeriodeForm] = useState({ kode: "", tanggalMulai: "", tanggalSelesai: "", hariLayanan: 10, catatan: "" });
  const [titikForm, setTitikForm] = useState({ kodeTitik: "", dapurKode: "CPK2", namaTitik: "", jenjang: "SD", pmSps: 0, spsVersi: "SPS 3", berlakuMulai: "" });
  const [pemasokForm, setPemasokForm] = useState({ kode: "", nama: "", jenis: "USAHA_UMUM", pihakBerelasi: false, komoditas: "", dapurDilayani: "" });
  const [bahanForm, setBahanForm] = useState({ kode: "", kelompok: "", satuanBaku: "kg", keterangan: "" });
  const [posForm, setPosForm] = useState({ kode: "", nama: "", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: "" });

  async function loadAll() {
    setLoading(true);
    try {
      const res = await fetch("/api/tabel-induk");
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", text: data.error || "Gagal memuat tabel induk" });
      } else {
        setCanEdit(Boolean(data.canEdit));
        setEntitas(data.entitas || []);
        setDapur(data.dapur || []);
        setPeriode(data.periode || []);
        setTitikLayanan(data.titikLayanan || []);
        setPemasok(data.pemasok || []);
        setBahan(data.bahan || []);
        setPosBiaya(data.posBiaya || []);
      }
    } catch {
      setToast({ type: "err", text: "Gagal terhubung ke server" });
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function submitCreate(resource: TabId, payload: Record<string, unknown>) {
    setToast(null);
    const res = await fetch(`/api/tabel-induk/${resource}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const d = await res.json();
    if (!res.ok) {
      setToast({ type: "err", text: d.error || "Gagal menyimpan data" });
      return false;
    }
    setToast({ type: "ok", text: "Data tabel induk berhasil disimpan." });
    setShowAdd(false);
    await loadAll();
    return true;
  }

  return (
    <AppShell
      title="Tabel Induk Bersama"
      subtitle="Referensi kode entitas, dapur SPPG, periode BGN, titik layanan, pemasok, bahan baku, dan pos biaya LPDH"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold text-[#14211b] hover:bg-[#f7f8f5] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Muat Ulang
          </button>
          {canEdit && ["periode", "titik-layanan", "pemasok", "bahan", "pos-biaya"].includes(tab) && (
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0b3d26] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> {showAdd ? "Tutup Form" : "Tambah Baris"}
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {/* Banner hak akses */}
        <div
          className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
            canEdit
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-amber-200 bg-amber-50 text-amber-900"
          }`}
        >
          {canEdit ? <ShieldCheck className="h-4 w-4 shrink-0" /> : <Lock className="h-4 w-4 shrink-0" />}
          <span>
            {canEdit
              ? "Mode Admin Pusat: Anda berwenang menambah dan memperbarui 7 tabel induk. Kode internal dapur bersifat tetap."
              : "Mode Baca Saja: Hanya Admin Pusat yang dapat mengubah tabel induk. Data dapur dan titik layanan disaring sesuai cakupan akun Anda."}
          </span>
        </div>

        {toast && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-medium ${
              toast.type === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {toast.text}
          </div>
        )}

        {/* Tab Navigasi 7 Tabel Induk */}
        <div className="flex flex-wrap gap-1.5 border-b border-[#dfe5de] pb-2">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setShowAdd(false);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                tab === t.id
                  ? "bg-[#0f5132] text-white"
                  : "bg-white text-[#52635b] border border-[#dfe5de] hover:bg-[#f7f8f5]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Form tambah baris khusus ADMIN_PUSAT */}
        {canEdit && showAdd && tab === "periode" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCreate("periode", { ...periodeForm, hariLayanan: Number(periodeForm.hariLayanan) });
            }}
            className="bg-white rounded-2xl border border-emerald-200 p-4 grid sm:grid-cols-5 gap-3"
          >
            <input required placeholder="Kode (mis. 2026-33)" value={periodeForm.kode} onChange={(e) => setPeriodeForm({ ...periodeForm, kode: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required type="date" value={periodeForm.tanggalMulai} onChange={(e) => setPeriodeForm({ ...periodeForm, tanggalMulai: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required type="date" value={periodeForm.tanggalSelesai} onChange={(e) => setPeriodeForm({ ...periodeForm, tanggalSelesai: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input type="number" min={1} max={31} value={periodeForm.hariLayanan} onChange={(e) => setPeriodeForm({ ...periodeForm, hariLayanan: Number(e.target.value) })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl bg-[#0f5132] text-white text-xs font-semibold px-4 py-2 cursor-pointer">Simpan Periode</button>
          </form>
        )}

        {canEdit && showAdd && tab === "titik-layanan" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCreate("titik-layanan", { ...titikForm, pmSps: Number(titikForm.pmSps) });
            }}
            className="bg-white rounded-2xl border border-emerald-200 p-4 grid sm:grid-cols-4 gap-3"
          >
            <input required placeholder="Kode Titik (CPK2-S03)" value={titikForm.kodeTitik} onChange={(e) => setTitikForm({ ...titikForm, kodeTitik: e.target.value.toUpperCase() })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <select value={titikForm.dapurKode} onChange={(e) => setTitikForm({ ...titikForm, dapurKode: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs">
              {dapur.map((d) => <option key={d.id} value={d.kode}>{d.kode} — {d.namaResmi}</option>)}
            </select>
            <input required placeholder="Nama Sekolah / Posyandu" value={titikForm.namaTitik} onChange={(e) => setTitikForm({ ...titikForm, namaTitik: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <select value={titikForm.jenjang} onChange={(e) => setTitikForm({ ...titikForm, jenjang: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs">
              {Object.entries(JENJANG_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input required type="number" min={0} placeholder="Jumlah PM SPS" value={titikForm.pmSps} onChange={(e) => setTitikForm({ ...titikForm, pmSps: Number(e.target.value) })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required placeholder="Versi SPS (SPS 3)" value={titikForm.spsVersi} onChange={(e) => setTitikForm({ ...titikForm, spsVersi: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required type="date" value={titikForm.berlakuMulai} onChange={(e) => setTitikForm({ ...titikForm, berlakuMulai: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl bg-[#0f5132] text-white text-xs font-semibold px-4 py-2 cursor-pointer">Simpan Titik</button>
          </form>
        )}

        {canEdit && showAdd && tab === "pemasok" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCreate("pemasok", {
                kode: pemasokForm.kode.toUpperCase(),
                nama: pemasokForm.nama,
                jenis: pemasokForm.jenis,
                pihakBerelasi: pemasokForm.pihakBerelasi,
                komoditas: pemasokForm.komoditas.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
                dapurDilayani: pemasokForm.dapurDilayani.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean),
              });
            }}
            className="bg-white rounded-2xl border border-emerald-200 p-4 grid sm:grid-cols-3 gap-3"
          >
            <input required placeholder="Kode (SUP-006)" value={pemasokForm.kode} onChange={(e) => setPemasokForm({ ...pemasokForm, kode: e.target.value.toUpperCase() })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required placeholder="Nama Usaha Pemasok" value={pemasokForm.nama} onChange={(e) => setPemasokForm({ ...pemasokForm, nama: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <select value={pemasokForm.jenis} onChange={(e) => setPemasokForm({ ...pemasokForm, jenis: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs">
              {Object.entries(JENIS_PEMASOK_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input placeholder="Komoditas (mis. SYR, BUA)" value={pemasokForm.komoditas} onChange={(e) => setPemasokForm({ ...pemasokForm, komoditas: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input placeholder="Dapur dilayani (mis. MKS, CPK2)" value={pemasokForm.dapurDilayani} onChange={(e) => setPemasokForm({ ...pemasokForm, dapurDilayani: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs text-[#14211b]">
                <input type="checkbox" checked={pemasokForm.pihakBerelasi} onChange={(e) => setPemasokForm({ ...pemasokForm, pihakBerelasi: e.target.checked })} />
                Pihak Berelasi
              </label>
              <button type="submit" className="rounded-xl bg-[#0f5132] text-white text-xs font-semibold px-4 py-2 cursor-pointer">Simpan</button>
            </div>
          </form>
        )}

        {canEdit && showAdd && tab === "bahan" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCreate("bahan", bahanForm);
            }}
            className="bg-white rounded-2xl border border-emerald-200 p-4 grid sm:grid-cols-4 gap-3"
          >
            <input required placeholder="Kode (mis. KCG)" value={bahanForm.kode} onChange={(e) => setBahanForm({ ...bahanForm, kode: e.target.value.toUpperCase() })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required placeholder="Kelompok Bahan" value={bahanForm.kelompok} onChange={(e) => setBahanForm({ ...bahanForm, kelompok: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required placeholder="Satuan Baku (kg/liter/potong)" value={bahanForm.satuanBaku} onChange={(e) => setBahanForm({ ...bahanForm, satuanBaku: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <button type="submit" className="rounded-xl bg-[#0f5132] text-white text-xs font-semibold px-4 py-2 cursor-pointer">Simpan Bahan</button>
          </form>
        )}

        {canEdit && showAdd && tab === "pos-biaya" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitCreate("pos-biaya", {
                ...posForm,
                lpdhBaris: posForm.lpdhBaris ? Number(posForm.lpdhBaris) : null,
              });
            }}
            className="bg-white rounded-2xl border border-emerald-200 p-4 grid sm:grid-cols-5 gap-3"
          >
            <input required placeholder="Kode (OP-LAIN2)" value={posForm.kode} onChange={(e) => setPosForm({ ...posForm, kode: e.target.value.toUpperCase() })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <input required placeholder="Nama Pos LPDH" value={posForm.nama} onChange={(e) => setPosForm({ ...posForm, nama: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            <select value={posForm.kelompokPos} onChange={(e) => setPosForm({ ...posForm, kelompokPos: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs">
              {["BB", "OP-GAS", "OP-BBM", "OP-UTL", "OP-LAIN", "SDM-REL", "SDM-PIC", "SDM-BPJS", "FAS-SEWA"].map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <select value={posForm.lpdhSheet} onChange={(e) => setPosForm({ ...posForm, lpdhSheet: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-xs">
              {["B_BahanBaku", "C_Operasional", "C1_Relawan", "D_Insentif"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button type="submit" className="rounded-xl bg-[#0f5132] text-white text-xs font-semibold px-4 py-2 cursor-pointer">Simpan Pos</button>
          </form>
        )}

        {/* Tabel Data */}
        <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-x-auto">
          {loading ? (
            <div className="p-8 text-center text-xs text-[#52635b]">Memuat data tabel induk...</div>
          ) : tab === "entitas" ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode</th><th className="p-3">Entitas</th><th className="p-3">Buku Sendiri</th><th className="p-3">Catatan</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {entitas.map((e) => (
                  <tr key={e.id}><td className="p-3 font-mono font-bold">{e.kode}</td><td className="p-3 font-medium">{e.nama}</td><td className="p-3">{e.bukuSendiri ? "Ya" : "Tidak"}</td><td className="p-3 text-[#52635b]">{e.catatan || "-"}</td></tr>
                ))}
              </tbody>
            </table>
          ) : tab === "dapur" ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode</th><th className="p-3">Nama Resmi</th><th className="p-3">Alias Lama</th><th className="p-3">Kode BGN</th><th className="p-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {dapur.map((d) => (
                  <tr key={d.id}>
                    <td className="p-3 font-mono font-bold">{d.kode}</td>
                    <td className="p-3 font-medium">{d.namaResmi}</td>
                    <td className="p-3 text-[#52635b]">{d.aliasNamaLama || "-"}</td>
                    <td className="p-3 font-mono">{d.kodeBgn || <span className="text-amber-700">(belum diisi)</span>}</td>
                    <td className="p-3">{STATUS_DAPUR_LABELS[d.status] || d.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "periode" ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode Periode</th><th className="p-3">Tanggal Mulai</th><th className="p-3">Tanggal Selesai</th><th className="p-3">Hari Layanan</th><th className="p-3">Catatan</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {periode.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-mono font-bold">{p.kode}</td>
                    <td className="p-3">{p.tanggalMulai.slice(0, 10)}</td>
                    <td className="p-3">{p.tanggalSelesai.slice(0, 10)}</td>
                    <td className="p-3">{p.hariLayanan} hari</td>
                    <td className="p-3 text-[#52635b]">{p.catatan || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "titik-layanan" ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode Titik</th><th className="p-3">Dapur</th><th className="p-3">Nama Titik</th><th className="p-3">Jenjang</th><th className="p-3 text-right">PM SPS</th><th className="p-3">Versi SPS</th><th className="p-3">Berlaku Mulai</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {titikLayanan.map((t) => (
                  <tr key={t.id}>
                    <td className="p-3 font-mono font-bold">{t.kodeTitik}</td>
                    <td className="p-3 font-mono">{t.dapur.kode}</td>
                    <td className="p-3 font-medium">{t.namaTitik}</td>
                    <td className="p-3">{JENJANG_LABELS[t.jenjang] || t.jenjang}</td>
                    <td className="p-3 text-right font-mono">{t.pmSps.toLocaleString("id-ID")}</td>
                    <td className="p-3">{t.spsVersi}</td>
                    <td className="p-3">{t.berlakuMulai.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "pemasok" ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode</th><th className="p-3">Nama Usaha</th><th className="p-3">Jenis</th><th className="p-3">Pihak Berelasi</th><th className="p-3">Komoditas</th><th className="p-3">Dapur Dilayani</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {pemasok.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-mono font-bold">{p.kode}</td>
                    <td className="p-3 font-medium">{p.nama}</td>
                    <td className="p-3">{JENIS_PEMASOK_LABELS[p.jenis] || p.jenis}</td>
                    <td className="p-3">{p.pihakBerelasi ? <span className="rounded-full bg-amber-100 text-amber-900 px-2 py-0.5 font-semibold">Ya</span> : "Tidak"}</td>
                    <td className="p-3 font-mono">{p.komoditas.join(", ") || "-"}</td>
                    <td className="p-3 font-mono">{p.dapurDilayani.join(", ") || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : tab === "bahan" ? (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode</th><th className="p-3">Kelompok</th><th className="p-3">Satuan Baku</th><th className="p-3">Konversi Satuan Pemasok</th><th className="p-3">Keterangan</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {bahan.map((b) => (
                  <tr key={b.id}>
                    <td className="p-3 font-mono font-bold">{b.kode}</td>
                    <td className="p-3 font-medium capitalize">{b.kelompok}</td>
                    <td className="p-3 font-mono">{b.satuanBaku}</td>
                    <td className="p-3 text-[#52635b]">
                      {b.konversiSatuan.length > 0
                        ? b.konversiSatuan.map((k) => `1 ${k.satuanPemasok} = ${k.faktorKeSatuanBaku} ${b.satuanBaku}`).join("; ")
                        : "-"}
                    </td>
                    <td className="p-3 text-[#52635b]">{b.keterangan || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-[#52635b]">
                <tr><th className="p-3">Kode Pos</th><th className="p-3">Nama Pos LPDH</th><th className="p-3">Kelompok</th><th className="p-3">Sheet LPDH</th><th className="p-3">Baris</th></tr>
              </thead>
              <tbody className="divide-y divide-[#eef1ed]">
                {posBiaya.map((p) => (
                  <tr key={p.id}>
                    <td className="p-3 font-mono font-bold">{p.kode}</td>
                    <td className="p-3 font-medium">{p.nama}</td>
                    <td className="p-3 font-mono">{p.kelompokPos}</td>
                    <td className="p-3 font-mono">{p.lpdhSheet}</td>
                    <td className="p-3 font-mono">{p.lpdhBaris ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </AppShell>
  );
}
