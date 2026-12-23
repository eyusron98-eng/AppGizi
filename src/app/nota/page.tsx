"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  GitBranchPlus,
  Lock,
  Plus,
  ReceiptText,
  RefreshCw,
  Search,
  Upload,
  X,
} from "lucide-react";
import { ROLE_LABELS } from "@/lib/constants";
import { JENIS_NOTA_LABELS, STATUS_NOTA_LABELS } from "@/lib/nota";

interface DapurOption {
  id: string;
  kode: string;
  namaResmi: string;
  status: string;
}

interface PeriodeOption {
  id: string;
  kode: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  hariLayanan: number;
}

interface PemasokOption {
  id: string;
  kode: string;
  nama: string;
  jenis: string;
  pihakBerelasi: boolean;
}

interface BahanOption {
  id: string;
  kode: string;
  kelompok: string;
  satuanBaku: string;
  konversiSatuan: { id: string; satuanPemasok: string; faktorKeSatuanBaku: number }[];
}

interface PosBiayaOption {
  id: string;
  kode: string;
  nama: string;
  kelompokPos: string;
  lpdhSheet: string;
}

interface NotaBuktiMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

interface NotaRow {
  id: string;
  noNota: string;
  tglBelanja: string;
  tglInput: string;
  isTelat: boolean;
  selisihHariInput: number;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  jenis: "RUTIN" | "TAMBAHAN";
  pencatatPeran: string;
  status: "DRAF" | "FINAL" | "KOREKSI";
  koreksiDariId: string | null;
  koreksiDariNoNota: string | null;
  alasanKoreksi: string | null;
  keterangan: string | null;
  periode: { id: string; kode: string };
  dapur: { id: string; kode: string; namaResmi: string };
  pemasok: { id: string; kode: string; nama: string; pihakBerelasi: boolean };
  bahan: { id: string; kode: string; kelompok: string; satuanBaku: string } | null;
  posBiaya: { id: string; kode: string; nama: string; kelompokPos: string };
  pencatat: { id: string; name: string; role: string };
  buktiList: NotaBuktiMeta[];
  koreksiList: { id: string; noNota: string; total: number; alasanKoreksi: string | null }[];
}

interface CsvPreviewRow {
  rowNumber: number;
  noNota: string | null;
  tglBelanja: string;
  periodeKode: string;
  dapurKode: string;
  pemasokKode: string;
  bahanKode: string | null;
  posBiayaKode: string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  jenis: "RUTIN" | "TAMBAHAN";
  isTelat: boolean;
  selisihHariInput: number;
  isDuplicate: boolean;
  duplicateReason: string | null;
  warnings: string[];
  errors: string[];
}

interface CsvPreviewResponse {
  format: "KAMUS_DATA" | "TEMPLAT_SHEET";
  summary: {
    totalParsed: number;
    siapImpor: number;
    duplikatDilewati: number;
    barisError: number;
    totalNominalSiapImpor: number;
  };
  parseErrors: { rowNumber: number; message: string }[];
  rows: CsvPreviewRow[];
}

function formatRp(val: number): string {
  const prefix = val < 0 ? "-Rp " : "Rp ";
  return `${prefix}${Math.abs(val).toLocaleString("id-ID")}`;
}

function formatTgl(iso: string): string {
  if (!iso) return "-";
  return iso.slice(0, 10);
}

function todayIsoWib(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

function diffDaysFromToday(tglIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tglIso)) return 0;
  const today = new Date(`${todayIsoWib()}T00:00:00.000Z`).getTime();
  const target = new Date(`${tglIso}T00:00:00.000Z`).getTime();
  return Math.floor((today - target) / 86_400_000);
}

type ActiveTab = "daftar" | "tambah" | "impor";

export default function NotaPage() {
  const [tab, setTab] = useState<ActiveTab>("daftar");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [permissions, setPermissions] = useState({
    canCreate: false,
    canKoreksi: false,
    canImport: false,
  });
  const [summary, setSummary] = useState({
    totalNota: 0,
    totalNominal: 0,
    jumlahTelat: 0,
    jumlahDraf: 0,
    jumlahFinal: 0,
    jumlahKoreksi: 0,
  });
  const [notaList, setNotaList] = useState<NotaRow[]>([]);
  const [options, setOptions] = useState<{
    dapurList: DapurOption[];
    periodeList: PeriodeOption[];
    pemasokList: PemasokOption[];
    bahanList: BahanOption[];
    posBiayaList: PosBiayaOption[];
  }>({
    dapurList: [],
    periodeList: [],
    pemasokList: [],
    bahanList: [],
    posBiayaList: [],
  });

  // Filter daftar
  const [filterDapur, setFilterDapur] = useState("");
  const [filterPeriode, setFilterPeriode] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterTelatOnly, setFilterTelatOnly] = useState(false);
  const [searchQ, setSearchQ] = useState("");

  // Form tambah nota baru
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    dapurKode: "",
    periodeKode: "",
    tglBelanja: todayIsoWib(),
    pemasokKode: "",
    noNota: "",
    posBiayaKode: "BB",
    bahanKode: "",
    uraian: "",
    qty: "1",
    satuan: "kg",
    hargaSatuan: "",
    jenis: "RUTIN" as "RUTIN" | "TAMBAHAN",
    status: "DRAF" as "DRAF" | "FINAL",
    keterangan: "",
  });
  const [formBuktiFile, setFormBuktiFile] = useState<File | null>(null);

  // Modal koreksi (tidak ada hapus)
  const [koreksiTarget, setKoreksiTarget] = useState<NotaRow | null>(null);
  const [koreksiForm, setKoreksiForm] = useState({
    qty: "",
    hargaSatuan: "",
    alasanKoreksi: "",
    keterangan: "",
  });

  // Modal unggah bukti untuk nota eksisting
  const [uploadBuktiTarget, setUploadBuktiTarget] = useState<NotaRow | null>(null);
  const [uploadBuktiFile, setUploadBuktiFile] = useState<File | null>(null);

  // State impor CSV
  const [csvText, setCsvText] = useState("");
  const [csvDefaults, setCsvDefaults] = useState({
    dapurKode: "",
    periodeKode: "",
    pemasokKode: "",
    posBiayaKode: "BB",
    defaultBahanKode: "",
    statusAwal: "DRAF" as "DRAF" | "FINAL",
  });
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResponse | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterDapur) qs.set("dapurKode", filterDapur);
      if (filterPeriode) qs.set("periodeKode", filterPeriode);
      if (filterStatus) qs.set("status", filterStatus);
      if (filterTelatOnly) qs.set("telatOnly", "true");
      if (searchQ.trim()) qs.set("q", searchQ.trim());

      const res = await fetch(`/api/nota?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat data nota");

      setPermissions(data.permissions);
      setSummary(data.summary);
      setNotaList(data.notaList || []);
      setOptions(data.options);

      // Isi default dapur/periode/pemasok sekali saja jika masih kosong
      setForm((prev) => ({
        ...prev,
        dapurKode: prev.dapurKode || data.options.dapurList?.[0]?.kode || "",
        periodeKode: prev.periodeKode || data.options.periodeList?.[0]?.kode || "",
        pemasokKode: prev.pemasokKode || data.options.pemasokList?.[0]?.kode || "",
      }));
      setCsvDefaults((prev) => ({
        ...prev,
        dapurKode: prev.dapurKode || data.options.dapurList?.[0]?.kode || "",
        periodeKode: prev.periodeKode || data.options.periodeList?.[0]?.kode || "",
        pemasokKode: prev.pemasokKode || data.options.pemasokList?.[0]?.kode || "",
      }));
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal memuat nota" });
    } finally {
      setLoading(false);
    }
  }, [filterDapur, filterPeriode, filterStatus, filterTelatOnly, searchQ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedPemasok = useMemo(
    () => options.pemasokList.find((p) => p.kode === form.pemasokKode) || null,
    [options.pemasokList, form.pemasokKode]
  );

  const selectedBahan = useMemo(
    () => options.bahanList.find((b) => b.kode === form.bahanKode) || null,
    [options.bahanList, form.bahanKode]
  );

  const selectedPosBiaya = useMemo(
    () => options.posBiayaList.find((p) => p.kode === form.posBiayaKode) || null,
    [options.posBiayaList, form.posBiayaKode]
  );

  const previewTotalForm = useMemo(() => {
    const q = Number(String(form.qty).replace(",", "."));
    const h = Number(String(form.hargaSatuan).replace(/\./g, ""));
    if (!Number.isFinite(q) || !Number.isFinite(h) || q <= 0 || h < 0) return 0;
    return Math.round(q * h);
  }, [form.qty, form.hargaSatuan]);

  const selisihHariForm = useMemo(() => diffDaysFromToday(form.tglBelanja), [form.tglBelanja]);

  async function handleCreateNota(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setSubmitting(true);
    try {
      const qtyNum = Number(String(form.qty).replace(",", "."));
      const hargaNum = Math.round(Number(String(form.hargaSatuan).replace(/\./g, "")));
      const idempotencyKey = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

      const res = await fetch("/api/nota", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noNota: form.noNota.trim() || null,
          tglBelanja: form.tglBelanja,
          periodeKode: form.periodeKode,
          dapurKode: form.dapurKode,
          pemasokKode: form.pemasokKode,
          bahanKode: form.bahanKode || null,
          posBiayaKode: form.posBiayaKode,
          uraian: form.uraian,
          qty: qtyNum,
          satuan: form.satuan,
          hargaSatuan: hargaNum,
          jenis: form.jenis,
          status: form.status,
          keterangan: form.keterangan || null,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan nota");

      // Jika ada foto bukti dipilih, langsung unggah ke penyimpanan privat
      if (formBuktiFile && data.nota?.id) {
        const fd = new FormData();
        fd.append("file", formBuktiFile);
        const upRes = await fetch(`/api/nota/${data.nota.id}/bukti`, {
          method: "POST",
          body: fd,
        });
        if (!upRes.ok) {
          const upErr = await upRes.json().catch(() => ({}));
          setMessage({
            type: "err",
            text: `Nota ${data.nota.noNota} tersimpan, tetapi bukti gagal diunggah: ${upErr.error || "Format/ukuran tidak sesuai"}`,
          });
          setFormBuktiFile(null);
          await loadData();
          setTab("daftar");
          return;
        }
      }

      setMessage({
        type: "ok",
        text: `Nota ${data.nota.noNota} berhasil dicatat (${formatRp(data.nota.total)})${data.nota.isTelat ? " — DITANDAI TELAT > 2 HARI" : ""}.`,
      });
      setForm((prev) => ({
        ...prev,
        noNota: "",
        uraian: "",
        qty: "1",
        hargaSatuan: "",
        keterangan: "",
      }));
      setFormBuktiFile(null);
      await loadData();
      setTab("daftar");
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal menyimpan nota" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFinalisasi(nota: NotaRow) {
    setMessage(null);
    try {
      const res = await fetch(`/api/nota/${nota.id}/finalisasi`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memfinalisasi nota");
      setMessage({ type: "ok", text: `Nota ${nota.noNota} berhasil difinalisasi (FINAL).` });
      await loadData();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal finalisasi" });
    }
  }

  async function handleSubmitKoreksi(e: React.FormEvent) {
    e.preventDefault();
    if (!koreksiTarget) return;
    setMessage(null);
    setSubmitting(true);
    try {
      const qtyNum = Number(String(koreksiForm.qty).replace(",", "."));
      const hargaNum = Math.round(Number(String(koreksiForm.hargaSatuan).replace(/\./g, "")));
      const res = await fetch(`/api/nota/${koreksiTarget.id}/koreksi`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          qty: qtyNum,
          hargaSatuan: hargaNum,
          alasanKoreksi: koreksiForm.alasanKoreksi,
          keterangan: koreksiForm.keterangan || null,
          idempotencyKey: `kor-${koreksiTarget.id}-${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal membuat koreksi nota");
      setMessage({
        type: "ok",
        text: `Baris koreksi ${data.nota.noNota} dibuat menunjuk nota asal ${koreksiTarget.noNota}. Nota asal tetap tersimpan.`,
      });
      setKoreksiTarget(null);
      await loadData();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal mencatat koreksi" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadBuktiExisting(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadBuktiTarget || !uploadBuktiFile) return;
    setMessage(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("file", uploadBuktiFile);
      const res = await fetch(`/api/nota/${uploadBuktiTarget.id}/bukti`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengunggah bukti privat");
      setMessage({
        type: "ok",
        text: `Bukti privat (${data.bukti.fileName}) tersimpan untuk nota ${uploadBuktiTarget.noNota}.`,
      });
      setUploadBuktiTarget(null);
      setUploadBuktiFile(null);
      await loadData();
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal unggah bukti" });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCsvPreview() {
    setMessage(null);
    setCsvBusy(true);
    setCsvPreview(null);
    try {
      const res = await fetch("/api/nota/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "preview", csvText, ...csvDefaults }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memeriksa berkas CSV");
      setCsvPreview(data);
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal pratinjau CSV" });
    } finally {
      setCsvBusy(false);
    }
  }

  async function handleCsvCommit() {
    setMessage(null);
    setCsvBusy(true);
    try {
      const res = await fetch("/api/nota/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "commit", csvText, ...csvDefaults }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal mengimpor CSV");
      setMessage({
        type: "ok",
        text: `Impor CSV selesai: ${data.importedCount} nota tersimpan, ${data.skippedDuplicates} duplikat dilewati.`,
      });
      setCsvPreview(null);
      setCsvText("");
      await loadData();
      setTab("daftar");
    } catch (err) {
      setMessage({ type: "err", text: err instanceof Error ? err.message : "Gagal impor CSV" });
    } finally {
      setCsvBusy(false);
    }
  }

  return (
    <AppShell
      title="Nota Belanja Dapur (SPPG)"
      subtitle="Buku nota terstandar kamus data • Tanpa hapus (koreksi = baris baru) • Bukti foto privat • Deteksi otomatis telat > 2 hari"
      actions={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold text-[#14211b] hover:bg-[#f6f8f5] cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} /> Muat Ulang
          </button>
          {permissions.canCreate && (
            <button
              type="button"
              onClick={() => setTab("tambah")}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0c4128] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Catat Nota
            </button>
          )}
        </div>
      }
    >
      {/* Banner Pesan */}
      {message && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-xs font-medium flex items-center justify-between gap-2 ${
            message.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{message.text}</span>
          <button type="button" onClick={() => setMessage(null)} className="cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Kartu Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b]">Total Nota Tersaring</div>
          <div className="text-2xl font-bold text-[#14211b] font-num mt-1">{summary.totalNota}</div>
          <div className="text-[11px] text-[#52635b] mt-1">
            Draf: {summary.jumlahDraf} • Final: {summary.jumlahFinal} • Koreksi: {summary.jumlahKoreksi}
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b]">Total Nominal Netto</div>
          <div className="text-xl font-bold text-emerald-900 font-num mt-1">
            {formatRp(summary.totalNominal)}
          </div>
          <div className="text-[11px] text-[#52635b] mt-1">Termasuk penyesuaian baris koreksi</div>
        </div>
        <div
          className={`rounded-2xl border p-4 ${
            summary.jumlahTelat > 0
              ? "border-rose-300 bg-rose-50/70"
              : "border-[#dfe5de] bg-white"
          }`}
        >
          <div className="text-[11px] font-semibold text-[#52635b] flex items-center gap-1">
            <AlertTriangle
              className={`h-3.5 w-3.5 ${summary.jumlahTelat > 0 ? "text-rose-600" : "text-emerald-700"}`}
            />
            Nota Telat (&gt; 2 Hari)
          </div>
          <div
            className={`text-2xl font-bold font-num mt-1 ${
              summary.jumlahTelat > 0 ? "text-rose-700" : "text-[#14211b]"
            }`}
          >
            {summary.jumlahTelat}
          </div>
          <div className="text-[11px] text-[#52635b] mt-1">tgl_input - tgl_belanja &gt; 2 hari</div>
        </div>
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-4">
          <div className="text-[11px] font-semibold text-[#52635b] flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-emerald-700" /> Aturan Buku Dapur
          </div>
          <div className="text-xs font-bold text-[#14211b] mt-1.5">
            Tidak ada hapus • Bukti privat
          </div>
          <div className="text-[11px] text-[#52635b] mt-1">
            Terpisah dari buku modal Koperasi ISS
          </div>
        </div>
      </div>

      {/* Tab Navigasi */}
      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setTab("daftar")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
            tab === "daftar"
              ? "bg-[#0f5132] text-white"
              : "bg-white border border-[#dfe5de] text-[#14211b] hover:bg-[#f6f8f5]"
          }`}
        >
          <ReceiptText className="h-3.5 w-3.5" /> Daftar Nota ({summary.totalNota})
        </button>
        {permissions.canCreate && (
          <button
            type="button"
            onClick={() => setTab("tambah")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              tab === "tambah"
                ? "bg-[#0f5132] text-white"
                : "bg-white border border-[#dfe5de] text-[#14211b] hover:bg-[#f6f8f5]"
            }`}
          >
            <Plus className="h-3.5 w-3.5" /> Catat Nota Baru
          </button>
        )}
        {permissions.canImport && (
          <button
            type="button"
            onClick={() => setTab("impor")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              tab === "impor"
                ? "bg-[#0f5132] text-white"
                : "bg-white border border-[#dfe5de] text-[#14211b] hover:bg-[#f6f8f5]"
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Impor CSV (Uji Coba Dapur)
          </button>
        )}
      </div>

      {/* TAB 1: DAFTAR NOTA */}
      {tab === "daftar" && (
        <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
          <div className="p-4 border-b border-[#dfe5de] grid grid-cols-1 md:grid-cols-6 gap-2.5 bg-[#f9faf8]">
            <div className="relative md:col-span-2">
              <Search className="h-3.5 w-3.5 text-[#52635b] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="Cari no nota, uraian, pemasok..."
                className="w-full rounded-xl border border-[#dfe5de] bg-white pl-8 pr-3 py-2 text-xs"
              />
            </div>
            <select
              value={filterDapur}
              onChange={(e) => setFilterDapur(e.target.value)}
              className="rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs"
            >
              <option value="">Semua Dapur (Hak Akses)</option>
              {options.dapurList.map((d) => (
                <option key={d.id} value={d.kode}>
                  {d.kode} — {d.namaResmi}
                </option>
              ))}
            </select>
            <select
              value={filterPeriode}
              onChange={(e) => setFilterPeriode(e.target.value)}
              className="rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs"
            >
              <option value="">Semua Periode</option>
              {options.periodeList.map((p) => (
                <option key={p.id} value={p.kode}>
                  {p.kode}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs"
            >
              <option value="">Semua Status</option>
              <option value="DRAF">Draf</option>
              <option value="FINAL">Final</option>
              <option value="KOREKSI">Koreksi</option>
            </select>
            <label className="inline-flex items-center gap-2 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={filterTelatOnly}
                onChange={(e) => setFilterTelatOnly(e.target.checked)}
              />
              Hanya Telat (&gt;2 hr)
            </label>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f4f7f4] text-[#52635b] border-b border-[#dfe5de]">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">No Nota &amp; Tanggal</th>
                  <th className="px-3 py-2.5 font-semibold">Dapur / Periode</th>
                  <th className="px-3 py-2.5 font-semibold">Pemasok &amp; Pos</th>
                  <th className="px-3 py-2.5 font-semibold">Bahan &amp; Uraian</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Qty × Harga = Total</th>
                  <th className="px-3 py-2.5 font-semibold">Status &amp; Bukti Privat</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#edf1ec]">
                {notaList.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-[#52635b]">
                      {loading ? "Memuat data nota..." : "Belum ada nota belanja untuk filter ini."}
                    </td>
                  </tr>
                ) : (
                  notaList.map((n) => (
                    <tr key={n.id} className="hover:bg-[#fafcfa]">
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-mono font-bold text-[#14211b]">{n.noNota}</div>
                        <div className="text-[11px] text-[#52635b] mt-0.5">
                          Belanja: <span className="font-num">{formatTgl(n.tglBelanja)}</span>
                        </div>
                        <div className="text-[11px] text-[#52635b]">
                          Input: <span className="font-num">{formatTgl(n.tglInput)}</span>
                        </div>
                        {n.isTelat && (
                          <span className="inline-flex items-center gap-1 mt-1 rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold">
                            <AlertTriangle className="h-3 w-3" /> Telat +{n.selisihHariInput} hr
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span className="inline-block rounded-md bg-emerald-50 text-emerald-900 font-bold px-2 py-0.5 text-[11px]">
                          {n.dapur.kode}
                        </span>
                        <div className="text-[11px] text-[#52635b] font-num mt-1">{n.periode.kode}</div>
                        <div className="text-[10px] text-[#52635b] mt-0.5">
                          {ROLE_LABELS[n.pencatatPeran] || n.pencatatPeran}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="font-semibold text-[#14211b]">
                          {n.pemasok.kode} — {n.pemasok.nama}
                        </div>
                        {n.pemasok.pihakBerelasi && (
                          <span className="inline-block mt-0.5 rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 text-[10px] font-semibold">
                            Pihak Berelasi (KOP)
                          </span>
                        )}
                        <div className="text-[11px] text-[#52635b] mt-1">
                          {n.posBiaya.kode} • {JENIS_NOTA_LABELS[n.jenis] || n.jenis}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top max-w-[230px]">
                        <div className="font-semibold text-[#14211b]">{n.uraian}</div>
                        {n.bahan && (
                          <div className="text-[11px] text-emerald-800 mt-0.5">
                            [{n.bahan.kode}] {n.bahan.kelompok}
                          </div>
                        )}
                        {n.koreksiDariNoNota && (
                          <div className="text-[11px] text-purple-800 mt-1">
                            Koreksi dari: <span className="font-mono font-semibold">{n.koreksiDariNoNota}</span>
                            {n.alasanKoreksi ? ` (${n.alasanKoreksi})` : ""}
                          </div>
                        )}
                        {n.keterangan && (
                          <div className="text-[11px] text-[#52635b] mt-0.5">{n.keterangan}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top text-right font-num">
                        <div className="text-[11px] text-[#52635b]">
                          {n.qty.toLocaleString("id-ID")} {n.satuan} × {formatRp(n.hargaSatuan)}
                        </div>
                        <div
                          className={`text-sm font-bold mt-0.5 ${
                            n.total < 0 ? "text-purple-800" : "text-[#14211b]"
                          }`}
                        >
                          {formatRp(n.total)}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            n.status === "FINAL"
                              ? "bg-emerald-100 text-emerald-900"
                              : n.status === "KOREKSI"
                                ? "bg-purple-100 text-purple-900"
                                : "bg-amber-100 text-amber-900"
                          }`}
                        >
                          {STATUS_NOTA_LABELS[n.status] || n.status}
                        </span>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {n.buktiList.length > 0 ? (
                            n.buktiList.map((b) => (
                              <a
                                key={b.id}
                                href={`/api/nota/${n.id}/bukti?buktiId=${b.id}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100"
                              >
                                <Eye className="h-3 w-3" /> Bukti Privat
                              </a>
                            ))
                          ) : (
                            <span className="text-[10px] text-amber-700">Belum ada foto bukti</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top text-right">
                        <div className="flex flex-col items-end gap-1">
                          {permissions.canCreate && (
                            <button
                              type="button"
                              onClick={() => {
                                setUploadBuktiTarget(n);
                                setUploadBuktiFile(null);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#dfe5de] px-2 py-1 text-[11px] font-semibold text-[#14211b] hover:bg-[#f4f7f4] cursor-pointer"
                            >
                              <Upload className="h-3 w-3" /> Unggah Bukti
                            </button>
                          )}
                          {permissions.canCreate && n.status === "DRAF" && (
                            <button
                              type="button"
                              onClick={() => handleFinalisasi(n)}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Finalisasi
                            </button>
                          )}
                          {permissions.canKoreksi && n.status !== "KOREKSI" && (
                            <button
                              type="button"
                              onClick={() => {
                                setKoreksiTarget(n);
                                setKoreksiForm({
                                  qty: String(-n.qty),
                                  hargaSatuan: String(n.hargaSatuan),
                                  alasanKoreksi: "",
                                  keterangan: "",
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-purple-300 bg-purple-50 px-2 py-1 text-[11px] font-semibold text-purple-900 hover:bg-purple-100 cursor-pointer"
                            >
                              <GitBranchPlus className="h-3 w-3" /> Koreksi
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CATAT NOTA BARU */}
      {tab === "tambah" && permissions.canCreate && (
        <form
          onSubmit={handleCreateNota}
          className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-4 max-w-3xl"
        >
          <h2 className="text-base font-bold text-[#14211b]">Catat Nota Belanja Harian</h2>

          {selisihHariForm > 2 && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>
                <strong>Peringatan telat input:</strong> tanggal belanja terpaut{" "}
                <strong>{selisihHariForm} hari</strong> dari hari ini (&gt; 2 hari). Nota ini akan
                otomatis ditandai <strong>TELAT</strong> pada ringkasan mingguan.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Dapur (SPPG)</label>
              <select
                required
                value={form.dapurKode}
                onChange={(e) => setForm({ ...form, dapurKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                {options.dapurList.map((d) => (
                  <option key={d.id} value={d.kode}>
                    {d.kode} — {d.namaResmi}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Periode BGN</label>
              <select
                required
                value={form.periodeKode}
                onChange={(e) => setForm({ ...form, periodeKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                {options.periodeList.map((p) => (
                  <option key={p.id} value={p.kode}>
                    {p.kode} ({formatTgl(p.tanggalMulai)} s.d. {formatTgl(p.tanggalSelesai)})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                Tanggal Belanja (Barang Diterima)
              </label>
              <input
                required
                type="date"
                value={form.tglBelanja}
                onChange={(e) => setForm({ ...form, tglBelanja: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Pemasok</label>
              <select
                required
                value={form.pemasokKode}
                onChange={(e) => setForm({ ...form, pemasokKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                {options.pemasokList.map((p) => (
                  <option key={p.id} value={p.kode}>
                    {p.kode} — {p.nama} {p.pihakBerelasi ? "(Pihak Berelasi)" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                {selectedPemasok?.pihakBerelasi
                  ? "Nomor Faktur Koperasi (wajib sama dengan faktur)"
                  : "Nomor Nota (kosongkan untuk otomatis DAPUR-YYYYMMDD-SUP-###-##)"}
              </label>
              <input
                value={form.noNota}
                required={Boolean(selectedPemasok?.pihakBerelasi)}
                onChange={(e) => setForm({ ...form, noNota: e.target.value })}
                placeholder={
                  selectedPemasok?.pihakBerelasi ? "Contoh: KOP-20261216-001" : "Otomatis jika dikosongkan"
                }
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Pos Biaya (LPDH)</label>
              <select
                required
                value={form.posBiayaKode}
                onChange={(e) => setForm({ ...form, posBiayaKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                {options.posBiayaList.map((p) => (
                  <option key={p.id} value={p.kode}>
                    {p.kode} — {p.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                Kode Bahan {selectedPosBiaya?.kelompokPos === "BB" ? "(wajib untuk BB)" : "(opsional)"}
              </label>
              <select
                required={selectedPosBiaya?.kelompokPos === "BB"}
                value={form.bahanKode}
                onChange={(e) => {
                  const b = options.bahanList.find((x) => x.kode === e.target.value);
                  setForm({
                    ...form,
                    bahanKode: e.target.value,
                    satuan: b ? b.satuanBaku : form.satuan,
                  });
                }}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                <option value="">-- Pilih Bahan --</option>
                {options.bahanList.map((b) => (
                  <option key={b.id} value={b.kode}>
                    {b.kode} — {b.kelompok} ({b.satuanBaku})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Jenis Belanja</label>
              <select
                value={form.jenis}
                onChange={(e) => setForm({ ...form, jenis: e.target.value as "RUTIN" | "TAMBAHAN" })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                <option value="RUTIN">Rutin</option>
                <option value="TAMBAHAN">Tambahan</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Uraian Barang / Jasa</label>
            <input
              required
              value={form.uraian}
              onChange={(e) => setForm({ ...form, uraian: e.target.value })}
              placeholder="Contoh: Beras Medium 50 kg / Gas LPG 12 kg"
              className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Kuantitas (Qty)</label>
              <input
                required
                type="number"
                step="any"
                min="0.001"
                value={form.qty}
                onChange={(e) => setForm({ ...form, qty: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Satuan</label>
              <input
                required
                list="satuan-konversi-list"
                value={form.satuan}
                onChange={(e) => setForm({ ...form, satuan: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              />
              <datalist id="satuan-konversi-list">
                {selectedBahan && <option value={selectedBahan.satuanBaku} />}
                {selectedBahan?.konversiSatuan.map((k) => (
                  <option key={k.id} value={k.satuanPemasok} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Harga Satuan (Rp)</label>
              <input
                required
                type="number"
                min="0"
                step="1"
                value={form.hargaSatuan}
                onChange={(e) => setForm({ ...form, hargaSatuan: e.target.value })}
                placeholder="14500"
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Perkiraan Total</label>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-900 font-num">
                {formatRp(previewTotalForm)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                Foto Bukti Nota / Barang (Privat, maks 2 MB: JPG/PNG/WebP/PDF)
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                onChange={(e) => setFormBuktiFile(e.target.files?.[0] || null)}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Status Awal</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as "DRAF" | "FINAL" })}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              >
                <option value="DRAF">Draf (dapat difinalisasi nanti)</option>
                <option value="FINAL">Final (langsung terkunci)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#52635b] mb-1">Keterangan (opsional)</label>
            <input
              value={form.keterangan}
              onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
              placeholder="Mis. jumlah butir telur atau catatan penerimaan"
              className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTab("daftar")}
              className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-[#0f5132] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0c4128] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? "Menyimpan..." : "Simpan Nota"}
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: IMPOR CSV */}
      {tab === "impor" && permissions.canImport && (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#14211b]">Impor CSV Nota (1 Dapur)</h2>
              <p className="text-xs text-[#52635b] mt-0.5">
                Mendukung <strong>Format Kamus Data</strong> maupun ekspor CSV dari{" "}
                <strong>Templat Nota Sheet</strong> (No Faktur, Tanggal, Nama Barang, Banyak, Harga,
                Jumlah). Selalu jalankan Pratinjau terlebih dahulu; duplikat dilewati otomatis.
              </p>
            </div>
            <a
              href="/api/nota/template-csv"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
            >
              <Download className="h-3.5 w-3.5" /> Unduh Templat CSV Standar
            </a>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Dapur Target</label>
              <select
                value={csvDefaults.dapurKode}
                onChange={(e) => setCsvDefaults({ ...csvDefaults, dapurKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
              >
                {options.dapurList.map((d) => (
                  <option key={d.id} value={d.kode}>
                    {d.kode}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Periode Bawaan</label>
              <select
                value={csvDefaults.periodeKode}
                onChange={(e) => setCsvDefaults({ ...csvDefaults, periodeKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
              >
                {options.periodeList.map((p) => (
                  <option key={p.id} value={p.kode}>
                    {p.kode}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Pemasok Bawaan</label>
              <select
                value={csvDefaults.pemasokKode}
                onChange={(e) => setCsvDefaults({ ...csvDefaults, pemasokKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
              >
                {options.pemasokList.map((p) => (
                  <option key={p.id} value={p.kode}>
                    {p.kode} — {p.nama}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Pos Biaya Bawaan</label>
              <select
                value={csvDefaults.posBiayaKode}
                onChange={(e) => setCsvDefaults({ ...csvDefaults, posBiayaKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
              >
                {options.posBiayaList.map((p) => (
                  <option key={p.id} value={p.kode}>
                    {p.kode}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Bahan Bawaan (opsional)</label>
              <select
                value={csvDefaults.defaultBahanKode}
                onChange={(e) => setCsvDefaults({ ...csvDefaults, defaultBahanKode: e.target.value })}
                className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
              >
                <option value="">-- Sesuai CSV --</option>
                {options.bahanList.map((b) => (
                  <option key={b.id} value={b.kode}>
                    {b.kode} — {b.kelompok}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Status Hasil Impor</label>
              <select
                value={csvDefaults.statusAwal}
                onChange={(e) =>
                  setCsvDefaults({ ...csvDefaults, statusAwal: e.target.value as "DRAF" | "FINAL" })
                }
                className="w-full rounded-xl border border-[#dfe5de] px-2.5 py-2 text-xs"
              >
                <option value="DRAF">Draf</option>
                <option value="FINAL">Final</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setCsvText(await f.text());
                  setCsvPreview(null);
                }
              }}
              className="block text-xs"
            />
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setCsvPreview(null);
              }}
              placeholder="Pilih berkas .csv di atas atau tempel isi CSV di sini..."
              className="w-full rounded-xl border border-[#dfe5de] p-3 font-mono text-[11px]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={csvBusy || !csvText.trim()}
              onClick={handleCsvPreview}
              className="rounded-xl border border-[#0f5132] bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 cursor-pointer"
            >
              {csvBusy ? "Memeriksa..." : "1. Pratinjau & Validasi (Dry-Run)"}
            </button>
            {csvPreview && csvPreview.summary.siapImpor > 0 && csvPreview.summary.barisError === 0 && (
              <button
                type="button"
                disabled={csvBusy}
                onClick={handleCsvCommit}
                className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0c4128] disabled:opacity-50 cursor-pointer"
              >
                {csvBusy
                  ? "Mengimpor..."
                  : `2. Simpan ${csvPreview.summary.siapImpor} Nota (${formatRp(csvPreview.summary.totalNominalSiapImpor)})`}
              </button>
            )}
          </div>

          {csvPreview && (
            <div className="space-y-3 pt-2 border-t border-[#dfe5de]">
              <div className="flex flex-wrap gap-3 text-xs">
                <span>
                  Format terdeteksi: <strong>{csvPreview.format}</strong>
                </span>
                <span className="text-emerald-800 font-semibold">
                  Siap impor: {csvPreview.summary.siapImpor}
                </span>
                <span className="text-amber-800 font-semibold">
                  Duplikat dilewati: {csvPreview.summary.duplikatDilewati}
                </span>
                <span className="text-rose-700 font-semibold">
                  Error: {csvPreview.summary.barisError}
                </span>
              </div>

              {csvPreview.parseErrors.length > 0 && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-900 space-y-1">
                  {csvPreview.parseErrors.map((pe, idx) => (
                    <div key={idx}>
                      Baris {pe.rowNumber}: {pe.message}
                    </div>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto border border-[#dfe5de] rounded-xl">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-[#f4f7f4] text-[#52635b]">
                    <tr>
                      <th className="px-2.5 py-2">Brs</th>
                      <th className="px-2.5 py-2">Tanggal &amp; No Nota</th>
                      <th className="px-2.5 py-2">Uraian &amp; Bahan</th>
                      <th className="px-2.5 py-2 text-right">Qty × Harga = Total</th>
                      <th className="px-2.5 py-2">Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#edf1ec]">
                    {csvPreview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-2.5 py-2 font-num">{r.rowNumber}</td>
                        <td className="px-2.5 py-2">
                          <div className="font-num">{r.tglBelanja}</div>
                          <div className="font-mono text-[10px] text-[#52635b]">
                            {r.noNota || "(otomatis)"}
                          </div>
                        </td>
                        <td className="px-2.5 py-2">
                          <div className="font-semibold">{r.uraian}</div>
                          <div className="text-[10px] text-[#52635b]">
                            {r.dapurKode} • {r.periodeKode} • {r.pemasokKode} • {r.posBiayaKode}
                            {r.bahanKode ? ` • ${r.bahanKode}` : ""}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 text-right font-num">
                          {r.qty} {r.satuan} × {formatRp(r.hargaSatuan)} ={" "}
                          <strong>{formatRp(r.total)}</strong>
                        </td>
                        <td className="px-2.5 py-2">
                          {r.errors.length > 0 ? (
                            <div className="text-rose-700 font-semibold">{r.errors.join("; ")}</div>
                          ) : r.isDuplicate ? (
                            <span className="rounded bg-amber-100 text-amber-900 px-1.5 py-0.5 font-semibold">
                              Duplikat ({r.duplicateReason})
                            </span>
                          ) : (
                            <span className="rounded bg-emerald-100 text-emerald-900 px-1.5 py-0.5 font-semibold">
                              Siap Impor{r.isTelat ? " (Telat >2 hr)" : ""}
                            </span>
                          )}
                          {r.warnings.length > 0 && (
                            <div className="text-[10px] text-amber-800 mt-0.5">{r.warnings.join(" ")}</div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL BUAT KOREKSI (APPEND-ONLY) */}
      {koreksiTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleSubmitKoreksi}
            className="bg-white rounded-2xl max-w-lg w-full p-5 space-y-3 shadow-xl"
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-[#14211b]">
                Buat Baris Koreksi untuk {koreksiTarget.noNota}
              </h3>
              <button type="button" onClick={() => setKoreksiTarget(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="rounded-xl bg-[#f6f8f5] border border-[#dfe5de] p-3 text-xs text-[#52635b]">
              <div>
                Nota asal: <strong>{koreksiTarget.uraian}</strong> ({koreksiTarget.qty}{" "}
                {koreksiTarget.satuan} × {formatRp(koreksiTarget.hargaSatuan)} ={" "}
                <strong>{formatRp(koreksiTarget.total)}</strong>)
              </div>
              <div className="mt-1">
                Nota asal tidak dihapus. Masukkan kuantitas negatif (mis. <code>-{koreksiTarget.qty}</code>)
                untuk pembatalan penuh atau selisih penyesuaian.
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">
                  Qty Penyesuaian (boleh negatif)
                </label>
                <input
                  required
                  type="number"
                  step="any"
                  value={koreksiForm.qty}
                  onChange={(e) => setKoreksiForm({ ...koreksiForm, qty: e.target.value })}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">
                  Harga Satuan (Rp)
                </label>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={koreksiForm.hargaSatuan}
                  onChange={(e) => setKoreksiForm({ ...koreksiForm, hargaSatuan: e.target.value })}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                Alasan Koreksi (wajib, min 5 karakter)
              </label>
              <textarea
                required
                minLength={5}
                rows={2}
                value={koreksiForm.alasanKoreksi}
                onChange={(e) => setKoreksiForm({ ...koreksiForm, alasanKoreksi: e.target.value })}
                placeholder="Contoh: Salah catat berat terima, seharusnya 20 kg bukan 25 kg"
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setKoreksiTarget(null)}
                className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Menyimpan..." : "Simpan Baris Koreksi"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL UNGGAH BUKTI PRIVAT */}
      {uploadBuktiTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleUploadBuktiExisting}
            className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3 shadow-xl"
          >
            <div className="flex justify-between items-center">
              <h3 className="text-sm font-bold text-[#14211b]">
                Unggah Bukti Privat — {uploadBuktiTarget.noNota}
              </h3>
              <button type="button" onClick={() => setUploadBuktiTarget(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-[#52635b]">
              Berkas disimpan di penyimpanan privat terautentikasi (bukan tautan publik). Format:
              JPEG, PNG, WebP, atau PDF (maks. 2 MB).
            </p>
            <input
              required
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setUploadBuktiFile(e.target.files?.[0] || null)}
              className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setUploadBuktiTarget(null)}
                className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting || !uploadBuktiFile}
                className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0c4128] disabled:opacity-50 cursor-pointer"
              >
                {submitting ? "Mengunggah..." : "Simpan Bukti Privat"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
