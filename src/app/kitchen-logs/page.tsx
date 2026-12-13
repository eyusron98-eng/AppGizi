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
  Pencil,
  Camera,
  MessageCircle,
  Check,
  ExternalLink,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge, LogStatusBadge } from "@/components/StatusBadge";
import {
  calculateMenuNutrition,
  type FoodNutrientSource,
  type TargetGroupRef,
  type WeightInputMode,
} from "@/lib/nutrition-engine";
import { compressImageFileToDataUrl } from "@/lib/image-utils";
import {
  buildWhatsAppShareUrl,
  copyTextToClipboard,
  formatWaNutritionFromLogs,
} from "@/lib/whatsapp-format";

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
  menuTitle: string;
  menuDescription: string | null;
  specialNotes: string | null;
  photoUrl: string | null;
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
  snapVitB1: number;
  snapVitB2: number;
  snapVitB3: number;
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
    foodItemId: string;
    foodNameSnap: string;
    foodSourceSnap: string;
    inputMode: string;
    quantity: number;
    urtUnitName: string | null;
    effectiveGrams: number;
    bddPctSnap: number;
    oilAbsorptionGrams: number;
    isSubstituted: boolean;
    notes: string | null;
    energi: number;
    protein: number;
    lemak: number;
    karbohidrat: number;
    serat?: number;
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

  // Filters & modals
  const [filterKitchenId, setFilterKitchenId] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [detailLog, setDetailLog] = useState<KitchenLogRecord | null>(null);
  const [editingLog, setEditingLog] = useState<KitchenLogRecord | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editTargetGroupId, setEditTargetGroupId] = useState("");
  const [editMenuTitle, setEditMenuTitle] = useState("");
  const [editMenuDescription, setEditMenuDescription] = useState("");
  const [editSpecialNotes, setEditSpecialNotes] = useState("");
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | null>(null);
  const [editPortionsPlanned, setEditPortionsPlanned] = useState(100);
  const [editPortionsActual, setEditPortionsActual] = useState(100);
  const [editNotes, setEditNotes] = useState("");
  const [editItems, setEditItems] = useState<DraftLogItem[]>([]);
  const [editFoodSearch, setEditFoodSearch] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [waCopiedLogId, setWaCopiedLogId] = useState<string | null>(null);
  const [waLastText, setWaLastText] = useState("");

  // Create form state
  const [kitchenId, setKitchenId] = useState("");
  const [logDate, setLogDate] = useState("2026-12-09");
  const [targetGroupId, setTargetGroupId] = useState("");
  const [menuTitle, setMenuTitle] = useState("");
  const [menuDescription, setMenuDescription] = useState("");
  const [specialNotes, setSpecialNotes] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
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
      const pb = tgList.find((g) => g.code === "PORSI_BESAR") || tgList[0];
      if (pb) setTargetGroupId(pb.id);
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
    });
  }, [draftItems, oilAbsorptionPct, selectedTarget]);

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

  async function handleFileToPhoto(
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string | null) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFileToDataUrl(file, 900, 0.72);
      setter(compressed);
    } catch (err) {
      setFeedback({ type: "err", text: err instanceof Error ? err.message : "Gagal memproses foto" });
    } finally {
      e.target.value = "";
    }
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
          targetGroupId,
          menuTitle,
          menuDescription: menuDescription.trim() || null,
          specialNotes: specialNotes.trim() || null,
          photoUrl,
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
        setPhotoUrl(null);
        setMenuDescription("");
        setSpecialNotes("");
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

  function openEditModal(log: KitchenLogRecord) {
    const foodMap = new Map(foods.map((f) => [f.id, f]));
    setDetailLog(null);
    setEditingLog(log);
    setEditDate(log.logDate.slice(0, 10));
    setEditTargetGroupId(log.targetGroup.id);
    setEditMenuTitle(log.menuTitle);
    setEditMenuDescription(log.menuDescription || "");
    setEditSpecialNotes(log.specialNotes || "");
    setEditPhotoUrl(log.photoUrl || null);
    setEditPortionsPlanned(log.portionsPlanned);
    setEditPortionsActual(log.portionsActual);
    setEditNotes(log.notes || "");
    setEditFoodSearch("");
    setEditItems(
      log.items
        .map((it, idx) => {
          const foundFood = foodMap.get(it.foodItemId);
          if (!foundFood) return null;
          return {
            uid: `${it.id}-${idx}`,
            food: foundFood,
            inputMode: (it.inputMode as WeightInputMode) || "BERAT_BERSIH",
            quantity: it.quantity,
            isSubstituted: Boolean(it.isSubstituted),
            notes: it.notes || "",
          };
        })
        .filter((x): x is DraftLogItem => x !== null)
    );
  }

  const editSelectedTarget = useMemo(
    () => targetGroups.find((t) => t.id === editTargetGroupId) || null,
    [targetGroups, editTargetGroupId]
  );

  const editLiveCalc = useMemo(() => {
    if (!editingLog) return null;
    return calculateMenuNutrition({
      ingredients: editItems.map((d) => ({
        food: d.food,
        inputMode: d.inputMode,
        quantity: d.quantity,
        isSubstituted: d.isSubstituted,
        notes: d.notes,
      })),
      yieldPortions: 1,
      portionMultiplier: 1,
      recipeOilAbsorptionPct: 0,
      targetGroup: editSelectedTarget,
    });
  }, [editingLog, editItems, editSelectedTarget]);

  const editQuickSearchFoods = useMemo(() => {
    const q = editFoodSearch.trim().toLowerCase();
    if (!q) return [];
    return foods.filter((f) => f.name.toLowerCase().includes(q)).slice(0, 8);
  }, [foods, editFoodSearch]);

  async function handleSaveEdit() {
    if (!editingLog) return;
    if (!editMenuTitle.trim()) {
      setFeedback({ type: "err", text: "Nama menu tidak boleh kosong." });
      return;
    }
    setEditSaving(true);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        logDate: editDate,
        targetGroupId: editTargetGroupId,
        menuTitle: editMenuTitle.trim(),
        menuDescription: editMenuDescription.trim() || null,
        specialNotes: editSpecialNotes.trim() || null,
        photoUrl: editPhotoUrl,
        portionsPlanned: Math.max(1, editPortionsPlanned),
        portionsActual: Math.max(1, editPortionsActual),
        notes: editNotes,
      };
      if (editItems.length > 0) {
        payload.items = editItems.map((it) => ({
          foodItemId: it.food.id,
          inputMode: it.inputMode,
          quantity: it.quantity,
          isSubstituted: it.isSubstituted,
          notes: it.notes || null,
        }));
      }

      const res = await fetch(`/api/kitchen-logs/${editingLog.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal menyimpan perubahan catatan gizi" });
      } else {
        setEditingLog(null);
        setFeedback({
          type: "ok",
          text: `Catatan gizi "${editMenuTitle.trim()}" berhasil diperbarui dan dihitung ulang.`,
        });
        refreshLogs();
      }
    } finally {
      setEditSaving(false);
    }
  }

  async function handleDeleteLog(log: KitchenLogRecord) {
    const ok = window.confirm(
      `Hapus catatan gizi "${log.menuTitle}" (${log.logDate.slice(0, 10)} — ${log.kitchen.name})? Tindakan ini akan menghapus catatan dari laporan SPPG.`
    );
    if (!ok) return;

    setDeletingId(log.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/kitchen-logs/${log.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Gagal menghapus catatan gizi" });
      } else {
        if (detailLog?.id === log.id) setDetailLog(null);
        setFeedback({
          type: "ok",
          text: `Catatan gizi "${log.menuTitle}" (${log.logDate.slice(0, 10)}) berhasil dihapus.`,
        });
        refreshLogs();
      }
    } finally {
      setDeletingId(null);
    }
  }

  const canVerify = ["ADMIN_PUSAT", "KEPALA_SPPG", "AHLI_GIZI"].includes(userRole);
  const canEditDeleteVerified = userRole === "ADMIN_PUSAT" || userRole === "AHLI_GIZI";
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

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">
                    Kelompok Sasaran MBG (Standar Juknis BGN • 1× Makan/Hari)
                  </label>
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

              {/* Photo, Deskripsi & Catatan Khusus untuk Handbook PDF */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-2 border-t border-[#eef1ec]">
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-[#52635b] mb-1">Foto Menu (Opsional)</label>
                  {photoUrl ? (
                    <div className="relative rounded-xl border border-[#dfe5de] overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrl} alt="Foto Menu" className="w-full h-24 object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotoUrl(null)}
                        className="absolute top-1.5 right-1.5 rounded-full bg-black/70 text-white p-1 cursor-pointer"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-24 rounded-xl border-2 border-dashed border-[#cbd5cb] hover:border-emerald-700 bg-[#f9faf8] cursor-pointer text-center px-2">
                      <Camera className="h-4 w-4 text-emerald-700 mb-1" />
                      <span className="text-[11px] font-semibold text-[#14211b]">Unggah Foto Menu</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileToPhoto(e, setPhotoUrl)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <div className="sm:col-span-8 space-y-2">
                  <div>
                    <label className="block text-xs font-semibold text-[#52635b] mb-1">Deskripsi Menu (untuk Handbook PDF)</label>
                    <textarea
                      rows={2}
                      value={menuDescription}
                      onChange={(e) => setMenuDescription(e.target.value)}
                      placeholder="Deskripsi singkat sajian menu harian..."
                      className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#52635b] mb-1">Catatan Khusus (Alergi / Balita)</label>
                    <input
                      type="text"
                      value={specialNotes}
                      onChange={(e) => setSpecialNotes(e.target.value)}
                      placeholder="Misal: Substitusi nasi menjadi kentang untuk siswa alergi nasi."
                      className="w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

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
                <div className="mt-2 grid grid-cols-4 gap-1.5 text-xs font-num border-t border-white/15 pt-2.5">
                  <div>
                    <div className="text-[10px] text-emerald-200/70">Protein</div>
                    <div className="font-bold">{liveCalc.perPortion.protein}g</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-emerald-200/70">Lemak</div>
                    <div className="font-bold">{liveCalc.perPortion.lemak}g</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-emerald-200/70">Karbo</div>
                    <div className="font-bold">{liveCalc.perPortion.karbohidrat}g</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-emerald-200/70">Serat</div>
                    <div className="font-bold">{liveCalc.perPortion.serat}g</div>
                  </div>
                </div>
              </div>

              <div className="text-xs text-[#52635b] space-y-1">
                <div className="flex justify-between">
                  <span>Ca / Fe / Zinc</span>
                  <span className="font-num font-semibold text-[#14211b]">
                    {liveCalc.perPortion.kalsium} / {liveCalc.perPortion.besi} / {liveCalc.perPortion.zinc} mg
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Vit A / Vit C</span>
                  <span className="font-num font-semibold text-[#14211b]">
                    {liveCalc.perPortion.vitA} mcg / {liveCalc.perPortion.vitC} mg
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Vit B1 / B2 / B3</span>
                  <span className="font-num font-semibold text-[#14211b]">
                    {liveCalc.perPortion.vitB1 ?? 0} / {liveCalc.perPortion.vitB2 ?? 0} / {liveCalc.perPortion.vitB3 ?? 0} mg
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
          <div className="bg-white rounded-2xl border border-[#dfe5de] p-3.5 sm:p-4 grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
            <select
              value={filterKitchenId}
              onChange={(e) => setFilterKitchenId(e.target.value)}
              className="w-full sm:w-auto rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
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
              className="w-full sm:w-auto rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs sm:text-sm"
            >
              <option value="">Semua Status Verifikasi</option>
              <option value="SUBMITTED">Menunggu Verifikasi</option>
              <option value="VERIFIED">Terverifikasi</option>
              <option value="DRAFT">Draft</option>
              <option value="REJECTED">Perlu Revisi</option>
            </select>

            <span className="sm:ml-auto text-xs font-num text-[#52635b]">
              Menampilkan <strong>{logs.length}</strong> catatan harian
            </span>
          </div>

          <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
            {/* Mobile Card List (< md) */}
            <div className="md:hidden divide-y divide-[#eef1ec]">
              {logs.map((l) => (
                <div key={l.id} className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="font-num font-bold text-[#14211b]">{l.logDate.slice(0, 10)}</span>
                        <span className="text-[#94a39c]">•</span>
                        <span className="font-semibold text-emerald-900 truncate">{l.kitchen.name}</span>
                      </div>
                      <div className="text-xs font-bold text-[#14211b] flex items-center gap-1.5 mt-0.5">
                        <span className="truncate">{l.targetGroup.name}</span>
                        {l.photoUrl && (
                          <span title="Foto menu tersedia" className="inline-flex items-center text-emerald-700 shrink-0">
                            <Camera className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-[#52635b] line-clamp-2 mt-0.5">{l.menuTitle}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-xs font-num font-extrabold text-[#14211b]">
                        {l.portionsActual.toLocaleString("id-ID")}
                      </div>
                      <div className="text-[10px] text-[#52635b]">porsi</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#f7f8f5] border border-[#e7ece6] p-2 text-center font-num">
                    <div>
                      <div className="text-[10px] font-sans text-[#52635b]">Energi</div>
                      <div className="text-xs font-bold text-[#14211b]">{l.snapEnergi} kkal</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-[#52635b]">Prot / Lemak</div>
                      <div className="text-xs font-bold text-[#14211b]">{l.snapProtein}g / {l.snapLemak}g</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-[#52635b]">KH / Serat</div>
                      <div className="text-xs font-bold text-[#14211b]">{l.snapKarbo}g / {l.snapSerat}g</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <ComplianceBadge status={l.complianceStatus} />
                    <LogStatusBadge status={l.status} />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setDetailLog(l)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white px-3 py-2 text-xs font-semibold hover:bg-[#f1f4ee] cursor-pointer"
                    >
                      <Eye className="h-3.5 w-3.5" /> Detail
                    </button>
                    {canVerify && l.status === "SUBMITTED" && (
                      <button
                        type="button"
                        onClick={() => handleVerify(l.id, "VERIFIED")}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Verifikasi
                      </button>
                    )}
                    {(canEditDeleteVerified || (canCreate && l.status !== "VERIFIED")) && (
                      <button
                        type="button"
                        onClick={() => openEditModal(l)}
                        className="inline-flex items-center justify-center gap-1 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" /> Edit
                      </button>
                    )}
                    {(canEditDeleteVerified || (canCreate && l.status !== "VERIFIED")) && (
                      <button
                        type="button"
                        disabled={deletingId === l.id}
                        onClick={() => handleDeleteLog(l)}
                        aria-label="Hapus catatan gizi"
                        className="inline-flex items-center justify-center rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-rose-800 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {logs.length === 0 && (
                <div className="py-10 text-center text-xs text-[#52635b] px-4">
                  Belum ada catatan produksi dapur untuk filter ini.
                </div>
              )}
            </div>

            {/* Tablet Landscape & Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-[11px] font-semibold text-[#52635b]">
                  <tr>
                    <th className="py-2.5 px-3">Tanggal &amp; Dapur</th>
                    <th className="py-2.5 px-2.5">Sasaran &amp; Menu</th>
                    <th className="py-2.5 px-2 text-right">Porsi</th>
                    <th className="py-2.5 px-2 text-right">E / P / L</th>
                    <th className="py-2.5 px-2 text-right">KH / Serat</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec]">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-[#f9faf8]">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-num font-semibold text-xs text-[#14211b]">
                          {l.logDate.slice(0, 10)}
                        </div>
                        <div className="text-xs font-semibold text-emerald-900">{l.kitchen.name}</div>
                        <div className="text-[11px] text-[#52635b]">{l.kitchen.sppg.name}</div>
                      </td>
                      <td className="py-2.5 px-2.5 max-w-[200px]">
                        <div className="text-xs font-bold text-[#14211b] flex items-center gap-1.5">
                          <span className="truncate">{l.targetGroup.name}</span>
                          {l.photoUrl && (
                            <span title="Foto menu tersedia" className="inline-flex items-center text-emerald-700 shrink-0">
                              <Camera className="h-3.5 w-3.5" />
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#52635b] truncate">{l.menuTitle}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-num text-xs font-bold whitespace-nowrap">
                        {l.portionsActual.toLocaleString("id-ID")}
                      </td>
                      <td className="py-2.5 px-2 text-right font-num text-xs whitespace-nowrap">
                        <div className="font-bold text-[#14211b]">{l.snapEnergi} kkal</div>
                        <div className="text-[10px] text-[#52635b]">
                          P {l.snapProtein}g • L {l.snapLemak}g
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-num text-xs whitespace-nowrap">
                        <div className="font-bold text-[#14211b]">{l.snapKarbo}g KH</div>
                        <div className="text-[10px] text-[#52635b]">
                          Serat {l.snapSerat}g • Vit C {l.snapVitC}mg
                        </div>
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
                            title="Lihat Detail"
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
                          {(canEditDeleteVerified || (canCreate && l.status !== "VERIFIED")) && (
                            <button
                              type="button"
                              onClick={() => openEditModal(l)}
                              title="Edit catatan gizi"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-900 cursor-pointer"
                            >
                              <Pencil className="h-3 w-3" /> Edit
                            </button>
                          )}
                          {(canEditDeleteVerified || (canCreate && l.status !== "VERIFIED")) && (
                            <button
                              type="button"
                              disabled={deletingId === l.id}
                              onClick={() => handleDeleteLog(l)}
                              title="Hapus catatan gizi"
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 px-2 py-1 text-[11px] font-semibold text-rose-800 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-[#dfe5de] max-w-3xl w-full max-h-[94vh] sm:max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#dfe5de] gap-2">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#14211b] truncate">
                  Detail Snapshot Gizi — {detailLog.kitchen.name}
                </h3>
                <p className="text-[11px] sm:text-xs text-[#52635b]">
                  {detailLog.logDate.slice(0, 10)} • {detailLog.targetGroup.name} •{" "}
                  {detailLog.portionsActual.toLocaleString("id-ID")} porsi aktual
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailLog(null)}
                className="p-2 rounded-lg hover:bg-[#f1f4ee] cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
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

              {(detailLog.photoUrl || detailLog.menuDescription || detailLog.specialNotes) && (
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start rounded-xl border border-[#e7ece6] bg-[#fbfcfa] p-3.5">
                  {detailLog.photoUrl && (
                    <div className="sm:col-span-4">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={detailLog.photoUrl}
                        alt={detailLog.menuTitle}
                        className="w-full h-36 object-cover rounded-lg border border-[#dfe5de]"
                      />
                    </div>
                  )}
                  <div className={detailLog.photoUrl ? "sm:col-span-8 space-y-2" : "sm:col-span-12 space-y-2"}>
                    <div className="text-xs font-bold text-[#14211b]">{detailLog.menuTitle}</div>
                    {detailLog.menuDescription && (
                      <p className="text-xs text-[#3b4c43]">{detailLog.menuDescription}</p>
                    )}
                    {detailLog.specialNotes && (
                      <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-950">
                        <strong>Catatan Khusus (Alergi / Balita):</strong> {detailLog.specialNotes}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Full 14 Nutrients Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-7 gap-2 text-center font-num">
                {[
                  { k: "Energi", v: `${detailLog.snapEnergi} kkal` },
                  { k: "Protein", v: `${detailLog.snapProtein} g` },
                  { k: "Lemak", v: `${detailLog.snapLemak} g` },
                  { k: "Karbo", v: `${detailLog.snapKarbo} g` },
                  { k: "Serat", v: `${detailLog.snapSerat} g` },
                  { k: "Kalsium", v: `${detailLog.snapKalsium} mg` },
                  { k: "Zat Besi", v: `${detailLog.snapBesi} mg` },
                  { k: "Natrium", v: `${detailLog.snapNatrium} mg` },
                  { k: "Zinc", v: `${detailLog.snapZinc} mg` },
                  { k: "Vit A", v: `${detailLog.snapVitA} mcg` },
                  { k: "Vit B1", v: `${detailLog.snapVitB1 ?? 0} mg` },
                  { k: "Vit B2", v: `${detailLog.snapVitB2 ?? 0} mg` },
                  { k: "Vit B3", v: `${detailLog.snapVitB3 ?? 0} mg` },
                  { k: "Vit C", v: `${detailLog.snapVitC} mg` },
                ].map((c) => (
                  <div key={c.k} className="rounded-xl bg-[#f7f8f5] border border-[#e7ece6] p-2">
                    <div className="text-[10px] font-sans text-[#52635b]">{c.k}</div>
                    <div className="text-xs font-bold text-[#14211b] mt-0.5">{c.v}</div>
                  </div>
                ))}
              </div>

              <div>
                <div className="text-xs font-bold text-[#14211b] mb-2">Rincian Bahan Terpakai (Snapshot Audit)</div>
                <div className="overflow-x-auto rounded-xl border border-[#dfe5de]">
                  <table className="w-full text-xs">
                    <thead className="bg-[#f7f8f5] text-[#52635b]">
                      <tr>
                        <th className="py-2 px-3 text-left">Bahan (Sumber)</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap">Input</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap">BDD Eff.</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap">Energi</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap">Prot</th>
                        <th className="py-2 px-3 text-right whitespace-nowrap">KH</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#eef1ec] font-num">
                      {detailLog.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2 px-3 font-sans font-medium text-[#14211b]">
                            {it.foodNameSnap}{" "}
                            <span className="text-[10px] text-[#52635b]">({it.foodSourceSnap})</span>
                          </td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">{it.quantity} g</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">{it.effectiveGrams} g</td>
                          <td className="py-2 px-2 text-right font-semibold whitespace-nowrap">{it.energi} kkal</td>
                          <td className="py-2 px-2 text-right whitespace-nowrap">{it.protein} g</td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">{it.karbohidrat} g</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {detailLog.notes && (
                <div className="rounded-xl bg-[#f7f8f5] p-3 text-xs text-[#52635b]">
                  <strong>Catatan Dapur:</strong> {detailLog.notes}
                </div>
              )}
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-[#dfe5de] bg-[#f9faf8] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const dateKey = detailLog.logDate.slice(0, 10);
                    const sameDayLogs = logs.filter(
                      (x) =>
                        x.logDate.slice(0, 10) === dateKey &&
                        x.kitchen.id === detailLog.kitchen.id
                    );
                    const text = formatWaNutritionFromLogs(
                      sameDayLogs.length > 0 ? sameDayLogs : [detailLog]
                    );
                    if (!text) return;
                    await copyTextToClipboard(text);
                    setWaLastText(text);
                    setWaCopiedLogId(detailLog.id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#25D366]/60 bg-[#ebfdf2] hover:bg-[#d8f9e5] px-3.5 py-2 text-xs font-semibold text-[#116434] cursor-pointer"
                >
                  {waCopiedLogId === detailLog.id ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#15803d]" /> Tersalin WA
                    </>
                  ) : (
                    <>
                      <MessageCircle className="h-3.5 w-3.5 text-[#16a34a]" /> Salin WA
                    </>
                  )}
                </button>
                {waCopiedLogId === detailLog.id && waLastText && (
                  <a
                    href={buildWhatsAppShareUrl(waLastText)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl bg-[#16a34a] hover:bg-[#15803d] px-3 py-2 text-xs font-bold text-white"
                  >
                    Buka WA <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {(canEditDeleteVerified || detailLog.status !== "VERIFIED") && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditModal(detailLog)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3.5 py-2 text-xs font-semibold text-amber-900 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit Catatan
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === detailLog.id}
                      onClick={() => handleDeleteLog(detailLog)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3.5 py-2 text-xs font-semibold text-rose-800 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Hapus
                    </button>
                  </>
                )}
              </div>

              {canVerify && detailLog.status !== "VERIFIED" && (
                <div className="flex items-center gap-2">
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
        </div>
      )}

      {/* Edit Kitchen Log Modal (Admin Pusat & Ahli Gizi — termasuk catatan VERIFIED + Foto Menu) */}
      {editingLog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4">
          <div className="bg-white rounded-2xl border border-[#dfe5de] max-w-4xl w-full max-h-[94vh] sm:max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#dfe5de] gap-2">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-bold text-[#14211b] truncate">
                  Edit Pencatatan Gizi — {editingLog.kitchen.name}
                </h3>
                <p className="text-[11px] sm:text-xs text-[#52635b]">
                  Perubahan gramasi, foto menu, deskripsi, atau catatan khusus otomatis diperbarui di Handbook Laporan SPPG
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="p-2 rounded-lg hover:bg-[#f1f4ee] cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto space-y-4 sm:space-y-5">
              {/* Live Recalculated Full Nutrition Strip */}
              {editLiveCalc && (
                <div className="rounded-xl bg-[#0f291e] text-white p-3.5 sm:p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-3 sm:gap-5 font-num w-full sm:w-auto">
                      <div>
                        <div className="text-[10px] font-sans text-emerald-200/80">Energi</div>
                        <div className="text-base sm:text-lg font-extrabold">{editLiveCalc.perPortion.energi} kkal</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-emerald-200/80">Protein</div>
                        <div className="text-base sm:text-lg font-extrabold">{editLiveCalc.perPortion.protein} g</div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-emerald-200/80">Lemak / KH / Serat</div>
                        <div className="text-xs sm:text-sm font-bold mt-0.5 sm:mt-1">
                          {editLiveCalc.perPortion.lemak}g / {editLiveCalc.perPortion.karbohidrat}g / {editLiveCalc.perPortion.serat}g
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] font-sans text-emerald-200/80">Vit A / C / B1-B2-B3</div>
                        <div className="text-[11px] sm:text-xs font-semibold mt-0.5 sm:mt-1 text-emerald-200">
                          A:{editLiveCalc.perPortion.vitA} • C:{editLiveCalc.perPortion.vitC} • B:{editLiveCalc.perPortion.vitB1 ?? 0}/{editLiveCalc.perPortion.vitB2 ?? 0}/{editLiveCalc.perPortion.vitB3 ?? 0}
                        </div>
                      </div>
                    </div>
                    {editLiveCalc.akgComparison && (
                      <ComplianceBadge status={editLiveCalc.akgComparison.complianceStatus} />
                    )}
                  </div>
                </div>
              )}

              {/* Metadata Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#52635b] mb-1">Tanggal Produksi</label>
                  <input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-num"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#52635b] mb-1">
                    Kelompok Porsi MBG
                  </label>
                  <select
                    value={editTargetGroupId}
                    onChange={(e) => setEditTargetGroupId(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-semibold"
                  >
                    {targetGroups.map((tg) => (
                      <option key={tg.id} value={tg.id}>
                        {tg.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="col-span-2">
                  <label className="block font-semibold text-[#52635b] mb-1">Nama Menu</label>
                  <input
                    type="text"
                    value={editMenuTitle}
                    onChange={(e) => setEditMenuTitle(e.target.value)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#52635b] mb-1">Porsi Rencana</label>
                  <input
                    type="number"
                    min={1}
                    value={editPortionsPlanned}
                    onChange={(e) => setEditPortionsPlanned(Number(e.target.value) || 1)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-num font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#52635b] mb-1">Porsi Aktual</label>
                  <input
                    type="number"
                    min={1}
                    value={editPortionsActual}
                    onChange={(e) => setEditPortionsActual(Number(e.target.value) || 1)}
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-num font-bold"
                  />
                </div>
              </div>

              {/* Photo, Deskripsi & Special Notes in Edit Modal */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
                <div className="sm:col-span-4">
                  <label className="block font-semibold text-[#52635b] mb-1">Foto Menu (Handbook PDF)</label>
                  {editPhotoUrl ? (
                    <div className="relative rounded-xl border border-[#dfe5de] overflow-hidden">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={editPhotoUrl} alt="Foto Menu" className="w-full h-28 object-cover" />
                      <button
                        type="button"
                        onClick={() => setEditPhotoUrl(null)}
                        className="absolute top-1.5 right-1.5 rounded-full bg-black/70 text-white p-1.5 cursor-pointer"
                        title="Hapus foto"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-28 rounded-xl border-2 border-dashed border-[#cbd5cb] hover:border-emerald-700 bg-[#f9faf8] cursor-pointer text-center px-2">
                      <Camera className="h-5 w-5 text-emerald-700 mb-1" />
                      <span className="text-[11px] font-semibold text-[#14211b]">Unggah Foto Menu</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleFileToPhoto(e, setEditPhotoUrl)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
                <div className="sm:col-span-8 space-y-2">
                  <div>
                    <label className="block font-semibold text-[#52635b] mb-1">Deskripsi Menu</label>
                    <textarea
                      rows={2}
                      value={editMenuDescription}
                      onChange={(e) => setEditMenuDescription(e.target.value)}
                      placeholder="Deskripsi sajian menu yang tampil di Handbook PDF..."
                      className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#52635b] mb-1">Catatan Khusus (Alergi / Balita)</label>
                    <input
                      type="text"
                      value={editSpecialNotes}
                      onChange={(e) => setEditSpecialNotes(e.target.value)}
                      placeholder="Catatan substitusi alergi atau menu khusus balita..."
                      className="w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Editable Ingredients */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold text-[#14211b]">
                    Komposisi Bahan per Porsi ({editItems.length} bahan)
                  </label>
                  <div className="relative w-full sm:w-64">
                    <Search className="h-3.5 w-3.5 text-[#52635b] absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={editFoodSearch}
                      onChange={(e) => setEditFoodSearch(e.target.value)}
                      placeholder="Tambah bahan TKPI/DKBM..."
                      className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] pl-8 pr-3 py-2 sm:py-1.5 text-xs"
                    />
                    {editQuickSearchFoods.length > 0 && (
                      <div className="absolute right-0 left-0 top-full mt-1 z-20 rounded-xl border border-[#dfe5de] bg-white shadow-lg max-h-48 overflow-y-auto divide-y divide-[#eef1ec]">
                        {editQuickSearchFoods.map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              setEditItems((prev) => [
                                ...prev,
                                {
                                  uid: `${f.id}-${Date.now()}`,
                                  food: f,
                                  inputMode: f.bddPct < 100 ? "BERAT_KOTOR" : "BERAT_BERSIH",
                                  quantity: 50,
                                  isSubstituted: false,
                                  notes: "",
                                },
                              ]);
                              setEditFoodSearch("");
                            }}
                            className="w-full text-left px-3 py-2.5 sm:py-2 text-xs hover:bg-emerald-50 flex justify-between cursor-pointer"
                          >
                            <span className="font-medium text-[#14211b] truncate">{f.name}</span>
                            <span className="font-num text-[11px] text-[#52635b] shrink-0 ml-2">
                              {f.energi} kkal
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {editItems.length > 0 ? (
                  <>
                    {/* Mobile Card Rows (< sm) */}
                    <div className="sm:hidden border border-[#dfe5de] rounded-xl divide-y divide-[#eef1ec]">
                      {editItems.map((it) => (
                        <div key={it.uid} className="p-3 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-xs font-semibold text-[#14211b]">
                              {it.food.name}
                              <span className="ml-1.5 text-[10px] font-normal text-[#52635b]">
                                (BDD {it.food.bddPct}%)
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setEditItems((prev) => prev.filter((x) => x.uid !== it.uid))
                              }
                              className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg shrink-0 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={it.inputMode}
                              onChange={(e) =>
                                setEditItems((prev) =>
                                  prev.map((x) =>
                                    x.uid === it.uid
                                      ? { ...x, inputMode: e.target.value as WeightInputMode }
                                      : x
                                  )
                                )
                              }
                              className="rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 text-xs"
                            >
                              <option value="BERAT_BERSIH">Berat Bersih</option>
                              <option value="BERAT_KOTOR">Berat Kotor (+BDD)</option>
                              <option value="BERAT_MATANG">Berat Matang (Fk)</option>
                            </select>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                step="0.5"
                                min={0.1}
                                value={it.quantity}
                                onChange={(e) =>
                                  setEditItems((prev) =>
                                    prev.map((x) =>
                                      x.uid === it.uid
                                        ? { ...x, quantity: Math.max(0.1, Number(e.target.value) || 0) }
                                        : x
                                    )
                                  )
                                }
                                className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 text-right font-num font-bold text-xs"
                              />
                              <span className="text-xs text-[#52635b] shrink-0">g</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Tablet & Desktop Table (>= sm) */}
                    <div className="hidden sm:block border border-[#dfe5de] rounded-xl overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-[#f7f8f5] text-[#52635b]">
                          <tr>
                            <th className="py-2 px-3 text-left">Bahan</th>
                            <th className="py-2 px-2 text-left">Mode Berat</th>
                            <th className="py-2 px-2 text-right">Gram</th>
                            <th className="py-2 px-2 text-right">Aksi</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#eef1ec]">
                          {editItems.map((it) => (
                            <tr key={it.uid}>
                              <td className="py-2 px-3 font-medium text-[#14211b]">
                                {it.food.name}
                                <span className="ml-1.5 text-[10px] text-[#52635b]">
                                  (BDD {it.food.bddPct}%)
                                </span>
                              </td>
                              <td className="py-2 px-2">
                                <select
                                  value={it.inputMode}
                                  onChange={(e) =>
                                    setEditItems((prev) =>
                                      prev.map((x) =>
                                        x.uid === it.uid
                                          ? { ...x, inputMode: e.target.value as WeightInputMode }
                                          : x
                                      )
                                    )
                                  }
                                  className="rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2 py-1 text-[11px]"
                                >
                                  <option value="BERAT_BERSIH">Berat Bersih</option>
                                  <option value="BERAT_KOTOR">Berat Kotor (+BDD)</option>
                                  <option value="BERAT_MATANG">Berat Matang (Fk)</option>
                                </select>
                              </td>
                              <td className="py-2 px-2 text-right">
                                <input
                                  type="number"
                                  step="0.5"
                                  min={0.1}
                                  value={it.quantity}
                                  onChange={(e) =>
                                    setEditItems((prev) =>
                                      prev.map((x) =>
                                        x.uid === it.uid
                                          ? { ...x, quantity: Math.max(0.1, Number(e.target.value) || 0) }
                                          : x
                                      )
                                    )
                                  }
                                  className="w-20 rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2 py-1 text-right font-num font-bold"
                                />
                              </td>
                              <td className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditItems((prev) => prev.filter((x) => x.uid !== it.uid))
                                  }
                                  className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <div className="rounded-xl border border-dashed border-[#dfe5de] p-4 text-center text-xs text-[#52635b]">
                    Catatan ini tidak memiliki rincian bahan satuan (atau semua bahan dihapus). Anda masih bisa menyimpan perubahan metadata, atau tambahkan bahan TKPI di atas untuk hitung ulang gizi.
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Catatan Operasional</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3 border-t border-[#dfe5de] bg-[#f9faf8] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLog(null)}
                className="rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                id="btn-save-edit-log"
                type="button"
                disabled={editSaving}
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 px-5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                <CheckCircle2 className="h-4 w-4" />
                {editSaving ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
