"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import {
  Plus,
  CheckCircle2,
  XCircle,
  Eye,
  ChefHat,
  Sparkles,
  Trash2,
  Search,
  AlertCircle,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge, LogStatusBadge } from "@/components/StatusBadge";
import {
  calculateMenuNutrition,
  type FoodNutrientSource,
  type MealTime,
  type TargetGroupRef,
  type WeightInputMode,
} from "@/lib/nutrition-engine";
import { MEAL_TIME_LABELS, MEAL_TIME_SHORT_LABELS } from "@/lib/constants";

interface KitchenOption {
  id: string;
  code: string;
  name: string;
  sppg: { id: string; code: string; name: string };
}

interface TargetGroupOption extends TargetGroupRef {
  id: string;
  ageRange: string;
  portionScale: number;
}

interface FoodOption extends FoodNutrientSource {
  code: string;
  urtConversions: { id: string; unitName: string; gramsPerUnit: number }[];
}

interface RecipeOption {
  id: string;
  code: string;
  name: string;
  oilAbsorptionPct: number;
  yieldPortions: number;
  ingredients: {
    id: string;
    inputMode: WeightInputMode;
    quantity: number;
    urtUnitName: string | null;
    urtGramsPerUnit: number | null;
    notes: string | null;
    foodItem: FoodOption;
  }[];
}

interface KitchenLogRecord {
  id: string;
  logDate: string;
  mealTime: MealTime;
  menuTitle: string;
  portionsPlanned: number;
  portionsActual: number;
  status: string;
  notes: string | null;
  verificationNotes: string | null;
  snapEnergi: number;
  snapProtein: number;
  snapLemak: number;
  snapKarbo: number;
  snapSerat: number;
  snapKalsium: number;
  snapBesi: number;
  snapNatrium: number;
  snapZinc: number;
  snapVitA: number;
  snapVitC: number;
  snapTargetEnergi: number;
  snapTargetProtein: number;
  pctAkgEnergi: number;
  pctAkgProtein: number;
  complianceStatus: string;
  kitchen: { id: string; name: string; code: string; sppg: { id: string; name: string; code: string } };
  targetGroup: { id: string; name: string };
  createdBy: { name: string };
  verifiedBy: { name: string } | null;
  items: {
    id: string;
    foodNameSnap: string;
    foodSourceSnap: string;
    inputMode: string;
    quantity: number;
    urtUnitName: string | null;
    effectiveGrams: number;
    bddPctSnap: number;
    oilAbsorptionGrams: number;
    isSubstituted: boolean;
    energi: number;
    protein: number;
    lemak: number;
    karbohidrat: number;
  }[];
}

interface DraftLogItem {
  uid: string;
  food: FoodOption;
  inputMode: WeightInputMode;
  quantity: number;
  isSubstituted: boolean;
  notes: string;
}

export default function KitchenLogsPage() {
  const [tab, setTab] = useState<"history" | "create">("history");
  const [logs, setLogs] = useState<KitchenLogRecord[]>([]);
  const [kitchens, setKitchens] = useState<KitchenOption[]>([]);
  const [targetGroups, setTargetGroups] = useState<TargetGroupOption[]>([]);
  const [recipes, setRecipes] = useState<RecipeOption[]>([]);
  const [foods, setFoods] = useState<FoodOption[]>([]);
  const [userRole, setUserRole] = useState<string>("");

  // Filters
  const [filterKitchenId, setFilterKitchenId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [detailLog, setDetailLog] = useState<KitchenLogRecord | null>(null);

  // Create form state
  const [kitchenId, setKitchenId] = useState("");
  const [logDate, setLogDate] = useState("2026-12-09");
  const [mealTime, setMealTime] = useState<MealTime>("MAKAN_SIANG");
  const [targetGroupId, setTargetGroupId] = useState("");
  const [menuTitle, setMenuTitle] = useState("");
  const [portionsPlanned, setPortionsPlanned] = useState(500);
  const [portionsActual, setPortionsActual] = useState(495);
  const [oilAbsorptionPct, setOilAbsorptionPct] = useState(3);
  const [notes, setNotes] = useState("");
  const [draftItems, setDraftItems] = useState<DraftLogItem[]>([]);
  const [foodSearch, setFoodSearch] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const refreshLogs = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterKitchenId) params.set("kitchenId", filterKitchenId);
    if (filterStatus) params.set("status", filterStatus);
    const res = await fetch(`/api/kitchen-logs?${params.toString()}`);
    if (res.ok) {
      const d = await res.json();
      setLogs(d.logs || []);
    }
  }, [filterKitchenId, filterStatus]);

  useEffect(() => {
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/kitchens").then((r) => (r.ok ? r.json() : { kitchens: [] })),
      fetch("/api/target-groups").then((r) => (r.ok ? r.json() : { targetGroups: [] })),
      fetch("/api/recipes").then((r) => (r.ok ? r.json() : { recipes: [] })),
      fetch("/api/foods").then((r) => (r.ok ? r.json() : { foods: [] })),
    ]).then(([me, kRes, tgRes, rRes, fRes]) => {
      if (me?.user) setUserRole(me.user.role);
      const kList: KitchenOption[] = kRes.kitchens || [];
      setKitchens(kList);
      if (kList.length > 0) setKitchenId(kList[0].id);
      const tgList: TargetGroupOption[] = tgRes.targetGroups || [];
      setTargetGroups(tgList);
      const sd46 = tgList.find((g) => g.code === "SD_4_6") || tgList[0];
      if (sd46) setTargetGroupId(sd46.id);
      setRecipes(rRes.recipes || []);
      setFoods(fRes.foods || []);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams();
    if (filterKitchenId) params.set("kitchenId", filterKitchenId);
    if (filterStatus) params.set("status", filterStatus);
    fetch(`/api/kitchen-logs?${params.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!cancelled && d) setLogs(d.logs || []);
      });
    return () => {
      cancelled = true;
    };
  }, [filterKitchenId, filterStatus]);

  const selectedTarget = useMemo(
    () => targetGroups.find((t) => t.id === targetGroupId) || null,
    [targetGroups, targetGroupId]
  );

  const liveCalc = useMemo(() => {
    return calculateMenuNutrition({
      ingredients: draftItems.map((d) => ({
        food: d.food,
        inputMode: d.inputMode,
        quantity: d.quantity,
        isSubstituted: d.isSubstituted,
        notes: d.notes,
      })),
      yieldPortions: 1,
      portionMultiplier: 1,
      recipeOilAbsorptionPct: oilAbsorptionPct,
      targetGroup: selectedTarget,
      mealTime,
    });
  }, [draftItems, oilAbsorptionPct, selectedTarget, mealTime]);

  function applyRecipeTemplate(recipeId: string) {
    const r = recipes.find((x) => x.id === recipeId);
    if (!r) return;
    const scale = selectedTarget?.portionScale || 1.0;
    setMenuTitle(r.name);
    setOilAbsorptionPct(r.oilAbsorptionPct);
    setDraftItems(
      r.ingredients.map((ing, i) => ({
        uid: `${ing.id}-${i}-${Date.now()}`,
        food: ing.foodItem,
        inputMode: ing.inputMode,
        quantity: Math.round((ing.quantity / Math.max(1, r.yieldPortions)) * scale * 10) / 10,
        isSubstituted: false,
        notes: ing.notes || "",
      }))
    );
  }

  async function handleCreateLog(submitImmediately: boolean) {
    if (!kitchenId || !targetGroupId || !menuTitle.trim() || draftItems.length === 0) {
      setFeedback({ type: "err", text: "Lengkapi dapur, kelompok sasaran, nama menu, dan minimal 1 bahan." });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/kitchen-logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kitchenId,
          logDate,
          mealTime,
          targetGroupId,
          menuTitle,
          portionsPlanned,
          portionsActual,
          oilAbsorptionPct,
          submitImmediately,
          notes,
          items: draftItems.map((it) => ({
            foodItemId: it.food.id,
            inputMode: it.inputMode,
            quantity: it.quantity,
            isSubstituted: it.isSubstituted,
            notes: it.notes || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal menyimpan catatan" });
      } else {
        setFeedback({
          type: "ok",
          text: submitImmediately
            ? "Catatan gizi dapur berhasil disimpan dan diajukan untuk verifikasi Ahli Gizi!"
            : "Draft catatan gizi dapur berhasil disimpan.",
        });
        setTab("history");
        refreshLogs();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify(logId: string, newStatus: "VERIFIED" | "REJECTED") {
    const verificationNotes =
      newStatus === "VERIFIED"
        ? "Terverifikasi oleh Ahli Gizi sesuai standar AKG MBG."
        : "Mohon cek ulang gramasi bahan aktual dan lengkapi catatan substitusi.";
    const res = await fetch(`/api/kitchen-logs/${logId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus, verificationNotes }),
    });
    if (res.ok) {
      setDetailLog(null);
      refreshLogs();
    }
  }

  const canVerify = ["ADMIN_PUSAT", "KEPALA_SPPG", "AHLI_GIZI"].includes(userRole);
  const canCreate = userRole !== "AUDITOR";

  const quickSearchFoods = useMemo(() => {
    const q = foodSearch.trim().toLowerCase();
    if (!q) return [];
    return foods.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 8);
  }, [foods, foodSearch]);

  return (
    <AppShell
      title="Pencatatan Gizi Dapur"
      subtitle="Input realisasi produksi harian per dapur, substitusi bahan lapangan, dan alur verifikasi Ahli Gizi"
      actions={
        canCreate && (
          <button
            id="btn-toggle-create-log"
            type="button"
            onClick={() => setTab(tab === "create" ? "history" : "create")}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            {tab === "create" ? (
              <>Kembali ke Riwayat</>
            ) : (
              <>
                <Plus className="h-4 w-4" /> Catat Produksi Harian
              </>
            )}
          </button>
        )
      }
    >
      {feedback && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium flex items-center gap-2 ${
            feedback.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {feedback.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {feedback.text}
        </div>
      )}

      {tab === "create" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <div className="xl:col-span-8 space-y-5">
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#14211b]">
                <ChefHat className="h-4.5 w-4.5 text-emerald-700" />
                Informasi Produksi Harian Dapur
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Dapur Produksi</label>
                  <select
                    id="select-log-kitchen"
                    value={kitchenId}
                    onChange={(e) => setKitchenId(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                  >
                    {kitchens.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.sppg.name} — {k.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Tanggal Produksi</label>
                  <input
                    id="input-log-date"
                    type="date"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Kelompok Sasaran</label>
                  <select
                    id="select-log-target"
                    value={targetGroupId}
                    onChange={(e) => setTargetGroupId(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                  >
                    {targetGroups.map((tg) => (
                      <option key={tg.id} value={tg.id}>
                        {tg.name} (Skala {tg.portionScale}×)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Waktu Makan</label>
                  <select
                    value={mealTime}
                    onChange={(e) => setMealTime(e.target.value as MealTime)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                  >
                    {Object.entries(MEAL_TIME_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* 1-Click Load from Standard Recipe */}
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900 mb-2">
                  <Sparkles className="h-3.5 w-3.5" /> Muat Cepat dari Resep Standar (Otomatis Sesuaikan Skala Porsi)
                </div>
                <select
                  id="select-load-recipe-template"
                  defaultValue=""
                  onChange={(e) => applyRecipeTemplate(e.target.value)}
                  className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-xs font-semibold text-[#14211b]"
                >
                  <option value="">-- Pilih paket menu standar untuk mengisi otomatis --</option>
                  {recipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} — {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Judul Menu Tersaji</label>
                  <input
                    id="input-log-menu-title"
                    type="text"
                    value={menuTitle}
                    onChange={(e) => setMenuTitle(e.target.value)}
                    placeholder="Contoh: Nasi Putih, Ayam Kecap, Tempe, Sayur Sop, Pisang"
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Porsi Rencana</label>
                  <input
                    type="number"
                    min={1}
                    value={portionsPlanned}
                    onChange={(e) => setPortionsPlanned(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-num"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Porsi Aktual</label>
                  <input
                    id="input-log-portions-actual"
                    type="number"
                    min={1}
                    value={portionsActual}
                    onChange={(e) => setPortionsActual(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-num font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Actual Ingredients Editor */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#14211b]">
                  Realisasi Gramasi Bahan per Porsi ({draftItems.length} bahan)
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="h-3.5 w-3.5 text-[#52635b] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={foodSearch}
                    onChange={(e) => setFoodSearch(e.target.value)}
                    placeholder="Tambah bahan substitusi..."
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] pl-8 pr-3 py-1.5 text-xs"
                  />
                  {quickSearchFoods.length > 0 && (
                    <div className="absolute right-0 left-0 top-9 z-20 rounded-xl border border-[#dfe5de] bg-white shadow-lg max-h-48 overflow-y-auto divide-y divide-[#eef1ec]">
                      {quickSearchFoods.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setDraftItems((prev) => [
                              ...prev,
                              {
                                uid: `${f.id}-${Date.now()}`,
                                food: f,
                                inputMode: f.bddPct < 100 ? "BERAT_KOTOR" : "BERAT_BERSIH",
                                quantity: 50,
                                isSubstituted: true,
                                notes: "Tambahan/substitusi dapur",
                              },
                            ]);
                            setFoodSearch("");
                          }}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-emerald-50 cursor-pointer"
                        >
                          <div className="font-semibold text-[#14211b]">{f.name}</div>
                          <div className="text-[11px] text-[#52635b] font-num">
                            {f.energi} kkal • BDD {f.bddPct}%
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {draftItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#cbd5cb] py-8 text-center text-xs text-[#52635b]">
                  Pilih paket menu standar di atas atau cari bahan pangan untuk mencatat komposisi aktual hari ini.
                </div>
              ) : (
                <div className="space-y-2">
                  {draftItems.map((it) => (
                    <div
                      key={it.uid}
                      className="flex flex-wrap sm:flex-nowrap items-center gap-2 rounded-xl border border-[#dfe5de] bg-[#fbfcfa] p-2.5"
                    >
                      <div className="flex-1 min-w-[160px]">
                        <div className="text-xs font-semibold text-[#14211b]">
                          {it.food.name}
                          {it.isSubstituted && (
                            <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Substitusi
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#52635b] font-num">BDD {it.food.bddPct}%</div>
                      </div>
                      <select
                        value={it.inputMode}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((x) =>
                              x.uid === it.uid ? { ...x, inputMode: e.target.value as WeightInputMode } : x
                            )
                          )
                        }
                        className="rounded-lg border border-[#dfe5de] bg-white px-2 py-1 text-xs"
                      >
                        <option value="BERAT_KOTOR">Kotor (+BDD)</option>
                        <option value="BERAT_BERSIH">Bersih</option>
                        <option value="BERAT_MATANG">Matang (Fk)</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          step={5}
                          value={it.quantity}
                          onChange={(e) =>
                            setDraftItems((prev) =>
                              prev.map((x) =>
                                x.uid === it.uid ? { ...x, quantity: Number(e.target.value) || 0 } : x
                              )
                            )
                          }
                          className="w-20 rounded-lg border border-[#dfe5de] bg-white px-2 py-1 text-xs font-num font-bold"
                        />
                        <span className="text-xs text-[#52635b]">g</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDraftItems((prev) => prev.filter((x) => x.uid !== it.uid))}
                        className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">
                  Catatan Operasional Dapur (Opsional)
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Contoh: Substitusi buah jeruk menjadi pisang karena ketersediaan pasar lokal."
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Live Preview Snapshot Panel */}
          <div className="xl:col-span-4">
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 sticky top-20 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#14211b]">Pratinjau Snapshot Gizi</h3>
                {liveCalc.akgComparison && (
                  <ComplianceBadge status={liveCalc.akgComparison.complianceStatus} />
                )}
              </div>

              <div className="rounded-xl bg-[#0f291e] text-white p-4">
                <div className="text-xs text-emerald-200/80">Energi per Porsi Aktual</div>
                <div className="text-2xl font-extrabold font-num mt-0.5">
                  {liveCalc.perPortion.energi} kkal{" "}
                  <span className="text-sm font-semibold text-emerald-300">
                    ({liveCalc.akgComparison?.percentages.energi ?? 0}% AKG)
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-xs font-num border-t border-white/15 pt-2.5">
                  <div>
                    <div className="text-emerald-200/70">Protein</div>
                    <div className="font-bold">{liveCalc.perPortion.protein}g ({liveCalc.akgComparison?.percentages.protein ?? 0}%)</div>
                  </div>
                  <div>
                    <div className="text-emerald-200/70">Lemak</div>
                    <div className="font-bold">{liveCalc.perPortion.lemak}g</div>
                  </div>
                  <div>
                    <div className="text-emerald-200/70">Karbo</div>
                    <div className="font-bold">{liveCalc.perPortion.karbohidrat}g</div>
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#52635b] space-y-1">
                <div className="flex justify-between">
                  <span>Serat / Besi (Fe) / Kalsium</span>
                  <span className="font-num font-semibold text-[#14211b]">
                    {liveCalc.perPortion.serat}g / {liveCalc.perPortion.besi}mg / {liveCalc.perPortion.kalsium}mg
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total Porsi Aktual</span>
                  <span className="font-num font-semibold text-[#14211b]">
                    {portionsActual.toLocaleString("id-ID")} porsi
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  id="btn-submit-kitchen-log"
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreateLog(true)}
                  className="w-full rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 py-2.5 text-sm font-semibold text-white cursor-pointer"
                >
                  {submitting ? "Menyimpan..." : "Simpan & Ajukan Verifikasi"}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleCreateLog(false)}
                  className="w-full rounded-xl border border-[#dfe5de] hover:bg-[#f1f4ee] py-2 text-xs font-semibold text-[#14211b] cursor-pointer"
                >
                  Simpan sebagai Draft
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* History & Verification Tab */
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 flex flex-wrap items-center gap-3">
            <select
              value={filterKitchenId}
              onChange={(e) => setFilterKitchenId(e.target.value)}
              className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
            >
              <option value="">Semua Dapur</option>
              {kitchens.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.sppg.name} — {k.name}
                </option>
              ))}
            </select>

            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
            >
              <option value="">Semua Status Verifikasi</option>
              <option value="SUBMITTED">Menunggu Verifikasi</option>
              <option value="VERIFIED">Terverifikasi</option>
              <option value="DRAFT">Draft</option>
              <option value="REJECTED">Perlu Revisi</option>
            </select>

            <span className="ml-auto text-xs font-num text-[#52635b]">
              Menampilkan <strong>{logs.length}</strong> catatan harian
            </span>
          </div>

          <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-[11px] font-semibold text-[#52635b]">
                  <tr>
                    <th className="py-2.5 px-3">Tanggal &amp; Dapur</th>
                    <th className="py-2.5 px-2.5">Sasaran &amp; Menu</th>
                    <th className="py-2.5 px-2 text-right">Porsi</th>
                    <th className="py-2.5 px-2 text-right">Energi</th>
                    <th className="py-2.5 px-2 text-right">Protein</th>
                    <th className="py-2.5 px-2">Kepatuhan &amp; Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec]">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-[#f9faf8]">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-num font-semibold text-xs text-[#14211b]">
                          {l.logDate.slice(0, 10)} • {MEAL_TIME_SHORT_LABELS[l.mealTime]}
                        </div>
                        <div className="text-xs font-semibold text-emerald-900">{l.kitchen.name}</div>
                        <div className="text-[11px] text-[#52635b]">{l.kitchen.sppg.name}</div>
                      </td>
                      <td className="py-2.5 px-2.5 max-w-[180px]">
                        <div className="text-xs font-bold text-[#14211b] truncate">{l.targetGroup.name}</div>
                        <div className="text-[11px] text-[#52635b] truncate">{l.menuTitle}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-num text-xs font-bold whitespace-nowrap">
                        {l.portionsActual.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2.5 px-2 text-right font-num text-xs whitespace-nowrap">
                        <div className="font-bold text-[#14211b]">{l.snapEnergi}</div>
                        <div className="text-[10px] text-[#52635b]">{l.pctAkgEnergi}%</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-num text-xs whitespace-nowrap">
                        <div className="font-bold text-[#14211b]">{l.snapProtein}g</div>
                        <div className="text-[10px] text-[#52635b]">{l.pctAkgProtein}%</div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex flex-col items-start gap-1">
                          <ComplianceBadge status={l.complianceStatus} />
                          <LogStatusBadge status={l.status} />
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailLog(l)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#dfe5de] px-2 py-1 text-[11px] font-semibold hover:bg-[#f1f4ee] cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" /> Detail
                          </button>
                          {canVerify && l.status === "SUBMITTED" && (
                            <button
                              type="button"
                              onClick={() => handleVerify(l.id, "VERIFIED")}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Verifikasi
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-xs text-[#52635b]">
                        Belum ada catatan produksi dapur untuk filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Detail Snapshot Modal */}
      {detailLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="bg-white rounded-2xl border border-[#dfe5de] max-w-3xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#dfe5de]">
              <div>
                <h3 className="text-base font-bold text-[#14211b]">
                  Detail Snapshot Gizi — {detailLog.kitchen.name}
                </h3>
                <p className="text-xs text-[#52635b]">
                  {detailLog.logDate.slice(0, 10)} • {detailLog.targetGroup.name} •{" "}
                  {detailLog.portionsActual.toLocaleString("id-ID")} porsi aktual
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                className="p-1.5 rounded-lg hover:bg-[#f1f4ee] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <ComplianceBadge status={detailLog.complianceStatus} />
                <LogStatusBadge status={detailLog.status} />
                <span className="text-xs text-[#52635b]">Dicatat oleh: {detailLog.createdBy.name}</span>
                {detailLog.verifiedBy && (
                  <span className="text-xs text-emerald-800 font-semibold">
                    • Diverifikasi oleh: {detailLog.verifiedBy.name}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-center font-num">
                {[
                  { k: "Energi", v: `${detailLog.snapEnergi} kkal`, sub: `${detailLog.pctAkgEnergi}% AKG` },
                  { k: "Protein", v: `${detailLog.snapProtein} g`, sub: `${detailLog.pctAkgProtein}% AKG` },
                  { k: "Lemak", v: `${detailLog.snapLemak} g`, sub: "per porsi" },
                  { k: "Karbo", v: `${detailLog.snapKarbo} g`, sub: "per porsi" },
                  { k: "Fe / Ca", v: `${detailLog.snapBesi} / ${detailLog.snapKalsium}`, sub: "mg" },
                ].map((c) => (
                  <div key={c.k} className="rounded-xl bg-[#f7f8f5] border border-[#e7ece6] p-2.5">
                    <div className="text-[11px] font-sans text-[#52635b]">{c.k}</div>
                    <div className="text-xs font-bold text-[#14211b] mt-0.5">{c.v}</div>
                    <div className="text-[10px] text-emerald-800">{c.sub}</div>
                  </div>
                ))}
              </div>

              <div>
                <div className="text-xs font-bold text-[#14211b] mb-2">Rincian Bahan Terpakai (Snapshot Audit)</div>
                <table className="w-full text-xs border border-[#dfe5de] rounded-xl overflow-hidden">
                  <thead className="bg-[#f7f8f5] text-[#52635b]">
                    <tr>
                      <th className="py-2 px-3 text-left">Bahan (Sumber)</th>
                      <th className="py-2 px-2 text-right">Input</th>
                      <th className="py-2 px-2 text-right">BDD Eff.</th>
                      <th className="py-2 px-2 text-right">Energi</th>
                      <th className="py-2 px-3 text-right">Protein</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef1ec] font-num">
                    {detailLog.items.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2 px-3 font-sans font-medium text-[#14211b]">
                          {it.foodNameSnap}{" "}
                          <span className="text-[10px] text-[#52635b]">({it.foodSourceSnap})</span>
                        </td>
                        <td className="py-2 px-2 text-right">{it.quantity} g</td>
                        <td className="py-2 px-2 text-right">{it.effectiveGrams} g</td>
                        <td className="py-2 px-2 text-right font-semibold">{it.energi} kkal</td>
                        <td className="py-2 px-3 text-right">{it.protein} g</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {detailLog.notes && (
                <div className="rounded-xl bg-[#f7f8f5] p-3 text-xs text-[#52635b]">
                  <strong>Catatan Dapur:</strong> {detailLog.notes}
                </div>
              )}
            </div>

            {canVerify && detailLog.status !== "VERIFIED" && (
              <div className="px-6 py-3.5 border-t border-[#dfe5de] bg-[#f9faf8] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => handleVerify(detailLog.id, "REJECTED")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-800 cursor-pointer"
                >
                  <XCircle className="h-4 w-4" /> Minta Revisi
                </button>
                <button
                  type="button"
                  onClick={() => handleVerify(detailLog.id, "VERIFIED")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" /> Verifikasi &amp; Setujui
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
