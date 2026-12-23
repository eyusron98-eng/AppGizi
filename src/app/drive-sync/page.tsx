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
  Camera,
  X,
  Baby,
  AlertTriangle,
  MessageCircle,
  Check,
  Copy,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ComplianceBadge } from "@/components/StatusBadge";
import {
  calculateMenuNutrition,
  type FoodNutrientSource,
  type TargetGroupRef,
  type WeightInputMode,
} from "@/lib/nutrition-engine";
import {
  computeSubGroupGramsKecil,
  type AllocationTag,
  type ParsedKitchenMenuSheet,
  type ParsedSheetIngredient,
} from "@/lib/drive-menu-parser";
import { compressImageFileToDataUrl } from "@/lib/image-utils";
import {
  buildWhatsAppShareUrl,
  copyTextToClipboard,
  formatWaNutritionDay,
  type WaPortionInput,
} from "@/lib/whatsapp-format";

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
  sourceYear?: number | null;
}

interface EditableRow extends ParsedSheetIngredient {
  uid: string;
  included: boolean;
  gramsKecilBase: number;
  gramsBalita: number;
}

function getYesterdayLocalIso(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function DriveSyncPage() {
  const [rootFolderId, setRootFolderId] = useState("");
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
  const [menuDescription, setMenuDescription] = useState("");
  const [specialNotes, setSpecialNotes] = useState("");
  const [photoUrlBesar, setPhotoUrlBesar] = useState<string | null>(null);
  const [photoUrlKecil, setPhotoUrlKecil] = useState<string | null>(null);
  const [photoUrlBalita, setPhotoUrlBalita] = useState<string | null>(null);
  const [photoUploadingSlot, setPhotoUploadingSlot] = useState<"besar" | "kecil" | "balita" | null>(null);
  const [includeOptionalSeasonings, setIncludeOptionalSeasonings] = useState(false);
  const [targetBesarId, setTargetBesarId] = useState("");
  const [targetKecilId, setTargetKecilId] = useState("");
  const [saveBesar, setSaveBesar] = useState(true);
  const [saveKecil, setSaveKecil] = useState(true);
  const [saveBalita, setSaveBalita] = useState(false);
  const [portionsBesar, setPortionsBesar] = useState(0);
  const [portionsKecil, setPortionsKecil] = useState(0);
  const [portionsBalita, setPortionsBalita] = useState(0);
  const [agNotes, setAgNotes] = useState("");

  const [loadingFolders, setLoadingFolders] = useState(true);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingTabs, setLoadingTabs] = useState(false);
  const [loadingParse, setLoadingParse] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successInfo, setSuccessInfo] = useState<{ label: string; energi: number; protein: number; compliance: string }[] | null>(null);
  const [waCopied, setWaCopied] = useState(false);
  const [waLastText, setWaLastText] = useState("");
  const [showWaPreview, setShowWaPreview] = useState(false);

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
    const foldersUrl = rootFolderId.trim()
      ? `/api/drive-sync/folders?rootId=${encodeURIComponent(rootFolderId.trim())}`
      : "/api/drive-sync/folders";
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
      fetch(foldersUrl).then((r) => r.json()),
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
          setMenuDescription("");
          setPhotoUrlBesar(null);
          setPhotoUrlKecil(null);
          setPhotoUrlBalita(null);
          setPortionsBesar(p.porsiBesar.totalPorsi || 1000);
          setPortionsKecil(p.porsiKecil.totalPorsi || 500);
          setPortionsBalita(p.porsiKecil.b3 || 0);
          setSaveBesar((p.porsiBesar.totalPorsi || 0) > 0);
          setSaveKecil((p.porsiKecil.totalPorsi || 0) > 0);
          setSaveBalita(false);

          const allergyRows = p.ingredients.filter((ing) => ing.allocationTag === "KHUSUS_ALERGI");
          setSpecialNotes(
            allergyRows.length > 0
              ? `Substitusi Khusus Alergi: ${allergyRows.map((a) => a.bahanRaw).join(", ")}`
              : ""
          );

          setRows(
            p.ingredients.map((ing, idx) => ({
              ...ing,
              uid: `${ing.rowNumber}-${idx}`,
              included: true,
              gramsKecilBase: ing.gramsKecil,
              gramsBalita: ing.gramsKecil,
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

  const hasBalitaSplit = useMemo(
    () => rows.some((r) => r.included && r.allocationTag === "KHUSUS_BALITA"),
    [rows]
  );

  const optionalSeasoningCount = useMemo(
    () => rows.filter((r) => r.included && r.isSeasoning && !r.isMandatorySeasoning).length,
    [rows]
  );

  const allergyRows = useMemo(
    () => rows.filter((r) => r.included && r.allocationTag === "KHUSUS_ALERGI"),
    [rows]
  );

  const isRowSeasoningAllowed = (r: EditableRow) =>
    !r.isSeasoning || r.isMandatorySeasoning || includeOptionalSeasonings;

  const calcBesar = useMemo(() => {
    const active = rows
      .filter(
        (r) =>
          r.included &&
          r.allocationTag === "REGULER" &&
          isRowSeasoningAllowed(r) &&
          r.matchedFoodId &&
          r.gramsBesar > 0 &&
          foodMap.has(r.matchedFoodId)
      )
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, foodMap, tgBesar, includeOptionalSeasonings]);

  const calcKecil = useMemo(() => {
    const active = rows
      .filter(
        (r) =>
          r.included &&
          (r.allocationTag === "REGULER" || r.allocationTag === "KHUSUS_SD") &&
          isRowSeasoningAllowed(r) &&
          r.matchedFoodId &&
          r.gramsKecil > 0 &&
          foodMap.has(r.matchedFoodId)
      )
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, foodMap, tgKecil, includeOptionalSeasonings]);

  const calcBalita = useMemo(() => {
    if (!hasBalitaSplit) return null;
    const active = rows
      .filter(
        (r) =>
          r.included &&
          (r.allocationTag === "REGULER" || r.allocationTag === "KHUSUS_BALITA") &&
          isRowSeasoningAllowed(r) &&
          r.matchedFoodId &&
          r.gramsBalita > 0 &&
          foodMap.has(r.matchedFoodId)
      )
      .map((r) => ({
        food: foodMap.get(r.matchedFoodId!)!,
        inputMode: r.suggestedInputMode,
        quantity: r.gramsBalita,
        componentType: r.menuGroup,
      }));
    return calculateMenuNutrition({
      ingredients: active,
      yieldPortions: 1,
      portionMultiplier: 1,
      recipeOilAbsorptionPct: 0,
      targetGroup: tgKecil,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, foodMap, tgKecil, includeOptionalSeasonings, hasBalitaSplit]);

  function updateRow(uid: string, patch: Partial<EditableRow>) {
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r)));
  }

  function handleAllocationTagChange(row: EditableRow, newTag: AllocationTag) {
    const totalPK = parsed?.porsiKecil.totalPorsi || portionsKecil || 0;
    const sdPortions = parsed?.porsiKecil.anakSekolah || 0;
    const b3Portions = parsed?.porsiKecil.b3 || portionsBalita || 0;

    let nextGramsKecil = row.gramsKecilBase;
    let nextGramsBalita = row.gramsKecilBase;

    if (newTag === "KHUSUS_SD" && sdPortions > 0) {
      nextGramsKecil = computeSubGroupGramsKecil({
        gramsKecilDefault: row.gramsKecilBase,
        totalKecilSheet: row.totalKecilSheet,
        satuanRaw: row.satuanRaw,
        unitGramsUsed: row.unitGramsUsed,
        subGroupPortions: sdPortions,
        totalKecilPortions: totalPK,
      });
    } else if (newTag === "KHUSUS_BALITA" && b3Portions > 0) {
      nextGramsBalita = computeSubGroupGramsKecil({
        gramsKecilDefault: row.gramsKecilBase,
        totalKecilSheet: row.totalKecilSheet,
        satuanRaw: row.satuanRaw,
        unitGramsUsed: row.unitGramsUsed,
        subGroupPortions: b3Portions,
        totalKecilPortions: totalPK,
      });
    }

    setRows((prev) => {
      const updated = prev.map((r) =>
        r.uid === row.uid
          ? {
              ...r,
              allocationTag: newTag,
              gramsKecil: newTag === "KHUSUS_SD" ? nextGramsKecil : r.gramsKecilBase,
              gramsBalita: newTag === "KHUSUS_BALITA" ? nextGramsBalita : r.gramsKecilBase,
            }
          : r
      );

      // Auto-enable Balita card & split portions when >=1 item is tagged KHUSUS_BALITA
      const anyBalita = updated.some((x) => x.included && x.allocationTag === "KHUSUS_BALITA");
      if (anyBalita) {
        setSaveBalita(true);
        if (b3Portions > 0) setPortionsBalita(b3Portions);
        if (sdPortions > 0) setPortionsKecil(sdPortions);
      } else {
        setSaveBalita(false);
        if (totalPK > 0) setPortionsKecil(totalPK);
      }

      // Auto-sync allergy notes
      const alergiNames = updated
        .filter((x) => x.included && x.allocationTag === "KHUSUS_ALERGI")
        .map((x) => x.bahanRaw);
      const balitaNames = updated
        .filter((x) => x.included && x.allocationTag === "KHUSUS_BALITA")
        .map((x) => x.bahanRaw);
      const noteParts: string[] = [];
      if (alergiNames.length > 0) {
        noteParts.push(`Substitusi Khusus Alergi: ${alergiNames.join(", ")}`);
      }
      if (balitaNames.length > 0) {
        noteParts.push(`Menu Khusus Balita/B3: ${balitaNames.join(", ")}`);
      }
      if (noteParts.length > 0) {
        setSpecialNotes(noteParts.join(" | "));
      }

      return updated;
    });
  }

  async function handlePhotoUpload(
    slot: "besar" | "kecil" | "balita",
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoUploadingSlot(slot);
    setErrorMsg("");
    try {
      const compressed = await compressImageFileToDataUrl(file, 900, 0.72);
      if (slot === "besar") setPhotoUrlBesar(compressed);
      else if (slot === "kecil") setPhotoUrlKecil(compressed);
      else setPhotoUrlBalita(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memproses foto menu");
    } finally {
      setPhotoUploadingSlot(null);
      e.target.value = "";
    }
  }

  async function handleConfirmAg() {
    const validItems = rows.filter(
      (r) =>
        r.included &&
        r.matchedFoodId &&
        r.allocationTag !== "KHUSUS_ALERGI" &&
        isRowSeasoningAllowed(r)
    );
    if (!kitchenId || validItems.length === 0) {
      setErrorMsg("Pastikan dapur dipilih dan minimal 1 bahan aktif sudah dipetakan ke database TKPI/DKBM.");
      return;
    }
    if (!saveBesar && !saveKecil && !saveBalita) {
      setErrorMsg("Centang minimal salah satu varian porsi (PB / PK / Balita) untuk disimpan.");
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
          menuDescription: menuDescription.trim() || null,
          specialNotes: specialNotes.trim() || null,
          photoUrlBesar,
          photoUrlKecil,
          photoUrlBalita: hasBalitaSplit ? photoUrlBalita : null,
          spreadsheetName: activeSpreadsheet?.name || "",
          sheetName: selectedTab,
          saveBesar,
          saveKecil,
          saveBalita: hasBalitaSplit && saveBalita,
          targetGroupBesarId: targetBesarId,
          targetGroupKecilId: targetKecilId,
          portionsBesar: Math.max(1, portionsBesar),
          portionsKecil: Math.max(1, portionsKecil),
          portionsBalita: hasBalitaSplit ? Math.max(1, portionsBalita || parsed?.porsiKecil.b3 || 1) : 0,
          agNotes: [
            agNotes.trim(),
            includeOptionalSeasonings ? "Bumbu pelengkap dihitung ke nilai gizi." : "Bumbu pelengkap tidak dihitung (minyak & tepung tetap dihitung).",
          ]
            .filter(Boolean)
            .join(" "),
          items: validItems.map((r) => ({
            foodItemId: r.matchedFoodId!,
            inputMode: r.suggestedInputMode,
            gramsBesar: r.gramsBesar,
            gramsKecil: r.gramsKecil,
            gramsBalita: r.gramsBalita,
            allocationTag: r.allocationTag,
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

  async function handleCopyDriveWa() {
    if (!parsed) return;
    const portions: WaPortionInput[] = [];
    if (saveBesar) {
      portions.push({
        label: "Porsi Besar",
        order: 1,
        energi: calcBesar.perPortion.energi,
        protein: calcBesar.perPortion.protein,
        lemak: calcBesar.perPortion.lemak,
        karbohidrat: calcBesar.perPortion.karbohidrat,
        serat: calcBesar.perPortion.serat,
      });
    }
    if (saveKecil) {
      portions.push({
        label: "Porsi Kecil",
        order: 2,
        energi: calcKecil.perPortion.energi,
        protein: calcKecil.perPortion.protein,
        lemak: calcKecil.perPortion.lemak,
        karbohidrat: calcKecil.perPortion.karbohidrat,
        serat: calcKecil.perPortion.serat,
      });
    }
    if (hasBalitaSplit && saveBalita && calcBalita) {
      portions.push({
        label: "Porsi Balita",
        order: 3,
        energi: calcBalita.perPortion.energi,
        protein: calcBalita.perPortion.protein,
        lemak: calcBalita.perPortion.lemak,
        karbohidrat: calcBalita.perPortion.karbohidrat,
        serat: calcBalita.perPortion.serat,
      });
    }
    const selectedKitchen = kitchens.find((k) => k.id === kitchenId);
    const text = formatWaNutritionDay(logDate || parsed.inferredDate || "", portions, {
      kitchenName: selectedKitchen ? `${selectedKitchen.name}` : undefined,
      menuTitle: menuTitle || parsed.menuTitleSummary,
      menuDescription: menuDescription.trim() || undefined,
      specialNotes: specialNotes.trim() || undefined,
    });
    if (!text) return;
    await copyTextToClipboard(text);
    setWaLastText(text);
    setWaCopied(true);
    setTimeout(() => setWaCopied(false), 3000);
  }

  return (
    <AppShell
      title="Menu Google Drive & Konfirmasi AG"
      subtitle="Baca langsung spreadsheet menu harian setiap dapur di Google Drive, hitung gizi otomatis sesuai Juknis BGN (Porsi Besar & Kecil), lalu konfirmasi oleh Ahli Gizi"
      actions={
        <>
          {!loadingParse && parsed && (
            <button
              id="btn-copy-wa-drive"
              type="button"
              onClick={handleCopyDriveWa}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#25D366]/60 bg-[#ebfdf2] hover:bg-[#d8f9e5] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#116434] transition-colors cursor-pointer"
            >
              {waCopied ? (
                <>
                  <Check className="h-4 w-4 text-[#15803d]" /> Tersalin WA
                </>
              ) : (
                <>
                  <MessageCircle className="h-4 w-4 text-[#16a34a]" /> Salin WA
                </>
              )}
            </button>
          )}
          {activeSpreadsheet && (
            <a
              href={activeSpreadsheet.webUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#14211b]"
            >
              <ExternalLink className="h-4 w-4 text-emerald-700" /> Buka di Google Sheets
            </a>
          )}
        </>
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
      <div className="bg-white rounded-2xl border border-[#dfe5de] p-3.5 sm:p-5 mb-5 sm:mb-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#14211b]">
            <FolderOpen className="h-4.5 w-4.5 text-emerald-700 shrink-0" />
            {userRole === "ADMIN_PUSAT" ? (
              <span>Sumber Folder Menu Dapur (Google Drive Terhubung)</span>
            ) : (
              <span className="flex flex-wrap items-center gap-1.5">
                <span>Menu Dapur Google Drive</span>
                {folders[0]?.matchedKitchen && (
                  <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                    {folders[0].matchedKitchen.name} ({folders[0].matchedKitchen.code})
                  </span>
                )}
              </span>
            )}
          </div>
          {userRole === "ADMIN_PUSAT" && (
            <div className="flex items-center gap-2 text-xs w-full sm:w-auto">
              <span className="text-[#52635b] shrink-0">Root ID:</span>
              <input
                type="text"
                value={rootFolderId}
                onChange={(e) => setRootFolderId(e.target.value)}
                className="rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-1.5 font-num text-[11px] flex-1 sm:w-60 min-w-0"
              />
            </div>
          )}
        </div>

        {/* Kitchen Folder Pills — hanya tampil untuk Admin Pusat atau jika ada >1 folder dapur */}
        {(userRole === "ADMIN_PUSAT" || folders.length > 1) && (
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
        )}

        {/* Loading indicator untuk AG saat folder otomatis dimuat */}
        {userRole !== "ADMIN_PUSAT" && loadingFolders && (
          <div className="text-xs text-[#52635b] flex items-center gap-2">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-700" /> Menghubungkan ke folder menu dapur Anda di Google Drive...
          </div>
        )}

        {/* Spreadsheet Dropdown + Daily Tab Pills */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-5">
            <label className="block text-xs font-semibold text-[#52635b] mb-1.5">
              {userRole === "ADMIN_PUSAT" || folders.length > 1 ? "2." : "1."} Pilih Periode Menu ({spreadsheets.length} file):
            </label>
            <select
              id="select-drive-spreadsheet"
              disabled={loadingFiles}
              value={selectedSpreadsheetId}
              onChange={(e) => setSelectedSpreadsheetId(e.target.value)}
              className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2.5 sm:py-2 text-sm font-semibold"
            >
              {loadingFiles && <option value="">Memuat daftar periode menu...</option>}
              {spreadsheets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[#52635b] mb-1.5">
              <span>
                {userRole === "ADMIN_PUSAT" || folders.length > 1 ? "3." : "2."} Pilih Tanggal Harian (Konfirmasi per Hari):
              </span>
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
              <div className="flex flex-wrap gap-1.5 sm:gap-2">
                {dailyTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedTab(t.title)}
                    className={`inline-flex items-center gap-1.5 rounded-xl sm:rounded-lg border px-3 py-2 sm:py-1.5 text-xs font-num font-bold transition-colors cursor-pointer ${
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

      {waLastText && (
        <div className="mb-5 rounded-2xl border border-[#25D366]/50 bg-[#f0fdf4] p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#116434]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16a34a]" />
              <span>Teks nilai gizi harian siap kirim WA berhasil disalin ke clipboard!</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowWaPreview((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#bbf7d0] bg-white hover:bg-[#ecfdf5] px-2.5 py-1.5 text-xs font-semibold text-[#116434] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" /> {showWaPreview ? "Sembunyikan Teks" : "Lihat Teks"}
              </button>
              <a
                href={buildWhatsAppShareUrl(waLastText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#16a34a] hover:bg-[#15803d] px-3 py-1.5 text-xs font-bold text-white transition-colors"
              >
                <MessageCircle className="h-3.5 w-3.5" /> Buka WhatsApp <ExternalLink className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setWaLastText("");
                  setShowWaPreview(false);
                }}
                aria-label="Tutup notifikasi salin WA"
                className="p-1 rounded-lg text-[#166534] hover:bg-[#dcfce7] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          {showWaPreview && (
            <pre className="rounded-xl border border-[#bbf7d0] bg-white p-3 text-xs text-[#14211b] whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto select-all">
              {waLastText}
            </pre>
          )}
        </div>
      )}

      {successInfo && (
        <div className="mb-5 rounded-2xl bg-emerald-50 border border-emerald-200 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
              <CheckCircle2 className="h-5 w-5 shrink-0" /> Berhasil Dikonfirmasi Ahli Gizi &amp; Tersimpan ke Laporan SPPG!
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyDriveWa}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#25D366]/60 bg-white hover:bg-[#ebfdf2] px-3.5 py-2 sm:py-1.5 text-xs font-bold text-[#116434] cursor-pointer"
              >
                {waCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#15803d]" /> Tersalin WA
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-3.5 w-3.5 text-[#16a34a]" /> Salin WA Hari Ini
                  </>
                )}
              </button>
              {nextUnconfirmedTab && (
                <button
                  id="btn-next-unconfirmed-day"
                  type="button"
                  onClick={() => setSelectedTab(nextUnconfirmedTab.title)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-3.5 py-2 sm:py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  Lanjut ke Hari Berikutnya ({nextUnconfirmedTab.title}) →
                </button>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5 text-xs font-num text-emerald-900">
            {successInfo.map((s, i) => (
              <span key={i} className="rounded-lg bg-white border border-emerald-200 px-3 py-1.5">
                <strong>{s.label}</strong>: {s.energi} kkal • Protein {s.protein}g ({s.compliance})
              </span>
            ))}
          </div>
          <div className="pt-1 flex flex-wrap gap-3 text-xs font-semibold">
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
        <div className="bg-white rounded-2xl border border-[#dfe5de] p-8 sm:p-12 text-center text-sm text-[#52635b] flex flex-col sm:flex-row items-center justify-center gap-2.5">
          <RefreshCw className="h-5 w-5 animate-spin text-emerald-700 shrink-0" />
          <span>Membaca gramasi bahan &amp; porsi dari Google Sheets lalu menghitung nilai gizi TKPI/DKBM...</span>
        </div>
      )}

      {/* Dual/Triple-Portion Nutrition Preview + AG Review Table */}
      {!loadingParse && parsed && (
        <div className="space-y-5 sm:space-y-6">
          {/* Portion Summary Cards: PB, PK (or PK SD), and optional 3rd card PK Khusus Balita/B3 */}
          <div className={`grid grid-cols-1 ${hasBalitaSplit ? "xl:grid-cols-3" : "lg:grid-cols-2"} gap-4 sm:gap-5`}>
            {/* Porsi Besar */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 sm:p-5 space-y-3.5">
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Acuan AKG Porsi Besar</label>
                  <select
                    value={targetBesarId}
                    onChange={(e) => setTargetBesarId(e.target.value)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 sm:py-1.5 text-xs font-semibold"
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
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 sm:py-1.5 text-xs font-num font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#0f291e] text-white p-3.5 sm:p-4 space-y-3 font-num">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-2">
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Energi</div>
                    <div className="text-base font-extrabold">{calcBesar.perPortion.energi}</div>
                    <div className="text-[10px] text-emerald-300">kkal</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Protein</div>
                    <div className="text-base font-extrabold">{calcBesar.perPortion.protein}g</div>
                    <div className="text-[10px] text-emerald-300">
                      Min {calcBesar.akgComparison?.minTargets.protein ?? 0}g
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Lemak</div>
                    <div className="text-base font-bold">{calcBesar.perPortion.lemak}g</div>
                    <div className="text-[10px] text-emerald-200/70">per porsi</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Karbo</div>
                    <div className="text-base font-bold">{calcBesar.perPortion.karbohidrat}g</div>
                    <div className="text-[10px] text-emerald-200/70">per porsi</div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-[10px] font-sans text-emerald-200/80">Serat</div>
                    <div className="text-base font-bold">{calcBesar.perPortion.serat}g</div>
                    <div className="text-[10px] text-emerald-200/70">per porsi</div>
                  </div>
                </div>
                <div className="border-t border-white/15 pt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-emerald-100/90">
                  <div>Ca: <strong>{calcBesar.perPortion.kalsium}</strong> mg</div>
                  <div>Fe: <strong>{calcBesar.perPortion.besi}</strong> mg • Zn: <strong>{calcBesar.perPortion.zinc}</strong></div>
                  <div>Vit A: <strong>{calcBesar.perPortion.vitA}</strong> • C: <strong>{calcBesar.perPortion.vitC}</strong></div>
                  <div>Vit B1/B2/B3: <strong>{calcBesar.perPortion.vitB1 ?? 0}/{calcBesar.perPortion.vitB2 ?? 0}/{calcBesar.perPortion.vitB3 ?? 0}</strong></div>
                </div>
              </div>

              {calcBesar.akgComparison && (
                <div className="rounded-lg bg-[#f4f7f4] border border-[#e3eae3] px-3 py-1.5 text-[11px] text-[#354c40] font-num flex flex-wrap justify-between gap-1">
                  <span>
                    <strong className="font-sans">Juknis BGN ({calcBesar.akgComparison.bgnMinPct}–{calcBesar.akgComparison.bgnMaxPct}% AKG):</strong>{" "}
                    {calcBesar.akgComparison.minTargets.energi}–{calcBesar.akgComparison.maxTargets.energi} kkal
                  </span>
                  <span>
                    ({calcBesar.akgComparison.dailyPercentages.energi}% AKG harian)
                  </span>
                </div>
              )}

              <div className="text-[11px] text-[#52635b] flex flex-wrap justify-between gap-1 font-num">
                <span>
                  Sekolah: {parsed.porsiBesar.anakSekolah.toLocaleString("id-ID")} • B3:{" "}
                  {parsed.porsiBesar.b3.toLocaleString("id-ID")}
                </span>
                <span>
                  Anggaran: Rp {parsed.porsiBesar.kebutuhanAnggaran.toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {/* Porsi Kecil (Reguler / SD) */}
            <div className="bg-white rounded-2xl border border-[#dfe5de] p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-sm font-extrabold text-[#14211b] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveKecil}
                    onChange={(e) => setSaveKecil(e.target.checked)}
                    className="h-4 w-4 accent-emerald-800"
                  />
                  {hasBalitaSplit ? "Porsi Kecil — Anak Sekolah (SD)" : "Porsi Kecil (PK)"}
                </label>
                {calcKecil.akgComparison && (
                  <ComplianceBadge status={calcKecil.akgComparison.complianceStatus} />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Acuan AKG Porsi Kecil</label>
                  <select
                    value={targetKecilId}
                    onChange={(e) => setTargetKecilId(e.target.value)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 sm:py-1.5 text-xs font-semibold"
                  >
                    {targetGroups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                    {hasBalitaSplit ? "Porsi Anak Sekolah (SD)" : "Total Porsi (dari Sheet)"}
                  </label>
                  <input
                    type="number"
                    value={portionsKecil}
                    onChange={(e) => setPortionsKecil(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-[#dfe5de] bg-[#f9faf8] px-2.5 py-2 sm:py-1.5 text-xs font-num font-bold"
                  />
                </div>
              </div>

              <div className="rounded-xl bg-[#163a2b] text-white p-3.5 sm:p-4 space-y-3 font-num">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-2">
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Energi</div>
                    <div className="text-base font-extrabold">{calcKecil.perPortion.energi}</div>
                    <div className="text-[10px] text-emerald-300">kkal</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Protein</div>
                    <div className="text-base font-extrabold">{calcKecil.perPortion.protein}g</div>
                    <div className="text-[10px] text-emerald-300">
                      Min {calcKecil.akgComparison?.minTargets.protein ?? 0}g
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Lemak</div>
                    <div className="text-base font-bold">{calcKecil.perPortion.lemak}g</div>
                    <div className="text-[10px] text-emerald-200/70">per porsi</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-sans text-emerald-200/80">Karbo</div>
                    <div className="text-base font-bold">{calcKecil.perPortion.karbohidrat}g</div>
                    <div className="text-[10px] text-emerald-200/70">per porsi</div>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <div className="text-[10px] font-sans text-emerald-200/80">Serat</div>
                    <div className="text-base font-bold">{calcKecil.perPortion.serat}g</div>
                    <div className="text-[10px] text-emerald-200/70">per porsi</div>
                  </div>
                </div>
                <div className="border-t border-white/15 pt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-emerald-100/90">
                  <div>Ca: <strong>{calcKecil.perPortion.kalsium}</strong> mg</div>
                  <div>Fe: <strong>{calcKecil.perPortion.besi}</strong> mg • Zn: <strong>{calcKecil.perPortion.zinc}</strong></div>
                  <div>Vit A: <strong>{calcKecil.perPortion.vitA}</strong> • C: <strong>{calcKecil.perPortion.vitC}</strong></div>
                  <div>Vit B1/B2/B3: <strong>{calcKecil.perPortion.vitB1 ?? 0}/{calcKecil.perPortion.vitB2 ?? 0}/{calcKecil.perPortion.vitB3 ?? 0}</strong></div>
                </div>
              </div>

              {calcKecil.akgComparison && (
                <div className="rounded-lg bg-[#f4f7f4] border border-[#e3eae3] px-3 py-1.5 text-[11px] text-[#354c40] font-num flex flex-wrap justify-between gap-1">
                  <span>
                    <strong className="font-sans">Juknis BGN ({calcKecil.akgComparison.bgnMinPct}–{calcKecil.akgComparison.bgnMaxPct}% AKG):</strong>{" "}
                    {calcKecil.akgComparison.minTargets.energi}–{calcKecil.akgComparison.maxTargets.energi} kkal
                  </span>
                  <span>
                    ({calcKecil.akgComparison.dailyPercentages.energi}% AKG harian)
                  </span>
                </div>
              )}

              <div className="text-[11px] text-[#52635b] flex flex-wrap justify-between gap-1 font-num">
                <span>
                  Sekolah: {parsed.porsiKecil.anakSekolah.toLocaleString("id-ID")} • B3:{" "}
                  {parsed.porsiKecil.b3.toLocaleString("id-ID")}
                </span>
                <span>
                  Anggaran: Rp {parsed.porsiKecil.kebutuhanAnggaran.toLocaleString("id-ID")}
                </span>
              </div>
            </div>

            {/* 3rd Card: Porsi Kecil Khusus Balita / B3 (auto-appears when >=1 row tagged KHUSUS_BALITA) */}
            {hasBalitaSplit && calcBalita && (
              <div className="bg-white rounded-2xl border-2 border-sky-300 p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-sm font-extrabold text-sky-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveBalita}
                      onChange={(e) => setSaveBalita(e.target.checked)}
                      className="h-4 w-4 accent-sky-700"
                    />
                    <Baby className="h-4 w-4 text-sky-700" />
                    Porsi Kecil — Khusus Balita / B3
                  </label>
                  {calcBalita.akgComparison && (
                    <ComplianceBadge status={calcBalita.akgComparison.complianceStatus} />
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Kelompok</label>
                    <div className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-2 sm:py-1.5 text-xs font-bold text-sky-900">
                      Menu Terpisah Balita / B3
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Jumlah Porsi Balita/B3</label>
                    <input
                      type="number"
                      min={1}
                      value={portionsBalita}
                      onChange={(e) => setPortionsBalita(Number(e.target.value) || 0)}
                      className="w-full rounded-lg border border-sky-300 bg-[#f9faf8] px-2.5 py-2 sm:py-1.5 text-xs font-num font-bold"
                    />
                  </div>
                </div>

                <div className="rounded-xl bg-[#0c3547] text-white p-3.5 sm:p-4 space-y-3 font-num">
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-2">
                    <div>
                      <div className="text-[10px] font-sans text-sky-200/80">Energi</div>
                      <div className="text-base font-extrabold">{calcBalita.perPortion.energi}</div>
                      <div className="text-[10px] text-sky-300">kkal</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-sky-200/80">Protein</div>
                      <div className="text-base font-extrabold">{calcBalita.perPortion.protein}g</div>
                      <div className="text-[10px] text-sky-300">per porsi</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-sky-200/80">Lemak</div>
                      <div className="text-base font-bold">{calcBalita.perPortion.lemak}g</div>
                      <div className="text-[10px] text-sky-200/70">per porsi</div>
                    </div>
                    <div>
                      <div className="text-[10px] font-sans text-sky-200/80">Karbo</div>
                      <div className="text-base font-bold">{calcBalita.perPortion.karbohidrat}g</div>
                      <div className="text-[10px] text-sky-200/70">per porsi</div>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <div className="text-[10px] font-sans text-sky-200/80">Serat</div>
                      <div className="text-base font-bold">{calcBalita.perPortion.serat}g</div>
                      <div className="text-[10px] text-sky-200/70">per porsi</div>
                    </div>
                  </div>
                  <div className="border-t border-white/15 pt-2.5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-sky-100/90">
                    <div>Ca: <strong>{calcBalita.perPortion.kalsium}</strong> mg</div>
                    <div>Fe: <strong>{calcBalita.perPortion.besi}</strong> mg • Zn: <strong>{calcBalita.perPortion.zinc}</strong></div>
                    <div>Vit A: <strong>{calcBalita.perPortion.vitA}</strong> • C: <strong>{calcBalita.perPortion.vitC}</strong></div>
                    <div>Vit B1/B2/B3: <strong>{calcBalita.perPortion.vitB1 ?? 0}/{calcBalita.perPortion.vitB2 ?? 0}/{calcBalita.perPortion.vitB3 ?? 0}</strong></div>
                  </div>
                </div>

                <div className="text-[11px] text-sky-900 bg-sky-50 border border-sky-200 rounded-lg px-3 py-1.5">
                  Gramasi bahan bertanda <strong>Khusus Balita / B3</strong> dihitung otomatis dari total sheet ÷ {portionsBalita || parsed.porsiKecil.b3} porsi B3, lalu disimpan terpisah sebagai <strong>[Porsi Kecil - Balita]</strong>.
                </div>
              </div>
            )}
          </div>

          {/* AG Review & Ingredient Mapping Table (Desktop) + Card Editor (HP & iPad Portrait) */}
          <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
            <div className="px-4 sm:px-5 py-4 border-b border-[#dfe5de] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#14211b] flex items-center gap-2">
                    <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>Tinjauan Bahan dari Tab &ldquo;{parsed.sheetName}&rdquo; ({rows.length} bahan terdeteksi)</span>
                  </h2>
                  <p className="text-xs text-[#52635b] mt-0.5">
                    Periksa padanan TKPI 2017/2019, peruntukan (Reguler / Khusus SD / Khusus Balita / Khusus Alergi), mode BDD, dan gramasi.
                  </p>
                </div>
                {unmatchedCount > 0 && (
                  <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-semibold text-amber-800">
                    {unmatchedCount} bahan perlu dipilih padanan TKPI-nya
                  </span>
                )}
              </div>

              {/* Controls Bar: Seasoning Toggle + Allergy / Balita Info */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 rounded-xl bg-[#f7f8f5] border border-[#e3eae3] px-3.5 py-2.5 text-xs">
                <label className="inline-flex items-start sm:items-center gap-2 font-semibold text-[#14211b] cursor-pointer">
                  <input
                    id="checkbox-include-seasonings"
                    type="checkbox"
                    checked={includeOptionalSeasonings}
                    onChange={(e) => setIncludeOptionalSeasonings(e.target.checked)}
                    className="h-4 w-4 accent-emerald-800 mt-0.5 sm:mt-0 shrink-0"
                  />
                  <span>
                    Hitung Bumbu Pelengkap ke Nilai Gizi{" "}
                    <span className="font-normal text-[#52635b]">
                      ({optionalSeasoningCount} bumbu opsional: garam, bawang, kecap, saus, rempah)
                    </span>
                  </span>
                </label>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[11px] font-bold">
                  Minyak &amp; Tepung Wajib Dihitung
                </span>
              </div>

              {allergyRows.length > 0 && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs text-amber-900 flex items-start sm:items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5 sm:mt-0" />
                  <span>
                    <strong>{allergyRows.length} bahan ditandai Khusus Alergi</strong> ({allergyRows.map((a) => a.bahanRaw).join(", ")}) — tidak dicampur ke gizi menu reguler dan otomatis dicatat di <strong>Catatan Khusus Handbook PDF</strong>.
                  </span>
                </div>
              )}
            </div>

            {/* Mobile & iPad Portrait Card Editor (tanpa geser tabel horizontal) */}
            <div className="lg:hidden divide-y divide-[#eef1ec]">
              {rows.map((r) => {
                const excludedSeasoning = r.isSeasoning && !r.isMandatorySeasoning && !includeOptionalSeasonings;
                const isAlergi = r.allocationTag === "KHUSUS_ALERGI";
                const dimmed = excludedSeasoning || isAlergi;
                return (
                  <div
                    key={r.uid}
                    className={`p-3.5 sm:p-4 space-y-3 ${
                      isAlergi
                        ? "bg-amber-50/50"
                        : r.allocationTag === "KHUSUS_BALITA"
                        ? "bg-sky-50/50"
                        : excludedSeasoning
                        ? "bg-slate-50/80 opacity-70"
                        : !r.matchedFoodId
                        ? "bg-amber-50/40"
                        : "bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-bold text-[#14211b]">{r.bahanRaw}</span>
                          {r.isMandatorySeasoning && (
                            <span className="rounded bg-emerald-100 text-emerald-900 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                              Wajib Dihitung
                            </span>
                          )}
                          {r.isSeasoning && !r.isMandatorySeasoning && (
                            <span className="rounded bg-slate-200 text-slate-700 px-1.5 py-0.5 text-[10px] font-bold uppercase">
                              {includeOptionalSeasonings ? "Bumbu (Dihitung)" : "Bumbu (Diabaikan)"}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#52635b] mt-0.5">
                          {r.menuGroup} • Safety stock:{" "}
                          <span className="font-num font-semibold text-[#14211b]">
                            {r.besarSafety || r.besarPrediksi} / {r.kecilSafety || r.kecilPrediksi} {r.satuanRaw}
                          </span>
                        </div>
                        {r.agNote && (
                          <div className="mt-1 text-[11px] text-amber-800 flex items-start gap-1">
                            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" /> <span>{r.agNote}</span>
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setRows((prev) => prev.filter((x) => x.uid !== r.uid))}
                        className="p-2 text-rose-600 hover:bg-rose-50 rounded-lg border border-rose-200/70 shrink-0 cursor-pointer"
                        aria-label="Hapus baris"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                        Padanan TKPI / DKBM / ING
                      </label>
                      <select
                        disabled={dimmed}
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
                        className={`w-full rounded-xl border px-3 py-2 text-xs ${
                          !r.matchedFoodId && !dimmed
                            ? "border-amber-400 bg-white font-semibold"
                            : "border-[#dfe5de] bg-[#f9faf8]"
                        }`}
                      >
                        <option value="">-- Pilih bahan TKPI/DKBM --</option>
                        {foods.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name} ({f.source === "TKPI" && f.sourceYear ? `TKPI ${f.sourceYear}` : f.source}, BDD {f.bddPct}%)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Peruntukan</label>
                        <select
                          value={r.allocationTag}
                          onChange={(e) => handleAllocationTagChange(r, e.target.value as AllocationTag)}
                          className={`w-full rounded-xl border px-2.5 py-2 text-xs font-semibold ${
                            r.allocationTag === "KHUSUS_BALITA"
                              ? "border-sky-400 bg-sky-50 text-sky-900"
                              : r.allocationTag === "KHUSUS_SD"
                              ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                              : r.allocationTag === "KHUSUS_ALERGI"
                              ? "border-amber-400 bg-amber-100 text-amber-900"
                              : "border-[#dfe5de] bg-white text-[#14211b]"
                          }`}
                        >
                          <option value="REGULER">Reguler (Semua)</option>
                          <option value="KHUSUS_SD">Khusus SD (PK)</option>
                          <option value="KHUSUS_BALITA">Khusus Balita / B3</option>
                          <option value="KHUSUS_ALERGI">Khusus Alergi</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Mode Berat</label>
                        <select
                          disabled={dimmed}
                          value={r.suggestedInputMode}
                          onChange={(e) =>
                            updateRow(r.uid, { suggestedInputMode: e.target.value as WeightInputMode })
                          }
                          className="w-full rounded-xl border border-[#dfe5de] bg-white px-2.5 py-2 text-xs"
                        >
                          <option value="BERAT_KOTOR">Kotor (+BDD)</option>
                          <option value="BERAT_BERSIH">Bersih</option>
                          <option value="BERAT_MATANG">Matang (Fk)</option>
                        </select>
                      </div>
                    </div>

                    <div className={`grid ${hasBalitaSplit ? "grid-cols-3" : "grid-cols-2"} gap-2.5`}>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Gram PB (g)</label>
                        <input
                          type="number"
                          disabled={dimmed || r.allocationTag !== "REGULER"}
                          min={0}
                          step={0.5}
                          value={r.gramsBesar}
                          onChange={(e) => updateRow(r.uid, { gramsBesar: Number(e.target.value) || 0 })}
                          className="w-full rounded-xl border border-[#dfe5de] bg-white disabled:bg-slate-100 px-3 py-2 text-right font-num font-bold text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                          {hasBalitaSplit ? "Gram SD (g)" : "Gram PK (g)"}
                        </label>
                        <input
                          type="number"
                          disabled={dimmed || r.allocationTag === "KHUSUS_BALITA"}
                          min={0}
                          step={0.5}
                          value={r.gramsKecil}
                          onChange={(e) => updateRow(r.uid, { gramsKecil: Number(e.target.value) || 0 })}
                          className="w-full rounded-xl border border-[#dfe5de] bg-white disabled:bg-slate-100 px-3 py-2 text-right font-num font-bold text-xs"
                        />
                      </div>
                      {hasBalitaSplit && (
                        <div>
                          <label className="block text-[11px] font-semibold text-sky-900 mb-1">Gram Balita (g)</label>
                          <input
                            type="number"
                            disabled={dimmed || r.allocationTag === "KHUSUS_SD"}
                            min={0}
                            step={0.5}
                            value={r.gramsBalita}
                            onChange={(e) => updateRow(r.uid, { gramsBalita: Number(e.target.value) || 0 })}
                            className="w-full rounded-xl border border-sky-300 bg-white disabled:bg-slate-100 px-3 py-2 text-right font-num font-bold text-xs text-sky-950"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-[11px] font-semibold text-[#52635b]">
                  <tr>
                    <th className="py-2.5 px-3">Menu &amp; Bahan di Sheet</th>
                    <th className="py-2.5 px-2">Peruntukan</th>
                    <th className="py-2.5 px-2">Padanan TKPI / DKBM / ING</th>
                    <th className="py-2.5 px-2">Mode Berat</th>
                    <th className="py-2.5 px-2 text-right">Gram PB</th>
                    <th className="py-2.5 px-2 text-right">{hasBalitaSplit ? "Gram SD (PK)" : "Gram PK"}</th>
                    {hasBalitaSplit && <th className="py-2.5 px-2 text-right text-sky-900">Gram Balita</th>}
                    <th className="py-2.5 px-3 text-right">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef1ec]">
                  {rows.map((r) => {
                    const excludedSeasoning = r.isSeasoning && !r.isMandatorySeasoning && !includeOptionalSeasonings;
                    const isAlergi = r.allocationTag === "KHUSUS_ALERGI";
                    const dimmed = excludedSeasoning || isAlergi;
                    return (
                      <tr
                        key={r.uid}
                        className={
                          isAlergi
                            ? "bg-amber-50/50"
                            : r.allocationTag === "KHUSUS_BALITA"
                            ? "bg-sky-50/50"
                            : excludedSeasoning
                            ? "bg-slate-50/80 opacity-65"
                            : !r.matchedFoodId
                            ? "bg-amber-50/40"
                            : "hover:bg-[#f9faf8]"
                        }
                      >
                        <td className="py-2.5 px-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#14211b]">{r.bahanRaw}</span>
                            {r.isMandatorySeasoning && (
                              <span className="rounded bg-emerald-100 text-emerald-900 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                                Wajib Dihitung
                              </span>
                            )}
                            {r.isSeasoning && !r.isMandatorySeasoning && (
                              <span className="rounded bg-slate-200 text-slate-700 px-1.5 py-0.5 text-[9px] font-bold uppercase">
                                {includeOptionalSeasonings ? "Bumbu (Dihitung)" : "Bumbu (Diabaikan)"}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#52635b]">
                            {r.menuGroup} • Safety stock: <span className="font-num font-semibold text-[#14211b]">{r.besarSafety || r.besarPrediksi} / {r.kecilSafety || r.kecilPrediksi} {r.satuanRaw}</span>
                          </div>
                          {r.agNote && (
                            <div className="mt-0.5 text-[10px] text-amber-800 flex items-center gap-1">
                              <Info className="h-3 w-3 shrink-0" /> {r.agNote}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            value={r.allocationTag}
                            onChange={(e) => handleAllocationTagChange(r, e.target.value as AllocationTag)}
                            className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold ${
                              r.allocationTag === "KHUSUS_BALITA"
                                ? "border-sky-400 bg-sky-50 text-sky-900"
                                : r.allocationTag === "KHUSUS_SD"
                                ? "border-emerald-400 bg-emerald-50 text-emerald-900"
                                : r.allocationTag === "KHUSUS_ALERGI"
                                ? "border-amber-400 bg-amber-100 text-amber-900"
                                : "border-[#dfe5de] bg-white text-[#14211b]"
                            }`}
                          >
                            <option value="REGULER">Reguler (Semua)</option>
                            <option value="KHUSUS_SD">Khusus SD (PK)</option>
                            <option value="KHUSUS_BALITA">Khusus Balita / B3</option>
                            <option value="KHUSUS_ALERGI">Khusus Alergi</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-2 min-w-[210px]">
                          <select
                            disabled={dimmed}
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
                              !r.matchedFoodId && !dimmed ? "border-amber-400 bg-white font-semibold" : "border-[#dfe5de] bg-[#f9faf8]"
                            }`}
                          >
                            <option value="">-- Pilih bahan TKPI/DKBM --</option>
                            {foods.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.name} ({f.source === "TKPI" && f.sourceYear ? `TKPI ${f.sourceYear}` : f.source}, BDD {f.bddPct}%)
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 px-2">
                          <select
                            disabled={dimmed}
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
                            disabled={dimmed || r.allocationTag !== "REGULER"}
                            min={0}
                            step={0.5}
                            value={r.gramsBesar}
                            onChange={(e) => updateRow(r.uid, { gramsBesar: Number(e.target.value) || 0 })}
                            className="w-18 rounded-lg border border-[#dfe5de] bg-white disabled:bg-slate-100 px-2 py-1 text-right font-num font-bold"
                          />
                        </td>
                        <td className="py-2.5 px-2 text-right">
                          <input
                            type="number"
                            disabled={dimmed || r.allocationTag === "KHUSUS_BALITA"}
                            min={0}
                            step={0.5}
                            value={r.gramsKecil}
                            onChange={(e) => updateRow(r.uid, { gramsKecil: Number(e.target.value) || 0 })}
                            className="w-18 rounded-lg border border-[#dfe5de] bg-white disabled:bg-slate-100 px-2 py-1 text-right font-num font-bold"
                          />
                        </td>
                        {hasBalitaSplit && (
                          <td className="py-2.5 px-2 text-right">
                            <input
                              type="number"
                              disabled={dimmed || r.allocationTag === "KHUSUS_SD"}
                              min={0}
                              step={0.5}
                              value={r.gramsBalita}
                              onChange={(e) => updateRow(r.uid, { gramsBalita: Number(e.target.value) || 0 })}
                              className="w-18 rounded-lg border border-sky-300 bg-white disabled:bg-slate-100 px-2 py-1 text-right font-num font-bold text-sky-950"
                            />
                          </td>
                        )}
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
                    );
                  })}
                </tbody>
              </table>
            </div>

            {parsed.skippedRows.length > 0 && (
              <div className="px-4 sm:px-5 py-3 bg-[#f9faf8] border-t border-[#eef1ec] text-[11px] text-[#52635b]">
                <strong>{parsed.skippedRows.length} baris dilewati otomatis</strong> (kemasan/plastik/non-pangan atau gramasi 0).
              </div>
            )}
          </div>

          {/* AG Confirmation Submit Card (with Photo Upload, Menu Description & Allergy Notes for Handbook PDF) */}
          <div className="bg-white rounded-2xl border-2 border-emerald-700/30 p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-emerald-900">
              <ShieldCheck className="h-5 w-5 shrink-0" />
              <span>Konfirmasi Ahli Gizi (AG), Foto Menu &amp; Simpan ke Handbook Laporan SPPG</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-[#52635b] mb-1">Dapur / SPPG Tujuan</label>
                {userRole !== "ADMIN_PUSAT" && kitchens.length === 1 ? (
                  <div className="w-full rounded-xl border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs font-bold text-emerald-950 truncate">
                    {kitchens[0].sppgName} — {kitchens[0].name}
                  </div>
                ) : (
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
                )}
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
                <label className="block font-semibold text-[#52635b] mb-1">Judul / Ringkasan Menu</label>
                <input
                  type="text"
                  value={menuTitle}
                  onChange={(e) => setMenuTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs font-semibold"
                />
              </div>
            </div>

            {/* 2-Slot Photo Upload (Porsi Besar & Porsi Kecil, plus opsional Balita) + Deskripsi Menu & Catatan Khusus */}
            <div className="space-y-4 pt-1">
              <div className={`grid grid-cols-1 ${hasBalitaSplit ? "md:grid-cols-3" : "sm:grid-cols-2"} gap-4`}>
                {/* Foto Porsi Besar */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#14211b]">
                    Foto Menu — Porsi Besar (PB)
                  </label>
                  {photoUrlBesar ? (
                    <div className="relative rounded-xl border border-[#dfe5de] overflow-hidden bg-[#f9faf8]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrlBesar} alt="Preview Foto Porsi Besar" className="w-full h-36 object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotoUrlBesar(null)}
                        className="absolute top-2 right-2 rounded-full bg-black/70 hover:bg-black text-white p-1 cursor-pointer"
                        title="Hapus foto Porsi Besar"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-36 rounded-xl border-2 border-dashed border-[#cbd5cb] hover:border-emerald-700 bg-[#f9faf8] hover:bg-emerald-50/40 transition-colors cursor-pointer px-4 text-center">
                      <Camera className="h-6 w-6 text-emerald-700 mb-1.5" />
                      <span className="text-xs font-semibold text-[#14211b]">
                        {photoUploadingSlot === "besar" ? "Mengompres foto..." : "Unggah Foto Porsi Besar"}
                      </span>
                      <span className="text-[10px] text-[#52635b] mt-0.5">
                        Tampil pada kartu Porsi Besar di Handbook PDF
                      </span>
                      <input
                        id="input-menu-photo-besar"
                        type="file"
                        accept="image/*"
                        onChange={(e) => handlePhotoUpload("besar", e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Foto Porsi Kecil */}
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-[#14211b]">
                    {hasBalitaSplit ? "Foto Menu — Porsi Kecil SD (PK)" : "Foto Menu — Porsi Kecil (PK)"}
                  </label>
                  {photoUrlKecil ? (
                    <div className="relative rounded-xl border border-[#dfe5de] overflow-hidden bg-[#f9faf8]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={photoUrlKecil} alt="Preview Foto Porsi Kecil" className="w-full h-36 object-cover" />
                      <button
                        type="button"
                        onClick={() => setPhotoUrlKecil(null)}
                        className="absolute top-2 right-2 rounded-full bg-black/70 hover:bg-black text-white p-1 cursor-pointer"
                        title="Hapus foto Porsi Kecil"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <label className="flex flex-col items-center justify-center h-36 rounded-xl border-2 border-dashed border-[#cbd5cb] hover:border-emerald-700 bg-[#f9faf8] hover:bg-emerald-50/40 transition-colors cursor-pointer px-4 text-center">
                      <Camera className="h-6 w-6 text-emerald-700 mb-1.5" />
                      <span className="text-xs font-semibold text-[#14211b]">
                        {photoUploadingSlot === "kecil" ? "Mengompres foto..." : "Unggah Foto Porsi Kecil"}
                      </span>
                      <span className="text-[10px] text-[#52635b] mt-0.5">
                        Tampil pada kartu Porsi Kecil di Handbook PDF
                      </span>
                      <input
                        id="input-menu-photo-kecil"
                        type="file"
                        accept="image/*"
                        onChange={(e) => handlePhotoUpload("kecil", e)}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Foto Khusus Balita (muncul otomatis jika ada menu khusus Balita/B3) */}
                {hasBalitaSplit && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-sky-900">
                      Foto Menu — Khusus Balita / B3 (Opsional)
                    </label>
                    {photoUrlBalita ? (
                      <div className="relative rounded-xl border border-sky-300 overflow-hidden bg-sky-50/30">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={photoUrlBalita} alt="Preview Foto Balita" className="w-full h-36 object-cover" />
                        <button
                          type="button"
                          onClick={() => setPhotoUrlBalita(null)}
                          className="absolute top-2 right-2 rounded-full bg-black/70 hover:bg-black text-white p-1 cursor-pointer"
                          title="Hapus foto Balita"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center h-36 rounded-xl border-2 border-dashed border-sky-300 hover:border-sky-600 bg-sky-50/40 hover:bg-sky-50 transition-colors cursor-pointer px-4 text-center">
                        <Camera className="h-6 w-6 text-sky-700 mb-1.5" />
                        <span className="text-xs font-semibold text-sky-950">
                          {photoUploadingSlot === "balita" ? "Mengompres foto..." : "Unggah Foto Khusus Balita"}
                        </span>
                        <span className="text-[10px] text-sky-800/80 mt-0.5">
                          Jika kosong, memakai foto Porsi Kecil
                        </span>
                        <input
                          id="input-menu-photo-balita"
                          type="file"
                          accept="image/*"
                          onChange={(e) => handlePhotoUpload("balita", e)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#52635b] mb-1">
                    Deskripsi Menu (Tampil di Handbook Laporan PDF)
                  </label>
                  <textarea
                    rows={2}
                    value={menuDescription}
                    onChange={(e) => setMenuDescription(e.target.value)}
                    placeholder="Contoh: Paket menu bergizi seimbang terdiri dari nasi putih hangat, ayam giling kecap tanpa tulang, tumis buncis wortel, tempe bacem, dan buah jeruk segar."
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#52635b] mb-1">
                    Catatan Khusus (Substitusi Alergi / Menu Khusus Balita)
                  </label>
                  <textarea
                    rows={2}
                    value={specialNotes}
                    onChange={(e) => setSpecialNotes(e.target.value)}
                    placeholder="Otomatis terisi saat bahan ditandai Khusus Alergi atau Khusus Balita..."
                    className="w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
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
                disabled={confirming || photoUploadingSlot !== null}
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
