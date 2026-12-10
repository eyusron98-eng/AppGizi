"use client";

import React, { useEffect, useState } from "react";
import { CalendarRange, Plus, X, CheckCircle2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge } from "@/components/StatusBadge";
import { MEAL_TIME_SHORT_LABELS } from "@/lib/constants";

interface CycleItem {
  id: string;
  dayNumber: number;
  mealTime: string;
  portionMultiplier: number;
  targetGroup: { id: string; code: string; name: string };
  recipe: { id: string; code: string; name: string };
  computed: {
    perPortion: { energi: number; protein: number; lemak: number; karbohidrat: number; serat: number };
    akgComparison?: {
      complianceStatus: string;
      percentages: { energi: number; protein: number };
      targets: { energi: number; protein: number };
    };
  };
}

interface MenuCycleRecord {
  id: string;
  name: string;
  cycleDays: number;
  startDate: string;
  endDate: string | null;
  notes: string | null;
  sppg: { id: string; code: string; name: string };
  items: CycleItem[];
}

interface SimpleOption {
  id: string;
  code: string;
  name: string;
  portionScale?: number;
}

export default function MenuCyclesPage() {
  const [cycles, setCycles] = useState<MenuCycleRecord[]>([]);
  const [sppgs, setSppgs] = useState<SimpleOption[]>([]);
  const [recipes, setRecipes] = useState<SimpleOption[]>([]);
  const [targetGroups, setTargetGroups] = useState<SimpleOption[]>([]);
  const [selectedCycleId, setSelectedCycleId] = useState("");
  const [showModal, setShowModal] = useState(false);

  // Create form
  const [sppgId, setSppgId] = useState("");
  const [name, setName] = useState("Siklus Menu 7 Hari — Januari 2027");
  const [cycleDays, setCycleDays] = useState(7);
  const [startDate, setStartDate] = useState("2027-01-01");
  const [targetGroupId, setTargetGroupId] = useState("");
  const [mealTime, setMealTime] = useState("MAKAN_SIANG");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  async function loadAll() {
    const [cRes, sRes, rRes, tRes] = await Promise.all([
      fetch("/api/menu-cycles").then((r) => (r.ok ? r.json() : { cycles: [] })),
      fetch("/api/sppg").then((r) => (r.ok ? r.json() : { sppgs: [] })),
      fetch("/api/recipes").then((r) => (r.ok ? r.json() : { recipes: [] })),
      fetch("/api/target-groups").then((r) => (r.ok ? r.json() : { targetGroups: [] })),
    ]);
    const cList: MenuCycleRecord[] = cRes.cycles || [];
    setCycles(cList);
    if (cList.length > 0 && !selectedCycleId) setSelectedCycleId(cList[0].id);

    const sList: SimpleOption[] = sRes.sppgs || [];
    setSppgs(sList);
    if (sList.length > 0 && !sppgId) setSppgId(sList[0].id);

    setRecipes(rRes.recipes || []);
    const tList: SimpleOption[] = tRes.targetGroups || [];
    setTargetGroups(tList);
    const sd46 = tList.find((x) => x.code === "SD_4_6") || tList[0];
    if (sd46 && !targetGroupId) setTargetGroupId(sd46.id);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/menu-cycles").then((r) => (r.ok ? r.json() : { cycles: [] })),
      fetch("/api/sppg").then((r) => (r.ok ? r.json() : { sppgs: [] })),
      fetch("/api/recipes").then((r) => (r.ok ? r.json() : { recipes: [] })),
      fetch("/api/target-groups").then((r) => (r.ok ? r.json() : { targetGroups: [] })),
    ]).then(([cRes, sRes, rRes, tRes]) => {
      if (cancelled) return;
      const cList: MenuCycleRecord[] = cRes.cycles || [];
      setCycles(cList);
      if (cList.length > 0) setSelectedCycleId(cList[0].id);
      const sList: SimpleOption[] = sRes.sppgs || [];
      setSppgs(sList);
      if (sList.length > 0) setSppgId(sList[0].id);
      setRecipes(rRes.recipes || []);
      const tList: SimpleOption[] = tRes.targetGroups || [];
      setTargetGroups(tList);
      const sd46 = tList.find((x) => x.code === "SD_4_6") || tList[0];
      if (sd46) setTargetGroupId(sd46.id);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeCycle = cycles.find((c) => c.id === selectedCycleId) || cycles[0] || null;

  // Group items by dayNumber
  const groupedDays = activeCycle
    ? Array.from({ length: activeCycle.cycleDays }, (_, i) => i + 1).map((day) => ({
        day,
        items: activeCycle.items.filter((it) => it.dayNumber === day),
      }))
    : [];

  async function handleCreateCycle(e: React.FormEvent) {
    e.preventDefault();
    if (!sppgId || !targetGroupId || recipes.length === 0) return;
    setSaving(true);
    setMsg("");
    try {
      const tg = targetGroups.find((x) => x.id === targetGroupId);
      const scale = tg?.portionScale || 1.0;
      const items = Array.from({ length: cycleDays }, (_, i) => ({
        dayNumber: i + 1,
        mealTime,
        targetGroupId,
        recipeId: recipes[i % recipes.length].id,
        portionMultiplier: scale,
      }));

      const res = await fetch("/api/menu-cycles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sppgId, name, cycleDays, startDate, items }),
      });
      if (res.ok) {
        const d = await res.json();
        setShowModal(false);
        setMsg(`Siklus "${name}" berhasil dibuat!`);
        await loadAll();
        if (d.cycle?.id) setSelectedCycleId(d.cycle.id);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Siklus Menu MBG"
      subtitle="Perencanaan siklus menu 7–14 hari per SPPG lengkap dengan evaluasi otomatis % AKG per kelompok sasaran"
      actions={
        <button
          id="btn-new-cycle"
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
        >
          <Plus className="h-4 w-4" /> Buat Siklus Baru
        </button>
      }
    >
      {msg && (
        <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4" /> {msg}
        </div>
      )}

      {/* Cycle Selector */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 mb-6 flex flex-wrap items-center gap-3">
        <CalendarRange className="h-5 w-5 text-emerald-700" />
        <select
          value={activeCycle?.id || ""}
          onChange={(e) => setSelectedCycleId(e.target.value)}
          className="flex-1 min-w-[240px] rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3.5 py-2 text-sm font-semibold"
        >
          {cycles.map((c) => (
            <option key={c.id} value={c.id}>
              {c.sppg.name} — {c.name} ({c.cycleDays} Hari)
            </option>
          ))}
        </select>
        {activeCycle && (
          <div className="text-xs text-[#52635b] font-num">
            Mulai: <strong>{activeCycle.startDate.slice(0, 10)}</strong> • Total {activeCycle.items.length} jadwal menu
          </div>
        )}
      </div>

      {/* Day Cards Grid */}
      {activeCycle ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {groupedDays.map(({ day, items }) => (
            <div key={day} className="bg-white rounded-2xl border border-[#dfe5de] p-4">
              <div className="flex items-center justify-between border-b border-[#eef1ec] pb-2.5 mb-3">
                <span className="inline-flex items-center gap-2 text-sm font-bold text-[#14211b]">
                  <span className="h-6 w-6 rounded-lg bg-[#0f5132] text-white text-xs font-num flex items-center justify-center">
                    {day}
                  </span>
                  Hari ke-{day}
                </span>
                <span className="text-xs text-[#52635b]">{items.length} kelompok sasaran</span>
              </div>

              <div className="space-y-2.5">
                {items.map((it) => (
                  <div
                    key={it.id}
                    className="rounded-xl bg-[#f9faf8] border border-[#e7ece6] p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-emerald-900">
                        {it.targetGroup.name} • {MEAL_TIME_SHORT_LABELS[it.mealTime]}
                      </span>
                      {it.computed.akgComparison && (
                        <ComplianceBadge status={it.computed.akgComparison.complianceStatus} />
                      )}
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#14211b]">{it.recipe.name}</div>
                    <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-num text-[#52635b]">
                      <span>
                        Energi: <strong className="text-[#14211b]">{it.computed.perPortion.energi} kkal</strong> (
                        {it.computed.akgComparison?.percentages.energi ?? 0}%)
                      </span>
                      <span>
                        Protein: <strong className="text-[#14211b]">{it.computed.perPortion.protein} g</strong> (
                        {it.computed.akgComparison?.percentages.protein ?? 0}%)
                      </span>
                      <span>Skala: {it.portionMultiplier}×</span>
                    </div>
                  </div>
                ))}
                {items.length === 0 && (
                  <div className="text-xs text-[#52635b] py-3 text-center">Belum ada jadwal menu.</div>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-12 text-center text-sm text-[#52635b]">
          Belum ada siklus menu. Klik &ldquo;Buat Siklus Baru&rdquo; untuk menyusun jadwal menu SPPG.
        </div>
      )}

      {/* Modal Create Cycle */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form
            onSubmit={handleCreateCycle}
            className="bg-white rounded-2xl border border-[#dfe5de] max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#14211b]">Buat Siklus Menu SPPG Baru</h3>
              <button type="button" onClick={() => setShowModal(false)} className="p-1 rounded-lg hover:bg-[#f1f4ee]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Unit SPPG</label>
              <select
                value={sppgId}
                onChange={(e) => setSppgId(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
              >
                {sppgs.map((s) => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">Nama Siklus Menu</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Durasi Siklus</label>
                <select
                  value={cycleDays}
                  onChange={(e) => setCycleDays(Number(e.target.value))}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                >
                  <option value={7}>7 Hari (Mingguan)</option>
                  <option value={10}>10 Hari (Standar Institusi)</option>
                  <option value={14}>14 Hari (2 Mingguan)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Tanggal Mulai</label>
                <input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Kelompok Sasaran Utama</label>
                <select
                  value={targetGroupId}
                  onChange={(e) => setTargetGroupId(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                >
                  {targetGroups.map((tg) => (
                    <option key={tg.id} value={tg.id}>{tg.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#52635b] mb-1">Waktu Makan</label>
                <select
                  value={mealTime}
                  onChange={(e) => setMealTime(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                >
                  <option value="MAKAN_PAGI">Makan Pagi</option>
                  <option value="MAKAN_SIANG">Makan Siang</option>
                  <option value="SELINGAN">Selingan</option>
                </select>
              </div>
            </div>

            <p className="text-xs text-[#52635b] bg-[#f7f8f5] rounded-xl p-3">
              Sistem otomatis merotasi pustaka resep paket menu standar MBG secara bervariasi untuk seluruh hari siklus sesuai skala porsi kelompok sasaran.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                {saving ? "Menyimpan..." : "Simpan Siklus Menu"}
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
