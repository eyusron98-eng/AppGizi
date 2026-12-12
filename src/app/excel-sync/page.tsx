"use client";

import React, { useEffect, useState } from "react";
import {
  FileSpreadsheet,
  Upload,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Database,
  Building2,
  ChefHat,
  ArrowRight,
  Table2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { SYNC_FIELDS, type SyncEntityType } from "@/lib/excel-sync";

interface InspectResult {
  fileName: string;
  sheetNames: string[];
  activeSheet: string;
  headerRowNumber: number;
  headers: string[];
  suggestedMapping: Record<string, string>;
  previewRows: Record<string, string>[];
  totalRows: number;
}

interface SyncResult {
  created: number;
  updated: number;
  skipped: number;
  errors: string[];
}

const ENTITY_CARDS: {
  type: SyncEntityType;
  title: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    type: "foods",
    title: "Master Bahan Pangan (TKPI / DKBM)",
    desc: "Sinkronkan tabel komposisi zat gizi per 100g, BDD%, dan faktor konversi dari Excel Anda.",
    icon: Database,
  },
  {
    type: "organizations",
    title: "Unit SPPG & Dapur Produksi",
    desc: "Import atau perbarui daftar SPPG, penanggung jawab, serta daftar dapur & kapasitas harian.",
    icon: Building2,
  },
  {
    type: "kitchen_logs",
    title: "Rekap Catatan Gizi Harian Dapur",
    desc: "Tarik rekap harian dari Excel dapur dan hitung otomatis % AKG & status kepatuhan MBG.",
    icon: ChefHat,
  },
];

export default function ExcelSyncPage() {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [entityType, setEntityType] = useState<SyncEntityType>("foods");
  const [file, setFile] = useState<File | null>(null);
  const [inspectData, setInspectData] = useState<InspectResult | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [loadingInspect, setLoadingInspect] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUserRole(d?.user?.role || ""))
      .catch(() => setUserRole(""));
  }, []);

  async function inspectExcel(selectedFile: File, type: SyncEntityType, sheetName?: string) {
    setLoadingInspect(true);
    setErrorMsg("");
    setSyncResult(null);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      fd.append("type", type);
      if (sheetName) fd.append("sheetName", sheetName);

      const res = await fetch("/api/excel-sync/inspect", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal membaca file Excel");
        setInspectData(null);
      } else {
        setInspectData(data);
        setMapping(data.suggestedMapping || {});
      }
    } catch {
      setErrorMsg("Terjadi kesalahan saat mengunggah file Excel.");
    } finally {
      setLoadingInspect(false);
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    inspectExcel(f, entityType);
  }

  function handleChangeType(newType: SyncEntityType) {
    setEntityType(newType);
    setSyncResult(null);
    if (file) {
      inspectExcel(file, newType, inspectData?.activeSheet);
    }
  }

  async function handleRunSync() {
    if (!file || !inspectData) return;

    const requiredFields = SYNC_FIELDS[entityType].filter((f) => f.required);
    const missing = requiredFields.filter((f) => !mapping[f.key]);
    if (missing.length > 0) {
      setErrorMsg(`Kolom wajib belum dipetakan: ${missing.map((m) => m.label).join(", ")}`);
      return;
    }

    setSyncing(true);
    setErrorMsg("");
    setSyncResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("type", entityType);
      fd.append("sheetName", inspectData.activeSheet);
      fd.append("headerRowNumber", String(inspectData.headerRowNumber));
      fd.append("mapping", JSON.stringify(mapping));

      const res = await fetch("/api/excel-sync/import", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Sinkronisasi gagal");
      } else {
        setSyncResult(data);
      }
    } catch {
      setErrorMsg("Gagal mengirim permintaan sinkronisasi ke server.");
    } finally {
      setSyncing(false);
    }
  }

  if (userRole !== null && userRole !== "ADMIN_PUSAT") {
    return (
      <AppShell
        title="Sinkronisasi Excel (.xlsx)"
        subtitle="Sinkronisasi data Excel massal khusus akun Admin Pusat"
      >
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-10 text-center max-w-lg mx-auto space-y-3">
          <AlertCircle className="h-9 w-9 text-amber-600 mx-auto" />
          <h2 className="text-base font-bold text-[#14211b]">Akses Khusus Admin Pusat</h2>
          <p className="text-xs text-[#52635b]">
            Menu Sinkronisasi Excel hanya tersedia untuk akun Admin Pusat. Untuk mengunduh laporan Excel per SPPG, silakan gunakan halaman <strong>Handbook &amp; Laporan SPPG</strong>.
          </p>
        </div>
      </AppShell>
    );
  }

  const fields = SYNC_FIELDS[entityType];

  return (
    <AppShell
      title="Sinkronisasi Excel (.xlsx)"
      subtitle="Import data langsung dari file Excel yang sudah ada dengan pemetaan kolom otomatis, atau export seluruh data ke Excel"
      actions={
        <a
          id="btn-export-full-excel"
          href="/api/excel-sync/export-all"
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors"
        >
          <Download className="h-4 w-4" /> Export Seluruh Data (.xlsx)
        </a>
      }
    >
      {/* Step 1: Entity Type Selection */}
      <div className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold text-[#14211b]">1. Pilih Jenis Data yang Ingin Disinkronkan</h2>
          <a
            id="btn-download-template"
            href={`/api/excel-sync/template?type=${entityType}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-semibold text-emerald-900 transition-colors"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" /> Unduh Template Excel ({entityType})
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {ENTITY_CARDS.map((card) => {
            const Icon = card.icon;
            const selected = entityType === card.type;
            return (
              <button
                key={card.type}
                type="button"
                onClick={() => handleChangeType(card.type)}
                className={`text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                  selected
                    ? "border-emerald-700 bg-emerald-50/60 shadow-xs"
                    : "border-[#dfe5de] bg-white hover:bg-[#f9faf8]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`h-9 w-9 rounded-xl flex items-center justify-center ${
                      selected ? "bg-[#0f5132] text-white" : "bg-[#f1f4ee] text-emerald-800"
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div className="text-sm font-bold text-[#14211b]">{card.title}</div>
                </div>
                <p className="mt-2 text-xs text-[#52635b] leading-relaxed">{card.desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Upload .xlsx File */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 mb-6">
        <h2 className="text-sm font-bold text-[#14211b] mb-3">2. Unggah File Excel (.xlsx) Anda</h2>
        <label
          htmlFor="input-excel-file"
          className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#cbd5cb] hover:border-emerald-700 bg-[#f9faf8] hover:bg-emerald-50/30 px-6 py-8 text-center transition-colors cursor-pointer"
        >
          <Upload className="h-8 w-8 text-emerald-700 mb-2" />
          <div className="text-sm font-bold text-[#14211b]">
            {file ? file.name : "Klik untuk memilih file Excel (.xlsx)"}
          </div>
          <p className="mt-1 text-xs text-[#52635b]">
            Mendukung file Excel multi-sheet dengan rumus maupun format kolom sendiri (otomatis dipetakan)
          </p>
          <input
            id="input-excel-file"
            type="file"
            accept=".xlsx"
            onChange={handleFileChange}
            className="hidden"
          />
        </label>

        {loadingInspect && (
          <div className="mt-3 text-xs font-semibold text-emerald-800 flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Membaca struktur sheet &amp; memetakan kolom Excel...
          </div>
        )}

        {errorMsg && (
          <div className="mt-4 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs font-medium text-red-700 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {errorMsg}
          </div>
        )}

        {syncResult && (
          <div className="mt-4 rounded-xl bg-emerald-50 border border-emerald-200 p-4 space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
              <CheckCircle2 className="h-4.5 w-4.5" /> Sinkronisasi Excel Selesai!
            </div>
            <div className="grid grid-cols-3 gap-3 text-center font-num text-xs">
              <div className="rounded-lg bg-white border border-emerald-200 p-2.5">
                <div className="text-[#52635b] font-sans">Data Baru Ditambahkan</div>
                <div className="text-lg font-extrabold text-emerald-800 mt-0.5">{syncResult.created}</div>
              </div>
              <div className="rounded-lg bg-white border border-emerald-200 p-2.5">
                <div className="text-[#52635b] font-sans">Data Diperbarui</div>
                <div className="text-lg font-extrabold text-sky-800 mt-0.5">{syncResult.updated}</div>
              </div>
              <div className="rounded-lg bg-white border border-emerald-200 p-2.5">
                <div className="text-[#52635b] font-sans">Baris Dilewati</div>
                <div className="text-lg font-extrabold text-amber-700 mt-0.5">{syncResult.skipped}</div>
              </div>
            </div>
            {syncResult.errors.length > 0 && (
              <div className="rounded-lg bg-white border border-amber-200 p-3 text-xs text-amber-900 max-h-36 overflow-y-auto">
                <div className="font-bold mb-1">Catatan Baris:</div>
                {syncResult.errors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Step 3: Smart Column Mapping & Preview */}
      {inspectData && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Column Mapper */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#14211b]">3. Pemetaan Kolom Excel</h2>
              <select
                value={inspectData.activeSheet}
                onChange={(e) => file && inspectExcel(file, entityType, e.target.value)}
                className="rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1 text-xs font-semibold"
              >
                {inspectData.sheetNames.map((sn) => (
                  <option key={sn} value={sn}>
                    Sheet: {sn}
                  </option>
                ))}
              </select>
            </div>

            <p className="text-xs text-[#52635b]">
              Kolom otomatis dicocokkan dari baris header ke-{inspectData.headerRowNumber}. Sesuaikan jika nama kolom di Excel Anda berbeda.
            </p>

            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {fields.map((field) => (
                <div key={field.key} className="grid grid-cols-12 items-center gap-2 text-xs">
                  <div className="col-span-5 font-semibold text-[#14211b]">
                    {field.label}
                    {field.required && <span className="text-red-600 ml-0.5">*</span>}
                  </div>
                  <div className="col-span-1 flex justify-center text-[#52635b]">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </div>
                  <div className="col-span-6">
                    <select
                      value={mapping[field.key] || ""}
                      onChange={(e) => setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))}
                      className={`w-full rounded-lg border px-2.5 py-1.5 text-xs ${
                        field.required && !mapping[field.key]
                          ? "border-red-300 bg-red-50/40"
                          : "border-[#dfe5de] bg-[#f9faf8]"
                      }`}
                    >
                      <option value="">-- Abaikan --</option>
                      {inspectData.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ))}
            </div>

            <button
              id="btn-run-excel-sync"
              type="button"
              disabled={syncing}
              onClick={handleRunSync}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing
                ? "Menyinkronkan Data..."
                : `Sinkronkan ${inspectData.totalRows} Baris ke Database`}
            </button>
          </div>

          {/* Live Preview Table */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-[#dfe5de] p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Table2 className="h-4.5 w-4.5 text-emerald-700" />
                <h2 className="text-sm font-bold text-[#14211b]">
                  Pratinjau Data Sheet &ldquo;{inspectData.activeSheet}&rdquo;
                </h2>
              </div>
              <span className="text-xs font-num text-[#52635b]">
                Menampilkan {inspectData.previewRows.length} dari <strong>{inspectData.totalRows}</strong> baris
              </span>
            </div>

            <div className="overflow-x-auto border border-[#dfe5de] rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-[11px] font-semibold text-[#52635b]">
                  <tr>
                    {inspectData.headers.map((h) => (
                      <th key={h} className="py-2 px-3 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec]">
                  {inspectData.previewRows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#f9faf8]">
                      {inspectData.headers.map((h) => (
                        <td key={h} className="py-2 px-3 whitespace-nowrap max-w-[200px] truncate">
                          {row[h] || "—"}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
