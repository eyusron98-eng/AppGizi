"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  FolderOpen,
  FileSpreadsheet,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ShieldCheck,
  Trash2,
  Info,
  Zap,
  Square,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge } from "@/components/StatusBadge";
import {
  calculateMenuNutrition,
  type FoodNutrientSource,
  type TargetGroupRef,
  type WeightInputMode,
} from "@/lib/nutrition-engine";
import type { ParsedKitchenMenuSheet, ParsedSheetIngredient } from "@/lib/drive-menu-parser";

interface DriveFolder {
  id: string;
  name: string;
  isKitchenFolder: boolean;
  matchedKitchen: { id: string; code: string; name: string; sppgName: string } | null;
}

interface DriveSpreadsheet {
  id: string;
  name: string;
  modifiedTime: string | null;
  isMenuPeriod?: boolean;
  webUrl: string;
}

interface BulkKitchenSummary {
  kitchenName: string;
  filesProcessed: number;
  verifiedDays: number;
  createdLogs: number;
  skippedDuplicate: number;
  skippedFuture: number;
  errors: number;
}

interface SheetTabItem {
  id: number;
  title: string;
  isDailyMenuTab: boolean;
  inferredDate?: string | null;
  isConfirmed?: boolean;
  confirmedLogsCount?: number;
}

interface KitchenOpt {
  id: string;
  code: string;
  name: string;
  sppgName: string;
}

interface TargetGroupOpt extends TargetGroupRef {
  id: string;
  ageRange: string;
}

interface FoodOpt extends FoodNutrientSource {
  code: string;
  category: string;
}

interface EditableRow extends ParsedSheetIngredient {
  uid: string;
  included: boolean;
}

function getYesterdayLocalIso(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function DriveSyncPage() {
  const [rootFolderId, setRootFolderId] = useState("1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG");
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const [kitchens, setKitchens] = useState<KitchenOpt[]>([]);
  const [foods, setFoods] = useState<FoodOpt[]>([]);
  const [targetGroups, setTargetGroups] = useState<TargetGroupOpt[]>([]);

  const [selectedFolderId, setSelectedFolderId] = useState("");
  const [spreadsheets, setSpreadsheets] = useState<DriveSpreadsheet[]>([]);
  const [selectedSpreadsheetId, setSelectedSpreadsheetId] = useState("");
  const [tabs, setTabs] = useState<SheetTabItem[]>([]);
  const [selectedTab, setSelectedTab] = useState("");

  const [parsed, setParsed] = useState<ParsedKitchenMenuSheet | null>(null);
  const [rows, setRows] = useState<EditableRow[]>([]);

  // Confirmation settings (1× makan MBG per hari sesuai Juknis BGN)
  const [kitchenId, setKitchenId] = useState("");
  const [logDate, setLogDate] = useState("2026-12-09");
  const [menuTitle, setMenuTitle] = useState("");
  const [targetBesarId, setTargetBesarId] = useState("");
  const [targetKecilId, setTargetKecilId] = useState("");
  const [saveBesar, setSaveBesar] = useState(true);
  const [saveKecil, setSaveKecil] = useState(true);
  const [portionsBesar, setPortionsBesar] = useState(0);
  const [portionsKecil, setPortionsKecil] = useState(0);
  const [agNotes, setAgNotes] = useState("");

  const [loadingFolders, setLoadingFolders] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingTabs, setLoadingTabs] = useState(false);
  const [loadingParse, setLoadingParse] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successInfo, setSuccessInfo] = useState<{ label: string; energi: number; protein: number; compliance: string }[] | null>(null);

  // Bulk auto-verify past periods state
  const [bulkScopeFolderId, setBulkScopeFolderId] = useState("ALL");
  const [bulkCutoffDate, setBulkCutoffDate] = useState(() => getYesterdayLocalIso());
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkStatusText, setBulkStatusText] = useState("");
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [bulkTotals, setBulkTotals] = useState({
    verifiedDays: 0,
    createdLogs: 0,
    skippedDuplicate: 0,
    skippedFuture: 0,
    errors: 0,
  });
  const [bulkSummaries, setBulkSummaries] = useState<BulkKitchenSummary[]>([]);
  const [bulkDone, setBulkDone] = useState(false);
  const [userRole, setUserRole] = useState("");
  const stopBulkRef = useRef(false);

  // Initial load: Auth role + Drive folders + PostgreSQL foods & target groups
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/drive-sync/folders?rootId=${encodeURIComponent(rootFolderId)}`).then((r) => r.json()),
      fetch("/api/foods").then((r) => (r.ok ? r.json() : { foods: [] })),
      fetch("/api/target-groups").then((r) => (r.ok ? r.json() : { targetGroups: [] })),
    ])
      .then(([meRes, driveRes, foodsRes, tgRes]) => {
        if (cancelled) return;
        if (meRes?.user?.role) setUserRole(meRes.user.role);
        if (driveRes.error) {
          setErrorMsg(driveRes.error);
        } else {
          const fList: DriveFolder[] = driveRes.folders || [];
          setFolders(fList);
          setKitchens(driveRes.kitchens || []);
          const firstKitchenFolder = fList.find((f) => f.isKitchenFolder) || fList[0];
          if (firstKitchenFolder) {
            setSelectedFolderId(firstKitchenFolder.id);
            if (firstKitchenFolder.matchedKitchen) {
              setKitchenId(firstKitchenFolder.matchedKitchen.id);
            } else if (driveRes.kitchens?.[0]) {
              setKitchenId(driveRes.kitchens[0].id);
            }
          }
        }
        setFoods(foodsRes.foods || []);
        const tgList: TargetGroupOpt[] = tgRes.targetGroups || [];
        setTargetGroups(tgList);
        const pb = tgList.find((g) => g.code === "PORSI_BESAR") || tgList[0];
        const pk = tgList.find((g) => g.code === "PORSI_KECIL") || tgList[tgList.length - 1];
        if (pb) setTargetBesarId(pb.id);
        if (pk) setTargetKecilId(pk.id);
      })
      .finally(() => {
        if (!cancelled) setLoadingFolders(false);
      });

    return () => {
      cancelled = true;
    };
  }, [rootFolderId]);

  // When folder changes -> load spreadsheets
  useEffect(() => {
    if (!selectedFolderId) return;
    let cancelled = false;
    const folderObj = folders.find((f) => f.id === selectedFolderId);

    fetch(`/api/drive-sync/files?folderId=${encodeURIComponent(selectedFolderId)}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (folderObj?.matchedKitchen) {
          setKitchenId(folderObj.matchedKitchen.id);
        }
        if (d.error) {
          setErrorMsg(d.error);
          setSpreadsheets([]);
        } else {
          const list: DriveSpreadsheet[] = d.spreadsheets || [];
          setSpreadsheets(list);
          setSelectedSpreadsheetId(list[0]?.id || "");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFiles(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFolderId, folders]);

  const activeSpreadsheet = useMemo(
    () => spreadsheets.find((s) => s.id === selectedSpreadsheetId) || null,
    [spreadsheets, selectedSpreadsheetId]
  );

  // When spreadsheet changes -> load sheet tabs + per-day confirmation status
  useEffect(() => {
    if (!selectedSpreadsheetId) return;
    let cancelled = false;
    const params = new URLSearchParams({
      spreadsheetId: selectedSpreadsheetId,
      spreadsheetTitle: activeSpreadsheet?.name || "",
    });
    if (kitchenId) params.set("kitchenId", kitchenId);

    fetch(`/api/drive-sync/tabs?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) {
          setErrorMsg(d.error);
          setTabs([]);
        } else {
          const tList: SheetTabItem[] = d.tabs || [];
          setTabs(tList);
          const firstUnconfirmed = tList.find((t) => t.isDailyMenuTab && !t.isConfirmed);
          const firstDaily = firstUnconfirmed || tList.find((t) => t.isDailyMenuTab) || tList[0];
          setSelectedTab(firstDaily?.title || "");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTabs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSpreadsheetId, kitchenId, activeSpreadsheet]);

  // When tab changes -> read & parse daily menu from Google Sheets
  useEffect(() => {
    if (!selectedSpreadsheetId || !selectedTab) return;
    let cancelled = false;

    const params = new URLSearchParams({
      spreadsheetId: selectedSpreadsheetId,
      sheetName: selectedTab,
      spreadsheetTitle: activeSpreadsheet?.name || "",
    });

    fetch(`/api/drive-sync/parse?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) {
          setErrorMsg(d.error);
          setParsed(null);
          setRows([]);
        } else if (d.parsed) {
          const p: ParsedKitchenMenuSheet = d.parsed;
          setErrorMsg("");
          setSuccessInfo(null);
          setParsed(p);
          setLogDate(p.inferredDate);
          setMenuTitle(p.menuTitleSummary);
          setPortionsBesar(p.porsiBesar.totalPorsi || 1000);
          setPortionsKecil(p.porsiKecil.totalPorsi || 500);
          setSaveBesar((p.porsiBesar.totalPorsi || 0) > 0);
          setSaveKecil((p.porsiKecil.totalPorsi || 0) > 0);
          setRows(
            p.ingredients.map((ing, idx) => ({
              ...ing,
              uid: `${ing.rowNumber}-${idx}`,
              included: true,
            }))
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingParse(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedSpreadsheetId, selectedTab, activeSpreadsheet]);

  const foodMap = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods]);
  const tgBesar = useMemo(() => targetGroups.find((g) => g.id === targetBesarId) || null, [targetGroups, targetBesarId]);
  const tgKecil = useMemo(() => targetGroups.find((g) => g.id === targetKecilId) || null, [targetGroups, targetKecilId]);

  const calcBesar = useMemo(() => {
    const active = rows
      .filter((r) => r.included && r.matchedFoodId && r.gramsBesar > 0 && foodMap.has(r.matchedFoodId))
      .map((r) => ({
        food: foodMap.get(r.matchedFoodId!)!,
        inputMode: r.suggestedInputMode,
        quantity: r.gramsBesar,
        componentType: r.menuGroup,
      }));
    return calculateMenuNutrition({
      ingredients: active,
      yieldPortions: 1,
      portionMultiplier: 1,
      recipeOilAbsorptionPct: 0,
      targetGroup: tgBesar,
    });
  }, [rows, foodMap, tgBesar]);

  const calcKecil = useMemo(() => {
    const active = rows
      .filter((r) => r.included && r.matchedFoodId && r.gramsKecil > 0 && foodMap.has(r.matchedFoodId))
      .map((r) => ({
        food: foodMap.get(r.matchedFoodId!)!,
        inputMode: r.suggestedInputMode,
        quantity: r.gramsKecil,
        componentType: r.menuGroup,
      }));
    return calculateMenuNutrition({
      ingredients: active,
      yieldPortions: 1,
      portionMultiplier: 1,
      recipeOilAbsorptionPct: 0,
      targetGroup: tgKecil,
    });
  }, [rows, foodMap, tgKecil]);

  function updateRow(uid: string, patch: Partial<EditableRow>) {
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  }

  async function handleConfirmAg() {
    const validItems = rows.filter((r) => r.included && r.matchedFoodId);
    if (!kitchenId || validItems.length === 0) {
      setErrorMsg("Pastikan dapur dipilih dan minimal 1 bahan sudah dipetakan ke database TKPI/DKBM.");
      return;
    }
    if (!saveBesar && !saveKecil) {
      setErrorMsg("Centang minimal salah satu Porsi Besar atau Porsi Kecil untuk disimpan.");
      return;
    }

    setConfirming(true);
    setErrorMsg("");
    setSuccessInfo(null);
    try {
      const res = await fetch("/api/drive-sync/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kitchenId,
          logDate,
          menuTitle,
          spreadsheetName: activeSpreadsheet?.name || "",
          sheetName: selectedTab,
          saveBesar,
          saveKecil,
          targetGroupBesarId: targetBesarId,
          targetGroupKecilId: targetKecilId,
          portionsBesar: Math.max(1, portionsBesar),
          portionsKecil: Math.max(1, portionsKecil),
          agNotes,
          items: validItems.map((r) => ({
            foodItemId: r.matchedFoodId!,
            inputMode: r.suggestedInputMode,
            gramsBesar: r.gramsBesar,
            gramsKecil: r.gramsKecil,
            menuGroup: r.menuGroup,
            bahanRaw: r.bahanRaw,
            notes: r.agNote,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Gagal mengonfirmasi log gizi");
      } else {
        setSuccessInfo(data.createdLogs || []);
        setTabs((prev) =>
          prev.map((t) => (t.title === selectedTab ? { ...t, isConfirmed: true } : t))
        );
      }
    } finally {
      setConfirming(false);
    }
  }

  async function handleBulkVerifyPastMenus() {
    const cutoff = bulkCutoffDate || getYesterdayLocalIso();
    const targetFolders = folders.filter(
      (f) =>
        f.matchedKitchen &&
        (bulkScopeFolderId === "ALL" || f.id === bulkScopeFolderId)
    );
    if (targetFolders.length === 0) {
      setErrorMsg("Belum ada folder dapur yang terhubung dengan SPPG.");
      return;
    }

    stopBulkRef.current = false;
    setBulkRunning(true);
    setBulkDone(false);
    setErrorMsg("");
    setBulkSummaries([]);
    setBulkTotals({
      verifiedDays: 0,
      createdLogs: 0,
      skippedDuplicate: 0,
      skippedFuture: 0,
      errors: 0,
    });
    setBulkProgress({ done: 0, total: 0 });
    setBulkStatusText("Memindai daftar spreadsheet menu di Google Drive...");

    try {
      // 1. Kumpulkan seluruh spreadsheet periode menu dari folder dapur yang dipilih
      const queue: {
        folderName: string;
        kitchenId: string;
        kitchenName: string;
        spreadsheetId: string;
        spreadsheetName: string;
      }[] = [];

      for (const folder of targetFolders) {
        if (stopBulkRef.current) break;
        setBulkStatusText(`Membaca daftar file di ${folder.name}...`);
        const filesRes = await fetch(
          `/api/drive-sync/files?folderId=${encodeURIComponent(folder.id)}`
        ).then((r) => r.json());
        const files: DriveSpreadsheet[] = (filesRes.spreadsheets || []).filter(
          (f: DriveSpreadsheet) => f.isMenuPeriod !== false
        );
        for (const f of files) {
          queue.push({
            folderName: folder.name,
            kitchenId: folder.matchedKitchen!.id,
            kitchenName: folder.matchedKitchen!.name,
            spreadsheetId: f.id,
            spreadsheetName: f.name,
          });
        }
      }

      setBulkProgress({ done: 0, total: queue.length });

      const perKitchen = new Map<string, BulkKitchenSummary>();
      for (const f of targetFolders) {
        perKitchen.set(f.matchedKitchen!.name, {
          kitchenName: f.matchedKitchen!.name,
          filesProcessed: 0,
          verifiedDays: 0,
          createdLogs: 0,
          skippedDuplicate: 0,
          skippedFuture: 0,
          errors: 0,
        });
      }

      const acc = {
        verifiedDays: 0,
        createdLogs: 0,
        skippedDuplicate: 0,
        skippedFuture: 0,
        errors: 0,
      };

      // 2. Verifikasi per spreadsheet (1 request = 1 spreadsheet via batchGet agar cepat & anti-timeout)
      for (let i = 0; i < queue.length; i++) {
        if (stopBulkRef.current) break;
        const job = queue[i];
        setBulkStatusText(
          `Memverifikasi ${job.kitchenName} — ${job.spreadsheetName} (${i + 1}/${queue.length})`
        );

        const ks = perKitchen.get(job.kitchenName)!;
        try {
          const res = await fetch("/api/drive-sync/bulk-verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              spreadsheetId: job.spreadsheetId,
              spreadsheetName: job.spreadsheetName,
              kitchenId: job.kitchenId,
              cutoffDate: cutoff,
              targetGroupBesarId: targetBesarId || undefined,
              targetGroupKecilId: targetKecilId || undefined,
              overwriteExisting: false,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            ks.errors += 1;
            acc.errors += 1;
          } else {
            ks.filesProcessed += 1;
            ks.verifiedDays += data.verifiedDays || 0;
            ks.createdLogs += data.createdLogs || 0;
            ks.skippedDuplicate += data.skippedDuplicate || 0;
            ks.skippedFuture += data.skippedFuture || 0;

            acc.verifiedDays += data.verifiedDays || 0;
            acc.createdLogs += data.createdLogs || 0;
            acc.skippedDuplicate += data.skippedDuplicate || 0;
            acc.skippedFuture += data.skippedFuture || 0;
          }
        } catch {
          ks.errors += 1;
          acc.errors += 1;
        }

        setBulkProgress({ done: i + 1, total: queue.length });
        setBulkTotals({ ...acc });
        setBulkSummaries(Array.from(perKitchen.values()));
      }

      // 3. Refresh tanda centang tab aktif agar langsung terlihat hijau
      if (selectedSpreadsheetId && kitchenId) {
        const activeSp = spreadsheets.find((s) => s.id === selectedSpreadsheetId);
        const tabRefresh = await fetch(
          `/api/drive-sync/tabs?spreadsheetId=${encodeURIComponent(selectedSpreadsheetId)}&kitchenId=${encodeURIComponent(kitchenId)}&spreadsheetName=${encodeURIComponent(activeSp?.name || "")}`
        ).then((r) => (r.ok ? r.json() : null));
        if (tabRefresh?.tabs) setTabs(tabRefresh.tabs);
      }

      setBulkDone(true);
      setBulkStatusText(
        stopBulkRef.current
          ? "Verifikasi massal dihentikan sementara. Data yang sudah diproses tetap tersimpan aman."
          : "Verifikasi massal seluruh periode terlewat selesai!"
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menjalankan verifikasi massal"
      );
    } finally {
      setBulkRunning(false);
    }
  }

  const dailyTabs = tabs.filter((t) => t.isDailyMenuTab);
  const confirmedDailyCount = dailyTabs.filter((t) => t.isConfirmed).length;
  const nextUnconfirmedTab =
    dailyTabs.find((t) => t.title !== selectedTab && !t.isConfirmed) || null;
  const unmatchedCount = rows.filter((r) => r.included && !r.matchedFoodId).length;
  const kitchenFolders = folders.filter((f) => Boolean(f.matchedKitchen));

  return (
    <AppShell
      title="Menu Google Drive & Konfirmasi AG"
      subtitle="Baca langsung spreadsheet menu harian setiap dapur di Google Drive, hitung gizi otomatis sesuai Juknis BGN (Porsi Besar & Kecil), lalu konfirmasi oleh Ahli Gizi"
      actions={
        activeSpreadsheet && (
          <a
            href={activeSpreadsheet.webUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#14211b]"
          >
            <ExternalLink className="h-4 w-4 text-emerald-700" /> Buka di Google Sheets
          </a>
        )
      }
    >
      {/* Bulk Auto-Verify Past Periods Card — Khusus Admin Pusat */}
      {userRole === "ADMIN_PUSAT" && (
      <div className="bg-gradient-to-r from-[#0f291e] to-[#14422e] text-white rounded-2xl p-5 mb-6 space-y-3.5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-2 text-sm font-extrabold">
              <Zap className="h-4.5 w-4.5 text-amber-300" />
              Verifikasi Otomatis Menu Periode Terlewat (Khusus Admin Pusat)
            </div>
            <p className="text-xs text-emerald-100/85 mt-1 max-w-2xl">
              Memindai seluruh spreadsheet periode menu yang sudah lewat tanggalnya, menghitung nilai gizi PB &amp; PK sesuai standar Juknis BGN, dan menyimpannya langsung sebagai <strong className="text-white">Terverifikasi</strong>. File template/plastik/simulasi, tanggal mendatang, dan data yang sudah tercatat otomatis dilewati.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-emerald-100/80 mb-1">
              Cakupan Dapur
            </label>
            <select
              id="select-bulk-scope"
              disabled={bulkRunning || loadingFolders}
              value={bulkScopeFolderId}
              onChange={(e) => setBulkScopeFolderId(e.target.value)}
              className="rounded-xl border border-white/20 bg-white/10 text-white px-3 py-2 text-xs font-semibold min-w-[210px]"
            >
              <option value="ALL" className="text-[#14211b]">
                Semua Dapur ({kitchenFolders.length} Dapur SPPG)
              </option>
              {kitchenFolders.map((f) => (
                <option key={f.id} value={f.id} className="text-[#14211b]">
                  {f.matchedKitchen!.name} ({f.matchedKitchen!.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-emerald-100/80 mb-1">
              Verifikasi Menu s.d. Tanggal
            </label>
            <input
              id="input-bulk-cutoff"
              type="date"
              disabled={bulkRunning}
              value={bulkCutoffDate}
              onChange={(e) => setBulkCutoffDate(e.target.value)}
              className="rounded-xl border border-white/20 bg-white/10 text-white px-3 py-2 text-xs font-num font-semibold"
            />
          </div>

          {!bulkRunning ? (
            <button
              id="btn-start-bulk-verify"
              type="button"
              disabled={loadingFolders || kitchenFolders.length === 0}
              onClick={handleBulkVerifyPastMenus}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#14211b] px-4 py-2 text-xs font-extrabold transition-colors cursor-pointer"
            >
              <Zap className="h-4 w-4" />
              Verifikasi Semua Periode Terlewat
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                stopBulkRef.current = true;
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-500 hover:bg-red-400 text-white px-4 py-2 text-xs font-bold cursor-pointer"
            >
              <Square className="h-3.5 w-3.5" /> Hentikan
            </button>
          )}
        </div>

        {(bulkRunning || bulkDone || bulkSummaries.length > 0) && (
          <div className="rounded-xl bg-black/25 border border-white/15 p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-emerald-100 flex items-center gap-2">
                {bulkRunning && <RefreshCw className="h-3.5 w-3.5 animate-spin text-amber-300" />}
                {bulkDone && <CheckCircle2 className="h-4 w-4 text-emerald-300" />}
                {bulkStatusText}
              </span>
              {bulkProgress.total > 0 && (
                <span className="font-num font-bold text-amber-300">
                  {bulkProgress.done} / {bulkProgress.total} file (
                  {Math.round((bulkProgress.done / bulkProgress.total) * 100)}%)
                </span>
              )}
            </div>

            {bulkProgress.total > 0 && (
              <div className="w-full h-2 rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, Math.round((bulkProgress.done / bulkProgress.total) * 100))}%`,
                  }}
                />
              </div>
            )}

            <div className="flex flex-wrap gap-3 text-[11px] font-num">
              <span className="rounded-lg bg-emerald-500/25 border border-emerald-300/30 px-2.5 py-1 text-emerald-100">
                Hari Baru Terverifikasi: <strong>{bulkTotals.verifiedDays}</strong>
              </span>
              <span className="rounded-lg bg-white/10 px-2.5 py-1 text-white">
                Log Tersimpan (PB+PK): <strong>{bulkTotals.createdLogs}</strong>
              </span>
              <span className="rounded-lg bg-white/10 px-2.5 py-1 text-emerald-100/80">
                Sudah Tercatat: <strong>{bulkTotals.skippedDuplicate}</strong>
              </span>
              <span className="rounded-lg bg-white/10 px-2.5 py-1 text-emerald-100/80">
                Periode Mendatang: <strong>{bulkTotals.skippedFuture}</strong>
              </span>
              {bulkTotals.errors > 0 && (
                <span className="rounded-lg bg-red-500/30 px-2.5 py-1 text-red-100">
                  Gagal Baca File: <strong>{bulkTotals.errors}</strong>
                </span>
              )}
            </div>

            {bulkSummaries.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                {bulkSummaries.map((s) => (
                  <div
                    key={s.kitchenName}
                    className="rounded-lg bg-white/10 px-3 py-2 text-[11px] space-y-0.5"
                  >
                    <div className="font-bold text-white truncate">{s.kitchenName}</div>
                    <div className="font-num text-emerald-200/90">
                      {s.filesProcessed} file • <strong>{s.verifiedDays} hari</strong> ({s.createdLogs} log)
                    </div>
                  </div>
                ))}
              </div>
            )}

            {bulkDone && (
              <div className="pt-1 flex flex-wrap gap-4 text-xs font-semibold text-amber-200">
                <Link href="/kitchen-logs" className="underline hover:text-white">
                  Lihat Semua di Pencatatan Dapur →
                </Link>
                <Link href="/reports" className="underline hover:text-white">
                  Buka Laporan Periodik SPPG →
                </Link>
                <Link href="/" className="underline hover:text-white">
                  Lihat Dashboard Analitik →
                </Link>
              </div>
            )}
          </div>
        )}
      </div>
      )}

      {/* Step 1: Google Drive Folder -> Spreadsheet -> Daily Tab Selector */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-[#14211b]">
            <FolderOpen className="h-4.5 w-4.5 text-emerald-700" />
            Sumber Folder Menu Dapur (Google Drive Terhubung)
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-[#52635b]">Root ID:</span>
            <input
              type="text"
              value={rootFolderId}
              onChange={(e) => setRootFolderId(e.target.value)}
              className="rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1 font-num text-[11px] w-60"
            />
          </div>
        </div>

        {/* Kitchen Folder Pills */}
        <div>
          <div className="text-xs font-semibold text-[#52635b] mb-2">1. Pilih Folder Dapur:</div>
          {loadingFolders ? (
            <div className="text-xs text-[#52635b] flex items-center gap-2">
              <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Memuat daftar folder dapur dari Google Drive...
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {folders.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setSelectedFolderId(f.id)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    selectedFolderId === f.id
                      ? "border-emerald-700 bg-[#0f5132] text-white"
                      : "border-[#dfe5de] bg-[#f9faf8] text-[#14211b] hover:bg-emerald-50"
                  }`}
                >
                  {f.name}
                  {f.matchedKitchen && (
                    <span
                      className={`ml-2 rounded px-1.5 py-0.5 text-[10px] font-num ${
                        selectedFolderId === f.id ? "bg-white/20 text-white" : "bg-emerald-100 text-emerald-900"
                      }`}
                    >
                      {f.matchedKitchen.code}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Spreadsheet Dropdown + Daily Tab Pills */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-5">
            <label className="block text-xs font-semibold text-[#52635b] mb-1.5">
              2. Pilih Spreadsheet Periode Menu ({spreadsheets.length} file):
            </label>
            <select
              id="select-drive-spreadsheet"
              disabled={loadingFiles}
              value={selectedSpreadsheetId}
              onChange={(e) => setSelectedSpreadsheetId(e.target.value)}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-semibold"
            >
              {loadingFiles && <option value="">Memuat daftar spreadsheet...</option>}
              {spreadsheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#52635b] mb-1.5">
              <span>3. Pilih Tab Tanggal Harian (Konfirmasi per Hari):</span>
              {dailyTabs.length > 0 && (
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-num font-bold text-emerald-900">
                  {confirmedDailyCount} / {dailyTabs.length} hari terkonfirmasi
                </span>
              )}
            </div>
            {loadingTabs ? (
              <div className="text-xs text-[#52635b] py-2 flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Membaca tab worksheet...
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {dailyTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTab(t.title)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-num font-bold transition-colors cursor-pointer ${
                      selectedTab === t.title
                        ? "border-emerald-700 bg-emerald-700 text-white"
                        : t.isConfirmed
                        ? "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                        : "border-[#dfe5de] bg-white text-[#14211b] hover:bg-emerald-50"
                    }`}
                  >
                    {t.isConfirmed && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    <span>{t.title}</span>
                  </button>
                ))}
                {dailyTabs.length === 0 && tabs.length > 0 && (
                  <span className="text-xs text-[#52635b] py-1">
                    Spreadsheet ini hanya berisi template/non-harian ({tabs.map((t) => t.title).join(", ")}). Pilih file periode lain.
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-5 rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm font-medium text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" /> {errorMsg}
        </div>
      )}

      {successInfo && (
        <div className="mb-5 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
              <CheckCircle2 className="h-5 w-5" /> Berhasil Dikonfirmasi Ahli Gizi &amp; Tersimpan ke Laporan SPPG!
            </div>
            {nextUnconfirmedTab && (
              <button
                id="btn-next-unconfirmed-day"
                type="button"
                onClick={() => setSelectedTab(nextUnconfirmedTab.title)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
              >
                Lanjut ke Hari Berikutnya ({nextUnconfirmedTab.title}) →
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-num text-emerald-900">
            {successInfo.map((s, i) => (
              <span key={i} className="rounded-lg bg-white border border-emerald-200 px-3 py-1.5">
                <strong>{s.label}</strong>: {s.energi} kkal • Protein {s.protein}g ({s.compliance})
              </span>
            ))}
          </div>
          <div className="pt-1 flex gap-3 text-xs font-semibold">
            <Link href="/kitchen-logs" className="text-emerald-800 underline">
              Lihat di Pencatatan Dapur →
            </Link>
            <Link href="/reports" className="text-emerald-800 underline">
              Cetak Laporan Periodik SPPG →
            </Link>
          </div>
        </div>
      )}

      {loadingParse && (
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-12 text-center text-sm text-[#52635b] flex items-center justify-center gap-2.5">
          <RefreshCw className="h-5 w-5 animate-spin text-emerald-700" />
          Membaca gramasi bahan &amp; porsi dari Google Sheets lalu menghitung nilai gizi TKPI/DKBM...
        </div>
      )}

      {/* Dual-Portion Nutrition Preview + AG Review Table */}
      {!loadingParse && parsed && (
        <div className="space-y-6">
          {/* Dual Portion Summary Cards: Porsi Besar vs Porsi Kecil */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Porsi Besar */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-sm font-extrabold text-[#14211b] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveBesar}
                    onChange={(e) => setSaveBesar(e.target.checked)}
                    className="h-4 w-4 accent-emerald-800"
                  />
                  Porsi Besar (PB)
                </label>
                {calcBesar.akgComparison && (
                  <ComplianceBadge status={calcBesar.akgComparison.complianceStatus} />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Acuan AKG Porsi Besar</label>
                  <select
                    value={targetBesarId}
                    onChange={(e) => setTargetBesarId(e.target.value)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {targetGroups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Total Porsi (dari Sheet)</label>
                  <input
                    type="number"
                    value={portionsBesar}
                    onChange={(e) => setPortionsBesar(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1.5 text-xs font-num font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#0f291e] text-white p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 font-num">
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Energi</div>
                  <div className="text-lg font-extrabold">{calcBesar.perPortion.energi}</div>
                  <div className="text-[10px] text-emerald-300">
                    {calcBesar.akgComparison?.dailyPercentages.energi ?? 0}% AKG harian
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Protein</div>
                  <div className="text-lg font-extrabold">{calcBesar.perPortion.protein}g</div>
                  <div className="text-[10px] text-emerald-300">
                    Min BGN {calcBesar.akgComparison?.minTargets.protein ?? 0}g
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Lemak / KH</div>
                  <div className="text-sm font-bold mt-1">
                    {calcBesar.perPortion.lemak}g / {calcBesar.perPortion.karbohidrat}g
                  </div>
                  <div className="text-[10px] text-emerald-200/70">Serat {calcBesar.perPortion.serat}g</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Fe / Kalsium</div>
                  <div className="text-sm font-bold mt-1">
                    {calcBesar.perPortion.besi} / {calcBesar.perPortion.kalsium}
                  </div>
                  <div className="text-[10px] text-emerald-200/70">mg per porsi</div>
                </div>
              </div>

              {calcBesar.akgComparison && (
                <div className="rounded-lg bg-[#f4f7f4] border border-[#e3eae3] px-3 py-1.5 text-[11px] text-[#354c40] font-num flex flex-wrap justify-between gap-1">
                  <span>
                    <strong className="font-sans">Juknis BGN ({calcBesar.akgComparison.bgnMinPct}–{calcBesar.akgComparison.bgnMaxPct}% AKG):</strong>{" "}
                    {calcBesar.akgComparison.minTargets.energi}–{calcBesar.akgComparison.maxTargets.energi} kkal
                  </span>
                  <span>
                    Protein ≥ {calcBesar.akgComparison.minTargets.protein}g • Lemak {calcBesar.akgComparison.minTargets.lemak}–{calcBesar.akgComparison.maxTargets.lemak}g
                  </span>
                </div>
              )}

              <div className="text-[11px] text-[#52635b] flex justify-between font-num">
                <span>
                  Sekolah: {parsed.porsiBesar.anakSekolah.toLocaleString("id-ID")} • B3:{" "}
                  {parsed.porsiBesar.b3.toLocaleString("id-ID")}
                </span>
                <span>
                  Anggaran: Rp {parsed.porsiBesar.kebutuhanAnggaran.toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {/* Porsi Kecil */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-sm font-extrabold text-[#14211b] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveKecil}
                    onChange={(e) => setSaveKecil(e.target.checked)}
                    className="h-4 w-4 accent-emerald-800"
                  />
                  Porsi Kecil (PK)
                </label>
                {calcKecil.akgComparison && (
                  <ComplianceBadge status={calcKecil.akgComparison.complianceStatus} />
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Acuan AKG Porsi Kecil</label>
                  <select
                    value={targetKecilId}
                    onChange={(e) => setTargetKecilId(e.target.value)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1.5 text-xs font-semibold"
                  >
                    {targetGroups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Total Porsi (dari Sheet)</label>
                  <input
                    type="number"
                    value={portionsKecil}
                    onChange={(e) => setPortionsKecil(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1.5 text-xs font-num font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#163a2b] text-white p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 font-num">
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Energi</div>
                  <div className="text-lg font-extrabold">{calcKecil.perPortion.energi}</div>
                  <div className="text-[10px] text-emerald-300">
                    {calcKecil.akgComparison?.dailyPercentages.energi ?? 0}% AKG harian
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Protein</div>
                  <div className="text-lg font-extrabold">{calcKecil.perPortion.protein}g</div>
                  <div className="text-[10px] text-emerald-300">
                    Min BGN {calcKecil.akgComparison?.minTargets.protein ?? 0}g
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Lemak / KH</div>
                  <div className="text-sm font-bold mt-1">
                    {calcKecil.perPortion.lemak}g / {calcKecil.perPortion.karbohidrat}g
                  </div>
                  <div className="text-[10px] text-emerald-200/70">Serat {calcKecil.perPortion.serat}g</div>
                </div>
                <div>
                  <div className="text-[10px] font-sans text-emerald-200/80">Fe / Kalsium</div>
                  <div className="text-sm font-bold mt-1">
                    {calcKecil.perPortion.besi} / {calcKecil.perPortion.kalsium}
                  </div>
                  <div className="text-[10px] text-emerald-200/70">mg per porsi</div>
                </div>
              </div>

              {calcKecil.akgComparison && (
                <div className="rounded-lg bg-[#f4f7f4] border border-[#e3eae3] px-3 py-1.5 text-[11px] text-[#354c40] font-num flex flex-wrap justify-between gap-1">
                  <span>
                    <strong className="font-sans">Juknis BGN ({calcKecil.akgComparison.bgnMinPct}–{calcKecil.akgComparison.bgnMaxPct}% AKG):</strong>{" "}
                    {calcKecil.akgComparison.minTargets.energi}–{calcKecil.akgComparison.maxTargets.energi} kkal
                  </span>
                  <span>
                    Protein ≥ {calcKecil.akgComparison.minTargets.protein}g • Lemak {calcKecil.akgComparison.minTargets.lemak}–{calcKecil.akgComparison.maxTargets.lemak}g
                  </span>
                </div>
              )}

              <div className="text-[11px] text-[#52635b] flex justify-between font-num">
                <span>
                  Sekolah: {parsed.porsiKecil.anakSekolah.toLocaleString("id-ID")} • B3:{" "}
                  {parsed.porsiKecil.b3.toLocaleString("id-ID")}
                </span>
                <span>
                  Anggaran: Rp {parsed.porsiKecil.kebutuhanAnggaran.toLocaleString("id-ID")}
                </span>
              </div>
            </div>
          </div>

          {/* AG Review & Ingredient Mapping Table */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#dfe5de] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#14211b] flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-700" />
                  Tinjauan Bahan dari Tab &ldquo;{parsed.sheetName}&rdquo; ({rows.length} bahan terdeteksi)
                </h2>
                <p className="text-xs text-[#52635b] mt-0.5">
                  Periksa padanan TKPI/DKBM, mode BDD, dan gramasi (PB &amp; PK). Setiap koreksi otomatis memperbarui hasil gizi di atas.
                </p>
              </div>
              {unmatchedCount > 0 && (
                <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
                  {unmatchedCount} bahan perlu dipilih padanan TKPI-nya
                </span>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-[11px] font-semibold text-[#52635b]">
                  <tr>
                    <th className="py-2.5 px-3">Menu &amp; Bahan di Sheet</th>
                    <th className="py-2.5 px-2.5">Padanan TKPI / DKBM / ING</th>
                    <th className="py-2.5 px-2">Mode Berat</th>
                    <th className="py-2.5 px-2 text-right">Gram PB</th>
                    <th className="py-2.5 px-2 text-right">Gram PK</th>
                    <th className="py-2.5 px-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec]">
                  {rows.map((r) => (
                    <tr key={r.uid} className={!r.matchedFoodId ? "bg-amber-50/40" : "hover:bg-[#f9faf8]"}>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-[#14211b]">{r.bahanRaw}</div>
                        <div className="text-[11px] text-[#52635b]">
                          {r.menuGroup} • Sheet: <span className="font-num">{r.besarPrediksi} / {r.kecilPrediksi} {r.satuanRaw}</span>
                        </div>
                        {r.agNote && (
                          <div className="mt-0.5 text-[10px] text-amber-800 flex items-center gap-1">
                            <Info className="h-3 w-3 shrink-0" /> {r.agNote}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-2.5 min-w-[230px]">
                        <select
                          value={r.matchedFoodId || ""}
                          onChange={(e) => {
                            const f = foodMap.get(e.target.value);
                            updateRow(r.uid, {
                              matchedFoodId: e.target.value || null,
                              matchedFoodName: f?.name || null,
                              matchedFoodSource: f?.source || null,
                              suggestedInputMode: f && f.bddPct < 100 ? "BERAT_KOTOR" : "BERAT_BERSIH",
                            });
                          }}
                          className={`w-full rounded-lg border px-2 py-1.5 text-xs ${
                            !r.matchedFoodId ? "border-amber-400 bg-white font-semibold" : "border-[#dfe5de] bg-[#f9faf8]"
                          }`}
                        >
                          <option value="">-- Pilih bahan TKPI/DKBM --</option>
                          {foods.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.name} ({f.source}, BDD {f.bddPct}%)
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2.5 px-2">
                        <select
                          value={r.suggestedInputMode}
                          onChange={(e) =>
                            updateRow(r.uid, { suggestedInputMode: e.target.value as WeightInputMode })
                          }
                          className="rounded-lg border border-[#dfe5de] bg-white px-2 py-1.5 text-xs"
                        >
                          <option value="BERAT_KOTOR">Kotor (+BDD)</option>
                          <option value="BERAT_BERSIH">Bersih</option>
                          <option value="BERAT_MATANG">Matang (Fk)</option>
                        </select>
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={r.gramsBesar}
                          onChange={(e) => updateRow(r.uid, { gramsBesar: Number(e.target.value) || 0 })}
                          className="w-20 rounded-lg border border-[#dfe5de] bg-white px-2 py-1 text-right font-num font-bold"
                        />
                      </td>
                      <td className="py-2.5 px-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={r.gramsKecil}
                          onChange={(e) => updateRow(r.uid, { gramsKecil: Number(e.target.value) || 0 })}
                          className="w-20 rounded-lg border border-[#dfe5de] bg-white px-2 py-1 text-right font-num font-bold"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((x) => x.uid !== r.uid))}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          aria-label="Hapus baris"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {parsed.skippedRows.length > 0 && (
              <div className="px-5 py-3 bg-[#f9faf8] border-t border-[#eef1ec] text-[11px] text-[#52635b]">
                <strong>{parsed.skippedRows.length} baris dilewati otomatis</strong> (rempah mikro &lt;2g, kemasan/plastik, gramasi 0, atau bagian menu alergi).
              </div>
            )}
          </div>

          {/* AG Confirmation Submit Card */}
          <div className="bg-white rounded-2xl border-2 border-emerald-700/30 p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
              <ShieldCheck className="h-5 w-5" /> Konfirmasi Ahli Gizi (AG) &amp; Simpan ke Laporan SPPG
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#52635b] mb-1">Dapur / SPPG Tujuan</label>
                <select
                  id="select-confirm-kitchen"
                  value={kitchenId}
                  onChange={(e) => setKitchenId(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-semibold"
                >
                  {kitchens.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.sppgName} — {k.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#52635b] mb-1">Tanggal Produksi</label>
                <input
                  type="date"
                  value={logDate}
                  onChange={(e) => setLogDate(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-num"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#52635b] mb-1">Ringkasan Menu</label>
                <input
                  type="text"
                  value={menuTitle}
                  onChange={(e) => setMenuTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <input
                type="text"
                value={agNotes}
                onChange={(e) => setAgNotes(e.target.value)}
                placeholder="Catatan verifikasi Ahli Gizi (opsional)..."
                className="flex-1 rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3.5 py-2.5 text-xs"
              />
              <button
                id="btn-confirm-ag-drive"
                type="button"
                disabled={confirming}
                onClick={handleConfirmAg}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 px-6 py-2.5 text-sm font-bold text-white transition-colors cursor-pointer shrink-0"
              >
                <CheckCircle2 className="h-4.5 w-4.5" />
                {confirming ? "Menyimpan Konfirmasi..." : "Konfirmasi AG & Simpan Terverifikasi"}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
