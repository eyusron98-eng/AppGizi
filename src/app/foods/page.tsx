"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Search, Plus, Upload, X, CheckCircle2, AlertCircle } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { FoodSourceBadge } from "@/components/StatusBadge";
import { FOOD_CATEGORY_LABELS, FOOD_SOURCE_LABELS } from "@/lib/constants";

interface FoodRecord {
  id: string;
  code: string;
  name: string;
  category: string;
  source: string;
  sourceYear: number | null;
  bddPct: number;
  rawToCookedFactor: number;
  energi: number;
  protein: number;
  lemak: number;
  karbohidrat: number;
  serat: number;
  kalsium: number;
  besi: number;
  natrium: number;
  zinc: number;
  vitA: number;
  vitB1: number;
  vitB2: number;
  vitB3: number;
  vitC: number;
  notes: string | null;
  urtConversions: { id: string; unitName: string; gramsPerUnit: number }[];
}

const SAMPLE_CSV = `code,name,category,source,bddPct,rawToCookedFactor,energi,protein,lemak,karbohidrat,serat,kalsium,besi,natrium,zinc,vitA,vitC
TKPI-Z001,Ikan Nila Segar,HEWANI_IKAN,TKPI,80,1.3,96,20.1,1.7,0,0,14,0.6,52,0.4,10,0
ING-Z002,Biskuit Gandum Fortifikasi (ING),KEMASAN_ING,CUSTOM_ING,100,1.0,440,8.5,14.0,70.0,4.2,180,4.5,240,2.1,120,0`;

export default function FoodsDatabasePage() {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [foods, setFoods] = useState<FoodRecord[]>([]);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [source, setSource] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setUserRole(d?.user?.role || ""))
      .catch(() => setUserRole(""));
  }, []);

  // Add form state
  const [form, setForm] = useState({
    name: "",
    category: "KEMASAN_ING",
    source: "CUSTOM_ING",
    sourceYear: 2019,
    servingBasisGrams: 100,
    bddPct: 100,
    rawToCookedFactor: 1.0,
    energi: 0,
    protein: 0,
    lemak: 0,
    karbohidrat: 0,
    serat: 0,
    kalsium: 0,
    besi: 0,
    natrium: 0,
    zinc: 0,
    vitA: 0,
    vitB1: 0,
    vitB2: 0,
    vitB3: 0,
    vitC: 0,
    urtUnitName: "",
    urtGramsPerUnit: 0,
    notes: "",
  });

  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [submitting, setSubmitting] = useState(false);

  const loadFoods = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (category) params.set("category", category);
    if (source) params.set("source", source);
    const res = await fetch(`/api/foods?${params.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setFoods(d.foods || []);
    }
  }, [q, category, source]);

  useEffect(() => {
    if (userRole !== "ADMIN_PUSAT") return;
    const timer = setTimeout(() => loadFoods(), 180);
    return () => clearTimeout(timer);
  }, [loadFoods, userRole]);

  async function handleAddFood(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setToast(null);
    try {
      const payload = {
        ...form,
        sourceYear: form.source === "TKPI" ? form.sourceYear : null,
        urts:
          form.urtUnitName.trim() && form.urtGramsPerUnit > 0
            ? [{ unitName: form.urtUnitName.trim(), gramsPerUnit: form.urtGramsPerUnit }]
            : [],
      };
      const res = await fetch("/api/foods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) {
        setToast({ type: "err", text: d.error || "Gagal menyimpan bahan" });
      } else {
        setShowAdd(false);
        setToast({ type: "ok", text: `Bahan "${d.food.name}" berhasil ditambahkan!` });
        loadFoods();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleImportCsv(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setToast(null);
    try {
      const res = await fetch("/api/foods/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText }),
      });
      const d = await res.json();
      if (!res.ok) {
        setToast({ type: "err", text: d.error || "Gagal import CSV" });
      } else {
        setShowImport(false);
        setToast({ type: "ok", text: `Berhasil mengimpor ${d.imported} bahan pangan ke database!` });
        loadFoods();
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (userRole !== null && userRole !== "ADMIN_PUSAT") {
    return (
      <AppShell
        title="Database Bahan Pangan (TKPI / DKBM)"
        subtitle="Pengelolaan master bahan pangan khusus akun Admin Pusat"
      >
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-10 text-center max-w-lg mx-auto space-y-3">
          <AlertCircle className="h-9 w-9 text-amber-600 mx-auto" />
          <h2 className="text-base font-bold text-[#14211b]">Akses Khusus Admin Pusat</h2>
          <p className="text-xs text-[#52635b]">
            Menu pengelolaan Database TKPI / DKBM hanya tersedia untuk akun Admin Pusat. Data TKPI tetap otomatis digunakan pada halaman Konfirmasi AG, Kalkulator, dan Pencatatan Dapur.
          </p>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell
      title="Database Bahan Pangan (TKPI 2017 & 2019 / DKBM / ING)"
      subtitle="Master komposisi zat gizi lengkap (Makro, Serat, Mineral & Vitamin A/B1/B2/B3/C) per 100g BDD, faktor Fk, dan URT"
      actions={
        <>
          <button
            id="btn-import-csv"
            type="button"
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#14211b] cursor-pointer"
          >
            <Upload className="h-4 w-4 text-emerald-700" /> Import CSV
          </button>
          <button
            id="btn-add-food"
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-3.5 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
          >
            <Plus className="h-4 w-4" /> Tambah Bahan / ING
          </button>
        </>
      }
    >
      {toast && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium flex items-center gap-2 ${
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {toast.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {toast.text}
        </div>
      )}

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            id="input-search-foods"
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari nama atau kode bahan (misal: Ayam Tanpa Tulang, Tepung, Ikan Mujair, Susu UHT)..."
            className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
        >
          <option value="">Semua Kategori</option>
          {Object.entries(FOOD_CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value)}
          className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
        >
          <option value="">Semua Sumber</option>
          {Object.entries(FOOD_SOURCE_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <span className="text-xs font-num text-[#52635b]">
          <strong>{foods.length}</strong> bahan
        </span>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-[11px] font-semibold text-[#52635b]">
              <tr>
                <th className="py-3 px-4">Bahan Pangan &amp; URT</th>
                <th className="py-3 px-2">Sumber</th>
                <th className="py-3 px-2 text-right">BDD / Fk</th>
                <th className="py-3 px-2 text-right">Energi</th>
                <th className="py-3 px-2 text-right">Prot</th>
                <th className="py-3 px-2 text-right">Lemak</th>
                <th className="py-3 px-2 text-right">Karbo</th>
                <th className="py-3 px-2 text-right">Serat</th>
                <th className="py-3 px-2 text-right">Fe / Ca</th>
                <th className="py-3 px-4 text-right">Vit A / B1-B2-B3 / C</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ec]">
              {foods.map((f) => (
                <tr key={f.id} className="hover:bg-[#f9faf8]">
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-[#14211b]">{f.name}</div>
                    <div className="text-[11px] text-[#52635b] flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span className="font-num">{f.code}</span>
                      <span>• {FOOD_CATEGORY_LABELS[f.category] || f.category}</span>
                      {f.urtConversions.map((u) => (
                        <span
                          key={u.id}
                          className="rounded bg-[#eef2ec] px-1.5 py-0.5 text-[10px] font-num text-[#14211b]"
                        >
                          1 {u.unitName} = {u.gramsPerUnit}g
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-2.5 px-2">
                    <FoodSourceBadge source={f.source} year={f.sourceYear} />
                  </td>
                  <td className="py-2.5 px-2 text-right font-num">
                    {f.bddPct}% / {f.rawToCookedFactor}
                  </td>
                  <td className="py-2.5 px-2 text-right font-num font-bold text-[#14211b]">{f.energi}</td>
                  <td className="py-2.5 px-2 text-right font-num">{f.protein}g</td>
                  <td className="py-2.5 px-2 text-right font-num">{f.lemak}g</td>
                  <td className="py-2.5 px-2 text-right font-num">{f.karbohidrat}g</td>
                  <td className="py-2.5 px-2 text-right font-num">{f.serat}g</td>
                  <td className="py-2.5 px-2 text-right font-num whitespace-nowrap">
                    {f.besi} / {f.kalsium}mg
                  </td>
                  <td className="py-2.5 px-4 text-right font-num whitespace-nowrap text-[11px]">
                    <div>A:{f.vitA} • C:{f.vitC}</div>
                    <div className="text-[10px] text-[#52635b]">
                      B:{f.vitB1}/{f.vitB2}/{f.vitB3}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Food / ING Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleAddFood}
            className="bg-white rounded-2xl border border-[#dfe5de] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#14211b]">Tambah Bahan Pangan / Label ING Kemasan</h3>
                <p className="text-xs text-[#52635b]">
                  Jika menginput dari label kemasan (misal takaran saji 125 ml), isi Takaran Saji lalu sistem otomatis menormalisasi ke per 100g.
                </p>
              </div>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 rounded-lg hover:bg-[#f1f4ee]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Nama Bahan / Produk</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Contoh: Susu UHT Cokelat Kotak 125ml"
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Kategori</label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                >
                  {Object.entries(FOOD_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Sumber Data</label>
                  <select
                    value={form.source}
                    onChange={(e) => setForm({ ...form, source: e.target.value })}
                    className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                  >
                    {Object.entries(FOOD_SOURCE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                {form.source === "TKPI" && (
                  <div>
                    <label className="block text-xs font-semibold text-[#52635b] mb-1">Tahun TKPI</label>
                    <select
                      value={form.sourceYear}
                      onChange={(e) => setForm({ ...form, sourceYear: Number(e.target.value) })}
                      className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm font-num"
                    >
                      <option value={2019}>2019</option>
                      <option value={2017}>2017</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">
                  Takaran Saji Input (g / ml) — Default 100
                </label>
                <input
                  type="number"
                  min={1}
                  value={form.servingBasisGrams}
                  onChange={(e) => setForm({ ...form, servingBasisGrams: Number(e.target.value) || 100 })}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm font-num"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">BDD (%)</label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={form.bddPct}
                    onChange={(e) => setForm({ ...form, bddPct: Number(e.target.value) || 100 })}
                    className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm font-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Faktor Fk</label>
                  <input
                    type="number"
                    step={0.05}
                    value={form.rawToCookedFactor}
                    onChange={(e) => setForm({ ...form, rawToCookedFactor: Number(e.target.value) || 1 })}
                    className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm font-num"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { key: "energi", label: "Energi (kkal)" },
                { key: "protein", label: "Protein (g)" },
                { key: "lemak", label: "Lemak (g)" },
                { key: "karbohidrat", label: "Karbo (g)" },
                { key: "serat", label: "Serat (g)" },
                { key: "kalsium", label: "Kalsium (mg)" },
                { key: "besi", label: "Zat Besi (mg)" },
                { key: "natrium", label: "Natrium (mg)" },
                { key: "vitA", label: "Vit A (mcg)" },
                { key: "vitB1", label: "Vit B1 (mg)" },
                { key: "vitB2", label: "Vit B2 (mg)" },
                { key: "vitB3", label: "Vit B3 (mg)" },
                { key: "vitC", label: "Vit C (mg)" },
                { key: "zinc", label: "Zinc (mg)" },
              ].map((fld) => (
                <div key={fld.key}>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">{fld.label}</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form[fld.key as keyof typeof form] as number}
                    onChange={(e) => setForm({ ...form, [fld.key]: Number(e.target.value) || 0 })}
                    className="w-full rounded-lg border border-[#dfe5de] px-2.5 py-1.5 text-xs font-num"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 border-t border-[#eef1ec] pt-3">
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Satuan URT (Opsional)</label>
                <input
                  type="text"
                  value={form.urtUnitName}
                  onChange={(e) => setForm({ ...form, urtUnitName: e.target.value })}
                  placeholder="misal: kotak 125ml / bungkus"
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Berat per 1 URT (gram)</label>
                <input
                  type="number"
                  min={0}
                  value={form.urtGramsPerUnit}
                  onChange={(e) => setForm({ ...form, urtGramsPerUnit: Number(e.target.value) || 0 })}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs font-num"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold">
                Batal
              </button>
              <button type="submit" disabled={submitting} className="rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {submitting ? "Menyimpan..." : "Simpan Bahan"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleImportCsv}
            className="bg-white rounded-2xl border border-[#dfe5de] max-w-2xl w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#14211b]">Import Massal CSV (TKPI / DKBM / ING)</h3>
              <button type="button" onClick={() => setShowImport(false)} className="p-1 rounded-lg hover:bg-[#f1f4ee]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-[#52635b]">
              Tempel data CSV dengan pemisah koma (<code>,</code>) atau titik koma (<code>;</code>). Jika kode sudah ada, sistem otomatis memperbarui datanya.
            </p>
            <textarea
              rows={7}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] p-3 text-xs font-num"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowImport(false)} className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold">
                Batal
              </button>
              <button type="submit" disabled={submitting} className="rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs font-semibold text-white cursor-pointer">
                {submitting ? "Mengimpor..." : "Import Sekarang"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
