"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Search,
  Plus,
  Trash2,
  Save,
  BookOpen,
  Info,
  CheckCircle2,
  AlertCircle,
  Scale,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge, FoodSourceBadge } from "@/components/StatusBadge";
import {
  calculateMenuNutrition,
  type CalculationIngredientInput,
  type FoodNutrientSource,
  type MealTime,
  type TargetGroupRef,
  type WeightInputMode,
} from "@/lib/nutrition-engine";
import {
  COMPONENT_TYPE_LABELS,
  COOKING_METHOD_LABELS,
  DEFAULT_OIL_ABSORPTION,
  MEAL_TIME_LABELS,
  WEIGHT_MODE_LABELS,
} from "@/lib/constants";

interface FoodWithUrt extends FoodNutrientSource {
  code: string;
  category: string;
  urtConversions: { id: string; unitName: string; gramsPerUnit: number }[];
}

interface TargetGroupItem extends TargetGroupRef {
  id: string;
  ageRange: string;
  portionScale: number;
}

interface DraftIngredient {
  uid: string;
  food: FoodWithUrt;
  inputMode: WeightInputMode;
  quantity: number;
  urtId: string | null;
  urtUnitName: string | null;
  urtGramsPerUnit: number | null;
  notes: string;
}

interface SavedRecipe {
  id: string;
  code: string;
  name: string;
  componentType: string;
  cookingMethod: string;
  oilAbsorptionPct: number;
  yieldPortions: number;
  description: string | null;
  ingredients: {
    id: string;
    inputMode: WeightInputMode;
    quantity: number;
    urtId: string | null;
    urtUnitName: string | null;
    urtGramsPerUnit: number | null;
    notes: string | null;
    foodItem: FoodWithUrt;
  }[];
  computed: ReturnType<typeof calculateMenuNutrition>;
}

export default function CalculatorPage() {
  const [foods, setFoods] = useState<FoodWithUrt[]>([]);
  const [targetGroups, setTargetGroups] = useState<TargetGroupItem[]>([]);
  const [recipes, setRecipes] = useState<SavedRecipe[]>([]);
  const [foodQuery, setFoodQuery] = useState("");

  // Builder state
  const [recipeName, setRecipeName] = useState("Menu Makan Siang Baru");
  const [componentType, setComponentType] = useState("MENU_LENGKAP");
  const [cookingMethod, setCookingMethod] = useState("TUMIS");
  const [oilAbsorptionPct, setOilAbsorptionPct] = useState(3);
  const [yieldPortions, setYieldPortions] = useState(1);
  const [portionMultiplier, setPortionMultiplier] = useState(1.0);
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<DraftIngredient[]>([]);

  // Benchmark selector
  const [targetGroupId, setTargetGroupId] = useState("");
  const [mealTime, setMealTime] = useState<MealTime>("MAKAN_SIANG");
  const [showFormula, setShowFormula] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/foods").then((r) => (r.ok ? r.json() : { foods: [] })),
      fetch("/api/target-groups").then((r) => (r.ok ? r.json() : { targetGroups: [] })),
      fetch("/api/recipes").then((r) => (r.ok ? r.json() : { recipes: [] })),
    ]).then(([fd, td, rd]) => {
      if (cancelled) return;
      setFoods(fd.foods || []);
      const list: TargetGroupItem[] = td.targetGroups || [];
      setTargetGroups(list);
      const sd46 = list.find((g) => g.code === "SD_4_6") || list[0];
      if (sd46) setTargetGroupId(sd46.id);
      const rList: SavedRecipe[] = rd.recipes || [];
      setRecipes(rList);
      if (rList.length > 0) {
        const r = rList[0];
        setRecipeName(r.name);
        setComponentType(r.componentType);
        setCookingMethod(r.cookingMethod);
        setOilAbsorptionPct(r.oilAbsorptionPct);
        setYieldPortions(r.yieldPortions);
        setPortionMultiplier(1.0);
        setDescription(r.description || "");
        setItems(
          r.ingredients.map((ing, idx) => ({
            uid: `${ing.id}-${idx}`,
            food: ing.foodItem,
            inputMode: ing.inputMode,
            quantity: ing.quantity,
            urtId: ing.urtId,
            urtUnitName: ing.urtUnitName,
            urtGramsPerUnit: ing.urtGramsPerUnit,
            notes: ing.notes || "",
          }))
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function loadRecipeIntoCalculator(r: SavedRecipe) {
    setRecipeName(r.name);
    setComponentType(r.componentType);
    setCookingMethod(r.cookingMethod);
    setOilAbsorptionPct(r.oilAbsorptionPct);
    setYieldPortions(r.yieldPortions);
    setPortionMultiplier(1.0);
    setDescription(r.description || "");
    setItems(
      r.ingredients.map((ing, idx) => ({
        uid: `${ing.id}-${idx}`,
        food: ing.foodItem,
        inputMode: ing.inputMode,
        quantity: ing.quantity,
        urtId: ing.urtId,
        urtUnitName: ing.urtUnitName,
        urtGramsPerUnit: ing.urtGramsPerUnit,
        notes: ing.notes || "",
      }))
    );
  }

  const filteredFoods = useMemo(() => {
    const q = foodQuery.trim().toLowerCase();
    if (!q) return foods.slice(0, 18);
    return foods
      .filter((f) => f.name.toLowerCase().includes(q) || f.code.toLowerCase().includes(q))
      .slice(0, 20);
  }, [foods, foodQuery]);

  const selectedTarget = useMemo(
    () => targetGroups.find((g) => g.id === targetGroupId) || null,
    [targetGroups, targetGroupId]
  );

  const calculation = useMemo(() => {
    const calcInputs: CalculationIngredientInput[] = items.map((it) => ({
      food: it.food,
      inputMode: it.inputMode,
      quantity: it.quantity,
      urtUnitName: it.urtUnitName,
      urtGramsPerUnit: it.urtGramsPerUnit,
      componentType,
      notes: it.notes,
    }));
    return calculateMenuNutrition({
      ingredients: calcInputs,
      yieldPortions,
      portionMultiplier,
      recipeOilAbsorptionPct: oilAbsorptionPct,
      targetGroup: selectedTarget,
      mealTime,
    });
  }, [items, yieldPortions, portionMultiplier, oilAbsorptionPct, selectedTarget, mealTime, componentType]);

  function addIngredient(food: FoodWithUrt) {
    setItems((prev) => [
      ...prev,
      {
        uid: `${food.id}-${Date.now()}-${Math.random()}`,
        food,
        inputMode: food.bddPct < 100 ? "BERAT_KOTOR" : "BERAT_BERSIH",
        quantity: 50,
        urtId: food.urtConversions[0]?.id || null,
        urtUnitName: food.urtConversions[0]?.unitName || null,
        urtGramsPerUnit: food.urtConversions[0]?.gramsPerUnit || null,
        notes: "",
      },
    ]);
  }

  function updateItem(uid: string, patch: Partial<DraftIngredient>) {
    setItems((prev) => prev.map((it) => (it.uid === uid ? { ...it, ...patch } : it)));
  }

  function removeItem(uid: string) {
    setItems((prev) => prev.filter((it) => it.uid !== uid));
  }

  async function handleSaveRecipe() {
    if (!recipeName.trim() || items.length === 0) {
      setToast({ type: "err", text: "Nama resep dan minimal 1 bahan wajib diisi." });
      return;
    }
    setSaving(true);
    setToast(null);
    try {
      const res = await fetch("/api/recipes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: recipeName,
          componentType,
          cookingMethod,
          oilAbsorptionPct,
          yieldPortions,
          description,
          ingredients: items.map((it) => ({
            foodItemId: it.food.id,
            inputMode: it.inputMode,
            quantity: it.quantity,
            urtId: it.inputMode === "URT" ? it.urtId : null,
            urtUnitName: it.inputMode === "URT" ? it.urtUnitName : null,
            urtGramsPerUnit: it.inputMode === "URT" ? it.urtGramsPerUnit : null,
            notes: it.notes || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", text: data.error || "Gagal menyimpan resep" });
      } else {
        setToast({ type: "ok", text: `Resep "${recipeName}" berhasil disimpan ke pustaka standar!` });
        const rRes = await fetch("/api/recipes");
        if (rRes.ok) {
          const rd = await rRes.json();
          setRecipes(rd.recipes || []);
        }
      }
    } finally {
      setSaving(false);
    }
  }

  const cmp = calculation.akgComparison;

  return (
    <AppShell
      title="Kalkulator Gizi & Resep Standar"
      subtitle="Hitung kandungan gizi berbasis TKPI/DKBM/ING dengan konversi BDD, Mentah–Matang (Fk), URT, Serapan Minyak & evaluasi % AKG MBG"
      actions={
        <button
          id="btn-save-recipe"
          type="button"
          onClick={handleSaveRecipe}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
        >
          <Save className="h-4 w-4" />
          {saving ? "Menyimpan..." : "Simpan sebagai Resep Standar"}
        </button>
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

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* LEFT: Recipe Builder & Ingredients */}
        <div className="xl:col-span-7 space-y-5">
          {/* Metadata Card */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#52635b] mb-1">
                  Nama Menu / Resep Standar
                </label>
                <input
                  id="input-recipe-name"
                  type="text"
                  value={recipeName}
                  onChange={(e) => setRecipeName(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3.5 py-2 text-sm font-semibold focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Komponen Menu</label>
                <select
                  value={componentType}
                  onChange={(e) => setComponentType(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                >
                  {Object.entries(COMPONENT_TYPE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Metode Pengolahan</label>
                <select
                  value={cookingMethod}
                  onChange={(e) => {
                    setCookingMethod(e.target.value);
                    setOilAbsorptionPct(DEFAULT_OIL_ABSORPTION[e.target.value] ?? 0);
                  }}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm"
                >
                  {Object.entries(COOKING_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">
                    Serapan Minyak (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={40}
                    step={0.5}
                    value={oilAbsorptionPct}
                    onChange={(e) => setOilAbsorptionPct(Number(e.target.value) || 0)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">
                    Hasil (Yield Porsi)
                  </label>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    value={yieldPortions}
                    onChange={(e) => setYieldPortions(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#52635b] mb-1 flex items-center gap-1">
                    <Scale className="h-3 w-3" /> Skala Porsi
                  </label>
                  <select
                    value={portionMultiplier}
                    onChange={(e) => setPortionMultiplier(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 text-sm font-num"
                  >
                    <option value={0.65}>0.65× (Balita)</option>
                    <option value={0.75}>0.75× (PAUD/SD Kecil)</option>
                    <option value={0.9}>0.90× (SD 4–6)</option>
                    <option value={1.0}>1.00× (Standar)</option>
                    <option value={1.1}>1.10× (SMP/SMA)</option>
                    <option value={1.2}>1.20× (Bumil/Busui)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* Add Ingredient Search */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="text-sm font-bold text-[#14211b]">Tambah Bahan Pangan (TKPI / DKBM / ING)</h2>
              <span className="text-xs text-[#52635b] font-num">{foods.length} bahan tersedia</span>
            </div>
            <div className="relative">
              <Search className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="input-search-food-calc"
                type="text"
                value={foodQuery}
                onChange={(e) => setFoodQuery(e.target.value)}
                placeholder="Cari bahan: beras, ayam, tempe, bayam, ikan kembung, susu UHT..."
                className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="mt-3 max-h-44 overflow-y-auto divide-y divide-[#eef1ec] border border-[#eef1ec] rounded-xl">
              {filteredFoods.map((f) => (
                <div
                  key={f.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-[#f7f8f5]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-[#14211b] truncate">{f.name}</span>
                      <FoodSourceBadge source={f.source} />
                    </div>
                    <div className="text-[11px] text-[#52635b] font-num">
                      {f.energi} kkal • P {f.protein}g • L {f.lemak}g • KH {f.karbohidrat}g • BDD {f.bddPct}%
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => addIngredient(f)}
                    className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Ingredient List Table */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-[#14211b]">
                Komposisi Bahan ({items.length} item)
              </h2>
              <button
                type="button"
                onClick={() => setItems([])}
                className="text-xs text-rose-700 hover:underline cursor-pointer"
              >
                Kosongkan
              </button>
            </div>

            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#cbd5cb] py-10 text-center text-xs text-[#52635b]">
                Pilih bahan pangan di atas atau muat resep tersimpan di bawah untuk mulai menghitung gizi.
              </div>
            ) : (
              <div className="space-y-2.5">
                {items.map((it, idx) => {
                  const calcItem = calculation.items[idx];
                  return (
                    <div
                      key={it.uid}
                      className="rounded-xl border border-[#dfe5de] bg-[#fbfcfa] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#14211b]">{it.food.name}</span>
                            <FoodSourceBadge source={it.food.source} />
                          </div>
                          <div className="text-[11px] text-[#52635b] font-num mt-0.5">
                            Hasil/porsi: <strong>{calcItem?.nutrients.energi ?? 0} kkal</strong> • P{" "}
                            {calcItem?.nutrients.protein ?? 0}g • L {calcItem?.nutrients.lemak ?? 0}g • KH{" "}
                            {calcItem?.nutrients.karbohidrat ?? 0}g • Fe {calcItem?.nutrients.besi ?? 0}mg
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(it.uid)}
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Hapus bahan"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 sm:grid-cols-12 gap-2">
                        <div className="col-span-2 sm:col-span-5">
                          <select
                            value={it.inputMode}
                            onChange={(e) => {
                              const mode = e.target.value as WeightInputMode;
                              const firstUrt = it.food.urtConversions[0];
                              updateItem(it.uid, {
                                inputMode: mode,
                                urtId: mode === "URT" ? firstUrt?.id || null : null,
                                urtUnitName: mode === "URT" ? firstUrt?.unitName || "porsi" : null,
                                urtGramsPerUnit: mode === "URT" ? firstUrt?.gramsPerUnit || 100 : null,
                                quantity: mode === "URT" ? 1 : it.quantity,
                              });
                            }}
                            className="w-full rounded-lg border border-[#dfe5de] bg-white px-2.5 py-1.5 text-xs"
                          >
                            {Object.entries(WEIGHT_MODE_LABELS).map(([k, v]) => (
                              <option key={k} value={k}>{v}</option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-1 sm:col-span-3">
                          <input
                            type="number"
                            min={0}
                            step={it.inputMode === "URT" ? 0.5 : 5}
                            value={it.quantity}
                            onChange={(e) => updateItem(it.uid, { quantity: Number(e.target.value) || 0 })}
                            className="w-full rounded-lg border border-[#dfe5de] bg-white px-2.5 py-1.5 text-xs font-num font-semibold"
                          />
                        </div>

                        <div className="col-span-1 sm:col-span-4">
                          {it.inputMode === "URT" ? (
                            <select
                              value={it.urtId || ""}
                              onChange={(e) => {
                                const found = it.food.urtConversions.find((u) => u.id === e.target.value);
                                updateItem(it.uid, {
                                  urtId: found?.id || null,
                                  urtUnitName: found?.unitName || "porsi",
                                  urtGramsPerUnit: found?.gramsPerUnit || 100,
                                });
                              }}
                              className="w-full rounded-lg border border-[#dfe5de] bg-white px-2 py-1.5 text-xs"
                            >
                              {it.food.urtConversions.length > 0 ? (
                                it.food.urtConversions.map((u) => (
                                  <option key={u.id} value={u.id}>
                                    {u.unitName} ({u.gramsPerUnit}g)
                                  </option>
                                ))
                              ) : (
                                <option value="">porsi (100g)</option>
                              )}
                            </select>
                          ) : (
                            <div className="rounded-lg bg-[#f1f4ee] px-2.5 py-1.5 text-[11px] font-num text-[#52635b] truncate">
                              gram (BDD {it.food.bddPct}%)
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Live Nutrition Summary, % AKG Compliance & Formula Transparency */}
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 sticky top-24 space-y-5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <h2 className="text-base font-bold text-[#14211b]">Evaluasi Kecukupan Gizi (% AKG)</h2>
                {cmp && <ComplianceBadge status={cmp.complianceStatus} />}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                    Kelompok Sasaran MBG
                  </label>
                  <select
                    id="select-calc-target"
                    value={targetGroupId}
                    onChange={(e) => setTargetGroupId(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 text-xs font-semibold"
                  >
                    {targetGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.ageRange})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                    Waktu Makan (Alokasi AKG)
                  </label>
                  <select
                    id="select-calc-mealtime"
                    value={mealTime}
                    onChange={(e) => setMealTime(e.target.value as MealTime)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 text-xs font-semibold"
                  >
                    {Object.entries(MEAL_TIME_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Hero Energy Box */}
            <div className="rounded-xl bg-[#0f291e] text-white p-4 flex items-center justify-between">
              <div>
                <div className="text-xs text-emerald-200/80">Total Energi per Porsi</div>
                <div className="text-3xl font-extrabold font-num mt-0.5">
                  {calculation.perPortion.energi}{" "}
                  <span className="text-sm font-medium text-emerald-200">kkal</span>
                </div>
              </div>
              {cmp && (
                <div className="text-right">
                  <div className="text-xs text-emerald-200/80">
                    Target ({cmp.mealPctAllocation}% AKG)
                  </div>
                  <div className="text-lg font-bold font-num text-emerald-300">
                    {cmp.percentages.energi}%
                  </div>
                  <div className="text-[11px] text-emerald-200/70 font-num">
                    Target: {cmp.targets.energi} kkal
                  </div>
                </div>
              )}
            </div>

            {/* Macro Progress Bars */}
            {cmp && (
              <div className="space-y-3">
                {[
                  { label: "Protein", actual: calculation.perPortion.protein, target: cmp.targets.protein, pct: cmp.percentages.protein, unit: "g" },
                  { label: "Lemak", actual: calculation.perPortion.lemak, target: cmp.targets.lemak, pct: cmp.percentages.lemak, unit: "g" },
                  { label: "Karbohidrat", actual: calculation.perPortion.karbohidrat, target: cmp.targets.karbohidrat, pct: cmp.percentages.karbohidrat, unit: "g" },
                  { label: "Serat Pangan", actual: calculation.perPortion.serat, target: cmp.targets.serat, pct: cmp.percentages.serat, unit: "g" },
                ].map((m) => (
                  <div key={m.label}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="font-semibold text-[#14211b]">{m.label}</span>
                      <span className="font-num text-[#52635b]">
                        <strong className="text-[#14211b]">{m.actual} {m.unit}</strong> / {m.target} {m.unit} ({m.pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#eef1ec] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          m.pct < 80 ? "bg-red-500" : m.pct > 125 ? "bg-orange-500" : "bg-emerald-700"
                        }`}
                        style={{ width: `${Math.min(100, m.pct)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Micronutrients Grid */}
            <div>
              <div className="text-xs font-bold text-[#14211b] mb-2">Mikronutrien Kunci (per Porsi)</div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { label: "Kalsium", val: calculation.perPortion.kalsium, unit: "mg", pct: cmp?.percentages.kalsium },
                  { label: "Zat Besi (Fe)", val: calculation.perPortion.besi, unit: "mg", pct: cmp?.percentages.besi },
                  { label: "Zinc", val: calculation.perPortion.zinc, unit: "mg", pct: cmp?.percentages.zinc },
                  { label: "Vitamin A", val: calculation.perPortion.vitA, unit: "mcg", pct: cmp?.percentages.vitA },
                  { label: "Vitamin C", val: calculation.perPortion.vitC, unit: "mg", pct: cmp?.percentages.vitC },
                  { label: "Natrium", val: calculation.perPortion.natrium, unit: "mg", pct: cmp?.percentages.natrium },
                ].map((micro) => (
                  <div key={micro.label} className="rounded-xl bg-[#f7f8f5] border border-[#e7ece6] p-2.5">
                    <div className="text-[11px] text-[#52635b]">{micro.label}</div>
                    <div className="text-xs font-bold font-num text-[#14211b] mt-0.5">
                      {micro.val} {micro.unit}
                    </div>
                    {micro.pct !== undefined && (
                      <div className="text-[10px] font-num text-emerald-800">{micro.pct}% target</div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Warnings */}
            {cmp && cmp.warnings.length > 0 && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-1">
                <div className="text-xs font-bold text-amber-900">Catatan Evaluasi Gizi:</div>
                {cmp.warnings.map((w) => (
                  <div key={w} className="text-[11px] text-amber-800">• {w}</div>
                ))}
              </div>
            )}

            {/* Transparent Formula Audit Breakdown */}
            <div className="border-t border-[#dfe5de] pt-3">
              <button
                type="button"
                onClick={() => setShowFormula((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-emerald-900 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Info className="h-3.5 w-3.5" /> Transparansi Rumus &amp; Sumber (Audit-Ready)
                </span>
                <span>{showFormula ? "Sembunyikan" : "Tampilkan"}</span>
              </button>
              {showFormula && (
                <div className="mt-2.5 space-y-1.5 max-h-48 overflow-y-auto text-[11px] font-num text-[#52635b]">
                  {calculation.items.map((ci, i) => (
                    <div key={`${ci.foodId}-${i}`} className="rounded-lg bg-[#f7f8f5] px-2.5 py-1.5">
                      <div className="font-sans font-semibold text-[#14211b]">
                        {ci.foodName} ({ci.foodSource})
                      </div>
                      <div>{ci.formulaSummary}</div>
                    </div>
                  ))}
                  {calculation.items.length === 0 && <div>Belum ada bahan dihitung.</div>}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Saved Recipes Library */}
      <div className="mt-8 bg-white rounded-2xl border border-[#dfe5de] p-5">
        <div className="flex items-center gap-2 mb-4">
          <BookOpen className="h-4.5 w-4.5 text-emerald-700" />
          <h2 className="text-base font-bold text-[#14211b]">Pustaka Resep Paket Menu Standar MBG</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {recipes.map((r) => (
            <div
              key={r.id}
              className="rounded-xl border border-[#dfe5de] p-4 flex flex-col justify-between hover:border-emerald-700/60 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px] font-num text-[#52635b]">
                  <span>{r.code}</span>
                  <span>{r.ingredients.length} bahan</span>
                </div>
                <h3 className="mt-1 text-sm font-bold text-[#14211b] leading-snug">{r.name}</h3>
                {r.description && (
                  <p className="mt-1 text-xs text-[#52635b] line-clamp-2">{r.description}</p>
                )}
                <div className="mt-3 grid grid-cols-4 gap-1.5 text-center rounded-lg bg-[#f7f8f5] p-2 font-num text-[11px]">
                  <div>
                    <div className="text-[#52635b]">Energi</div>
                    <div className="font-bold text-[#14211b]">{r.computed.perPortion.energi}</div>
                  </div>
                  <div>
                    <div className="text-[#52635b]">Prot</div>
                    <div className="font-bold text-[#14211b]">{r.computed.perPortion.protein}g</div>
                  </div>
                  <div>
                    <div className="text-[#52635b]">Lemak</div>
                    <div className="font-bold text-[#14211b]">{r.computed.perPortion.lemak}g</div>
                  </div>
                  <div>
                    <div className="text-[#52635b]">Karbo</div>
                    <div className="font-bold text-[#14211b]">{r.computed.perPortion.karbohidrat}g</div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  loadRecipeIntoCalculator(r);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="mt-3 w-full rounded-lg border border-emerald-700/30 bg-emerald-50 hover:bg-emerald-100 py-1.5 text-xs font-semibold text-emerald-900 transition-colors cursor-pointer"
              >
                Muat ke Kalkulator
              </button>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
