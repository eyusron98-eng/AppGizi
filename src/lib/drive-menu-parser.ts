/**
 * Parser khusus untuk Spreadsheet Menu Harian Dapur SPPG (Cipaku 2, Cipeujeuh 2, Mekarsari, Sukamukti)
 * Membaca Porsi Besar & Porsi Kecil, anggaran/harga per porsi, serta mencocokkan nama bahan dapur
 * ke master database TKPI / DKBM / ING AppGizi secara otomatis.
 */

import type { FoodNutrientSource, WeightInputMode } from "./nutrition-engine";

export interface PortionBudgetSummary {
  anakSekolah: number;
  b3: number; // Balita, Busui, Bumil
  organoleptik: number;
  totalPorsi: number;
  hargaPerPorsi: number;
  kebutuhanAnggaran: number;
}

export type AllocationTag = "REGULER" | "KHUSUS_SD" | "KHUSUS_BALITA" | "KHUSUS_ALERGI";

export interface ParsedSheetIngredient {
  rowNumber: number;
  menuGroup: string;
  kategori: string;
  bahanRaw: string;
  satuanRaw: string;
  besarPrediksi: number;
  besarSafety: number;
  kecilPrediksi: number;
  kecilSafety: number;
  totalBesarSheet: number;
  totalKecilSheet: number;
  hargaPorsiBesar: number;
  hargaPorsiKecil: number;
  // Auto-matched fields for Ahli Gizi confirmation
  matchedFoodId: string | null;
  matchedFoodName: string | null;
  matchedFoodSource: string | null;
  matchConfidence: "HIGH" | "MEDIUM" | "UNMATCHED";
  suggestedInputMode: WeightInputMode;
  gramsBesar: number;
  gramsKecil: number;
  unitGramsUsed: number;
  isSeasoning: boolean;
  isMandatorySeasoning: boolean;
  allocationTag: AllocationTag;
  agNote: string | null;
}

export interface ParsedKitchenMenuSheet {
  sheetName: string;
  inferredDate: string; // YYYY-MM-DD
  menuTitleSummary: string;
  porsiKecil: PortionBudgetSummary;
  porsiBesar: PortionBudgetSummary;
  ingredients: ParsedSheetIngredient[];
  skippedRows: { rowNumber: number; bahan: string; reason: string }[];
}

export interface FoodCandidate extends FoodNutrientSource {
  code: string;
  category: string;
  sourceYear?: number | null;
  urtConversions?: { unitName: string; gramsPerUnit: number }[];
}

const SKIP_KEYWORDS = [
  "plastik", "goodie", "paper bag", "cup ", "styrofoam", "thinwall", "mika", "ziplock",
  "tusuk", "sendok", "karet", "tisu", "gas", "sabun",
];

// Bumbu berkalori utama (Minyak & Tepung, plus margarin/santan/mayones/gula) wajib dihitung seperti bahan utama
const MANDATORY_SEASONING_KEYWORDS = [
  "minyak", "tepung", "maizena", "terigu", "tapioka", "sajiku", "panir", "kanji",
  "margarin", "blue band", "blueband", "santan", "mayones", "mayonaise",
];

const OPTIONAL_SEASONING_KEYWORDS = [
  "garam", "kaldu", "kecap", "saos", "saus", "bawang", "cabe", "cabai", "kemiri",
  "lada", "merica", "ketumbar", "marinasi", "kunyit", "jahe", "lengkuas", "serai",
  "daun salam", "daun jeruk", "daun pandan", "daun kunyit", "asam jawa", "parsley",
  "ajinomoto", "royco", "masako", "gula", "penyedap", "bumbu",
];

export function classifySeasoning(kategori: string, bahanRaw: string): {
  isSeasoning: boolean;
  isMandatorySeasoning: boolean;
} {
  const kat = kategori.toLowerCase().trim();
  const lower = bahanRaw.toLowerCase().trim();

  if (MANDATORY_SEASONING_KEYWORDS.some((kw) => lower.includes(kw))) {
    return { isSeasoning: false, isMandatorySeasoning: true };
  }

  if (
    kat.includes("bumbu") ||
    kat.includes("rempah") ||
    OPTIONAL_SEASONING_KEYWORDS.some((kw) => lower.includes(kw))
  ) {
    return { isSeasoning: true, isMandatorySeasoning: false };
  }

  return { isSeasoning: false, isMandatorySeasoning: false };
}

// Kamus alias bahan dapur -> kata kunci nama bahan di master TKPI 2017/2019, DKBM, ING AppGizi
const SYNONYM_MAP: { match: string[]; targetKeywords: string[]; defaultPcsGrams?: number; preferRawGross?: boolean }[] = [
  { match: ["beras merah"], targetKeywords: ["beras merah"] },
  { match: ["beras"], targetKeywords: ["beras putih giling"], preferRawGross: false },
  { match: ["nasi"], targetKeywords: ["nasi putih"] },
  // Poin #6: Ayam giling & fillet masuk ke Daging Ayam Ras, Tanpa Tulang (BDD 100%)
  {
    match: ["ayam giling", "daging ayam giling", "ayam fillet", "fillet ayam", "fillet dada", "dada ayam", "ayam tanpa tulang"],
    targetKeywords: ["daging ayam ras, tanpa tulang", "dada ayam fillet"],
    preferRawGross: false,
  },
  { match: ["ayam potong", "ayam ras", "paha ayam", "daging ayam"], targetKeywords: ["daging ayam ras, bertulang"], preferRawGross: true },
  { match: ["hati ayam"], targetKeywords: ["hati ayam"] },
  { match: ["sapi giling", "daging giling"], targetKeywords: ["daging sapi giling"] },
  { match: ["daging sapi", "sapi"], targetKeywords: ["daging sapi"] },
  { match: ["kornet"], targetKeywords: ["kornet daging sapi"] },
  { match: ["sosis"], targetKeywords: ["sosis daging"], defaultPcsGrams: 35 },
  { match: ["nugget"], targetKeywords: ["nugget ayam"], defaultPcsGrams: 20 },
  { match: ["bakso"], targetKeywords: ["bakso"], defaultPcsGrams: 20 },
  { match: ["telur puyuh"], targetKeywords: ["telur puyuh"], defaultPcsGrams: 11, preferRawGross: true },
  { match: ["telur bebek", "telur itik"], targetKeywords: ["telur bebek"], defaultPcsGrams: 65, preferRawGross: true },
  { match: ["telur"], targetKeywords: ["telur ayam ras"], defaultPcsGrams: 55, preferRawGross: true },
  { match: ["ikan nila", "nila"], targetKeywords: ["ikan nila"], preferRawGross: true },
  { match: ["ikan mujair", "mujair"], targetKeywords: ["ikan mujair"], preferRawGross: true },
  { match: ["ikan bandeng", "bandeng"], targetKeywords: ["ikan bandeng"], preferRawGross: true },
  { match: ["ikan gabus", "gabus"], targetKeywords: ["ikan gabus"], preferRawGross: true },
  { match: ["ikan cakalang", "cakalang"], targetKeywords: ["ikan cakalang"], preferRawGross: true },
  { match: ["ikan dori", "dori", "patin fillet"], targetKeywords: ["ikan dori"] },
  { match: ["ikan kembung", "kembung"], targetKeywords: ["ikan kembung"], preferRawGross: true },
  { match: ["ikan patin", "patin"], targetKeywords: ["ikan patin"] },
  { match: ["ikan lele", "lele"], targetKeywords: ["ikan lele"], preferRawGross: true },
  { match: ["ikan tongkol", "tongkol"], targetKeywords: ["ikan tongkol"], preferRawGross: true },
  { match: ["teri"], targetKeywords: ["ikan teri"] },
  { match: ["udang"], targetKeywords: ["udang"], preferRawGross: true },
  { match: ["tahu"], targetKeywords: ["tahu putih"], defaultPcsGrams: 50 },
  { match: ["tempe"], targetKeywords: ["tempe kedelai"], defaultPcsGrams: 50 },
  { match: ["oncom"], targetKeywords: ["oncom merah"], defaultPcsGrams: 40 },
  { match: ["edamame"], targetKeywords: ["edamame"] },
  { match: ["kacang polong"], targetKeywords: ["kacang polong"], defaultPcsGrams: 25 },
  { match: ["kacang kedelai"], targetKeywords: ["kacang kedelai"] },
  { match: ["kacang tanah"], targetKeywords: ["kacang tanah"] },
  { match: ["kacang hijau"], targetKeywords: ["kacang hijau"] },
  { match: ["kacang merah"], targetKeywords: ["kacang merah"] },
  { match: ["wortel"], targetKeywords: ["wortel"], preferRawGross: true },
  { match: ["timun", "mentimun"], targetKeywords: ["mentimun"], preferRawGross: true },
  { match: ["selada"], targetKeywords: ["selada keriting"], preferRawGross: true },
  { match: ["daun bawang"], targetKeywords: ["daun bawang"], preferRawGross: true },
  { match: ["seledri"], targetKeywords: ["seledri"], preferRawGross: true },
  { match: ["bayam"], targetKeywords: ["bayam"], preferRawGross: true },
  { match: ["kangkung"], targetKeywords: ["kangkung"], preferRawGross: true },
  { match: ["buncis"], targetKeywords: ["buncis"], preferRawGross: true },
  { match: ["kapri"], targetKeywords: ["kapri muda"], preferRawGross: true },
  { match: ["brokoli"], targetKeywords: ["brokoli"], preferRawGross: true },
  { match: ["bunga kol", "kembang kol"], targetKeywords: ["bunga kol"], preferRawGross: true },
  { match: ["sawi putih"], targetKeywords: ["sawi putih"], preferRawGross: true },
  { match: ["pakcoy", "pak coy"], targetKeywords: ["pakcoy"], preferRawGross: true },
  { match: ["sawi", "caisim"], targetKeywords: ["sawi hijau"], preferRawGross: true },
  { match: ["kol", "kubis"], targetKeywords: ["kubis"], preferRawGross: true },
  { match: ["kacang panjang"], targetKeywords: ["kacang panjang"], preferRawGross: true },
  { match: ["labu kuning", "waluh"], targetKeywords: ["labu kuning"], preferRawGross: true },
  { match: ["labu siam"], targetKeywords: ["labu siam"], preferRawGross: true },
  { match: ["terong"], targetKeywords: ["terong ungu"], preferRawGross: true },
  { match: ["jamur tiram"], targetKeywords: ["jamur tiram"], preferRawGross: true },
  { match: ["jamur kuping"], targetKeywords: ["jamur kuping"] },
  { match: ["oyong"], targetKeywords: ["oyong"], preferRawGross: true },
  { match: ["toge", "tauge"], targetKeywords: ["tauge"] },
  { match: ["tomat"], targetKeywords: ["tomat"] },
  { match: ["kelor"], targetKeywords: ["daun kelor"], preferRawGross: true },
  { match: ["jagung"], targetKeywords: ["jagung kuning"] },
  { match: ["kentang"], targetKeywords: ["kentang"], preferRawGross: true },
  { match: ["talas"], targetKeywords: ["talas"], preferRawGross: true },
  { match: ["ubi ungu"], targetKeywords: ["ubi jalar ungu"], preferRawGross: true },
  { match: ["ubi"], targetKeywords: ["ubi jalar kuning"], preferRawGross: true },
  { match: ["singkong"], targetKeywords: ["singkong"], preferRawGross: true },
  { match: ["tepung maizena", "maizena"], targetKeywords: ["tepung maizena"] },
  { match: ["tepung tapioka", "tapioka", "kanji"], targetKeywords: ["tepung tapioka"] },
  { match: ["tepung beras"], targetKeywords: ["tepung beras"] },
  { match: ["tepung panir", "panir"], targetKeywords: ["tepung panir"] },
  { match: ["tepung", "terigu", "sajiku"], targetKeywords: ["tepung terigu"] },
  { match: ["kwetiau"], targetKeywords: ["kwetiau"] },
  { match: ["mie kuning"], targetKeywords: ["mie kuning"] },
  { match: ["soun", "sohun"], targetKeywords: ["mie soun"] },
  { match: ["bihun"], targetKeywords: ["bihun"] },
  { match: ["macaroni", "makaroni"], targetKeywords: ["makaroni"] },
  { match: ["roti burger", "bakpau", "bakpao"], targetKeywords: ["roti burger"], defaultPcsGrams: 55 },
  { match: ["roti"], targetKeywords: ["roti tawar", "roti burger"], defaultPcsGrams: 45 },
  { match: ["biskuit", "regal", "marie", "milna", "promina"], targetKeywords: ["biskuit marie"], defaultPcsGrams: 20 },
  { match: ["kurma"], targetKeywords: ["kurma, kering"], defaultPcsGrams: 40 },
  { match: ["alpukat"], targetKeywords: ["alpukat"], preferRawGross: true },
  { match: ["stroberi", "strawberry"], targetKeywords: ["stroberi"], preferRawGross: true },
  { match: ["sawo"], targetKeywords: ["sawo"], preferRawGross: true },
  { match: ["jeruk"], targetKeywords: ["jeruk manis"], defaultPcsGrams: 110, preferRawGross: true },
  { match: ["kelengkeng", "lengkeng"], targetKeywords: ["kelengkeng"], preferRawGross: true },
  { match: ["semangka"], targetKeywords: ["semangka"], preferRawGross: true },
  { match: ["melon"], targetKeywords: ["melon"], preferRawGross: true },
  { match: ["pisang"], targetKeywords: ["pisang ambon"], defaultPcsGrams: 100, preferRawGross: true },
  { match: ["pepaya"], targetKeywords: ["pepaya"], preferRawGross: true },
  { match: ["apel"], targetKeywords: ["apel malang"], defaultPcsGrams: 90, preferRawGross: true },
  { match: ["anggur"], targetKeywords: ["anggur"], preferRawGross: true },
  { match: ["buah naga"], targetKeywords: ["buah naga"], preferRawGross: true },
  { match: ["pear", "pir"], targetKeywords: ["pear century"], preferRawGross: true },
  { match: ["mangga"], targetKeywords: ["mangga harumanis"], preferRawGross: true },
  { match: ["salak"], targetKeywords: ["salak"], preferRawGross: true },
  { match: ["jambu"], targetKeywords: ["jambu biji"], preferRawGross: true },
  { match: ["yoghurt", "yogurt"], targetKeywords: ["yoghurt"], defaultPcsGrams: 100 },
  { match: ["susu bubuk"], targetKeywords: ["susu bubuk"] },
  { match: ["susu kacang hijau", "susu kedelai"], targetKeywords: ["susu kedelai"], defaultPcsGrams: 125 },
  { match: ["susu", "ultramilk", "ultramik", "indomilk", "frisian"], targetKeywords: ["susu uht full cream"], defaultPcsGrams: 125 },
  { match: ["keju"], targetKeywords: ["keju cheddar"], defaultPcsGrams: 16 },
  { match: ["mayones", "mayonaise"], targetKeywords: ["mayones"], defaultPcsGrams: 12 },
  { match: ["minyak"], targetKeywords: ["minyak kelapa sawit"] },
  { match: ["margarin", "blue band", "blueband"], targetKeywords: ["margarin"] },
  { match: ["santan"], targetKeywords: ["santan kelapa"] },
  { match: ["kecap"], targetKeywords: ["kecap manis"] },
  { match: ["saos bbq", "saus bbq"], targetKeywords: ["saos bbq"] },
  { match: ["saos tomat", "saus tomat"], targetKeywords: ["saos tomat"], defaultPcsGrams: 9 },
  { match: ["saos tiram", "saus tiram"], targetKeywords: ["saos tiram"] },
  { match: ["saos sambal", "saus sambal"], targetKeywords: ["saos sambal"], defaultPcsGrams: 9 },
  { match: ["gula merah", "gula jawa"], targetKeywords: ["gula merah"] },
  { match: ["gula"], targetKeywords: ["gula pasir"] },
  { match: ["garam"], targetKeywords: ["garam dapur"] },
  { match: ["bawang bombay", "bombay"], targetKeywords: ["bawang bombay"] },
  { match: ["bawang merah"], targetKeywords: ["bawang merah"] },
  { match: ["bawang putih"], targetKeywords: ["bawang putih"] },
  { match: ["kemiri"], targetKeywords: ["kemiri"] },
  { match: ["kaldu"], targetKeywords: ["kaldu jamur"] },
  { match: ["cabe", "cabai"], targetKeywords: ["cabe merah"] },
];

export function parseNum(val: unknown): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (!val) return 0;
  const s = String(val).trim();
  if (!s || s.toUpperCase() === "FALSE" || s.toUpperCase() === "TRUE" || s === "-" || s.startsWith("#")) {
    return 0;
  }
  const cleaned = s.replace(/Rp\s?/gi, "").replace(/[()\s]/g, "").trim();
  if (!cleaned) return 0;

  const hasDot = cleaned.includes(".");
  const hasComma = cleaned.includes(",");
  let normalized = cleaned;

  if (hasDot && hasComma) {
    // Whichever separator appears last is decimal
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      normalized = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = cleaned.replace(/,/g, "");
    }
  } else if (hasComma) {
    // 1,672 or 10,000 -> thousands; 92,8 -> decimal
    normalized = /^\d{1,3}(,\d{3})+$/.test(cleaned)
      ? cleaned.replace(/,/g, "")
      : cleaned.replace(",", ".");
  } else if (hasDot) {
    // 1.229 or 15.000 -> thousands; 66.0 or 1.5 -> decimal
    normalized = /^\d{1,3}(\.\d{3})+$/.test(cleaned)
      ? cleaned.replace(/\./g, "")
      : cleaned;
  }

  const n = parseFloat(normalized);
  return Number.isFinite(n) ? n : 0;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1, januari: 1,
  feb: 2, febuari: 2, februari: 2,
  mar: 3, maret: 3,
  apr: 4, april: 4,
  mei: 5, may: 5,
  jun: 6, juni: 6,
  jul: 7, juli: 7,
  agu: 8, ags: 8, agst: 8, agustus: 8,
  sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10,
  nov: 11, november: 11,
  des: 12, desember: 12,
};

function parseIndonesianDateString(text: string, fallbackYear: number): string | null {
  const lower = text.toLowerCase().replace(/[.,]/g, " ");
  const yearMatch = lower.match(/202\d/);
  const year = yearMatch ? Number(yearMatch[0]) : fallbackYear;
  const fullMatch = lower.match(/\b(\d{1,2})\s+([a-z]+)\b/);
  if (fullMatch && MONTH_MAP[fullMatch[2]]) {
    const day = Number(fullMatch[1]);
    const month = MONTH_MAP[fullMatch[2]];
    if (day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }
  return null;
}

export function inferDateFromSheetAndTitle(sheetName: string, spreadsheetTitle: string): string {
  const yearMatch = `${sheetName} ${spreadsheetTitle}`.match(/202\d/);
  const year = yearMatch ? Number(yearMatch[0]) : 2026;

  // Case 1: sheetName contains day + month, e.g. "14 Desember 2026", "KS 2 Mar (senin)", "KS Senin 2 Maret"
  const fromSheet = parseIndonesianDateString(sheetName, year);
  if (fromSheet) return fromSheet;

  // Case 2: sheetName is just a day number, e.g. "7", "23", "01", "1"
  const dayOnly = sheetName.trim().match(/^0?(\d{1,2})$/);
  if (dayOnly) {
    const day = Number(dayOnly[1]);
    if (day >= 1 && day <= 31) {
      const lowerTitle = spreadsheetTitle.toLowerCase();
      const foundMonths: number[] = [];
      const tokens = lowerTitle.replace(/[^a-z0-9\s]/g, " ").split(/\s+/);
      for (const tok of tokens) {
        if (MONTH_MAP[tok]) foundMonths.push(MONTH_MAP[tok]);
      }
      let month = foundMonths[0] || 12;
      if (foundMonths.length >= 2) {
        // Cross-month period like "23 Nov-4 Des": high days belong to first month, low days to second month
        month = day >= 15 ? foundMonths[0] : foundMonths[foundMonths.length - 1];
      }
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return "2026-12-09";
}

export function isDailyMenuTab(tabName: string): boolean {
  const t = tabName.trim().toLowerCase();
  if (
    ["db", "template", "copy of template", "pa", "menu", "rekap", "sheet1", "po", "sisa", "keringan"].includes(t)
  ) {
    return false;
  }
  if (
    t.startsWith("kb3") ||
    t.startsWith("k3b") ||
    t.startsWith("copy of") ||
    t.includes("template") ||
    t.includes("plastik") ||
    t.includes("simulasi") ||
    t.includes("rekap")
  ) {
    return false;
  }
  return /\d/.test(t);
}

/**
 * Menyaring apakah file spreadsheet di folder dapur benar-benar file periode menu
 * (bukan template kosong, rekapan plastik, simulasi, generate akun, atau salinan duplikat).
 */
export function isMenuPeriodSpreadsheet(fileName: string): boolean {
  const lower = fileName.trim().toLowerCase();
  if (!lower) return false;
  const blockedKeywords = [
    "plastik",
    "simulasi",
    "generate akun",
    "template menu",
    "template fix",
    "salinan menu",
    "salinan salinan",
  ];
  if (blockedKeywords.some((kw) => lower.includes(kw))) return false;
  if (lower.startsWith("salinan ")) return false;

  // Harus mengandung nama bulan (Indonesia) atau angka periode/tanggal
  const tokens = lower.replace(/[^a-z0-9\s]/g, " ").split(/\s+/);
  const hasMonth = tokens.some((tok) => Boolean(MONTH_MAP[tok]));
  const hasPeriode = lower.includes("periode") && /\d/.test(lower);
  if (lower.includes("template") && !hasMonth && !hasPeriode) {
    return false;
  }
  return hasMonth || hasPeriode;
}

export function matchSheetIngredientToFood(
  bahanName: string,
  satuan: string,
  besarQty: number,
  kecilQty: number,
  foods: FoodCandidate[]
): {
  matched: FoodCandidate | null;
  confidence: "HIGH" | "MEDIUM" | "UNMATCHED";
  suggestedInputMode: WeightInputMode;
  gramsBesar: number;
  gramsKecil: number;
  unitGramsUsed: number;
  agNote: string | null;
} {
  const lower = bahanName.toLowerCase().trim();
  const unitLower = satuan.toLowerCase().trim();
  let matched: FoodCandidate | null = null;
  let confidence: "HIGH" | "MEDIUM" | "UNMATCHED" = "UNMATCHED";
  let defaultPcsGrams = 50;
  let preferRawGross = false;

  // 1. Dictionary synonym match (most accurate for SPPG kitchen naming)
  for (const rule of SYNONYM_MAP) {
    if (rule.match.some((m) => lower.includes(m))) {
      for (const tk of rule.targetKeywords) {
        const candidate = foods.find((f) => f.name.toLowerCase().includes(tk));
        if (candidate) {
          matched = candidate;
          confidence = "HIGH";
          if (rule.defaultPcsGrams) defaultPcsGrams = rule.defaultPcsGrams;
          if (rule.preferRawGross) preferRawGross = true;
          break;
        }
      }
      if (matched) break;
    }
  }

  // 2. Fallback token overlap match
  if (!matched) {
    const tokens = lower.split(/\s+/).filter((w) => w.length >= 3);
    let bestScore = 0;
    for (const f of foods) {
      const fLower = f.name.toLowerCase();
      const score = tokens.reduce((acc, tok) => (fLower.includes(tok) ? acc + 1 : acc), 0);
      if (score > bestScore) {
        bestScore = score;
        matched = f;
      }
    }
    if (bestScore > 0) confidence = "MEDIUM";
  }

  // Convert qty -> grams
  let gramsBesar = besarQty;
  let gramsKecil = kecilQty;
  let unitGramsUsed = 1;
  let agNote: string | null = null;

  const isPieceUnit = ["pcs", "buah", "butir", "bks", "kotak", "ptg", "potong", "sachet", "slice"].includes(unitLower);
  if (isPieceUnit) {
    // Check if food name mentions explicit ml/g e.g. "Susu Ultramilk 125" or "Biskuit 12 gr"
    const mlMatch = lower.match(/(\d{2,3})\s*(ml|gr|g)?\b/);
    const pcsGram =
      mlMatch && Number(mlMatch[1]) >= 10 && Number(mlMatch[1]) <= 250
        ? Number(mlMatch[1])
        : matched?.urtConversions?.[0]?.gramsPerUnit || defaultPcsGrams;
    unitGramsUsed = pcsGram;
    gramsBesar = Math.round(besarQty * pcsGram * 10) / 10;
    gramsKecil = Math.round(kecilQty * pcsGram * 10) / 10;
    agNote = `Konversi otomatis dari ${unitLower} (1 ${unitLower} ≈ ${pcsGram} g) — mohon konfirmasi AG`;
  } else if (lower.includes("minyak") && (besarQty >= 15 || kecilQty >= 12)) {
    // Di sheet dapur, minyak goreng sering dicatat sebagai kebutuhan minyak masak (25-30ml/porsi),
    // sedangkan serapan aktual ke makanan gorengan menurut Kemenkes sekitar ~25% dari minyak pakai!
    gramsBesar = Math.round(besarQty * 0.25 * 10) / 10;
    gramsKecil = Math.round(kecilQty * 0.25 * 10) / 10;
    agNote = `Estimasi serapan minyak 25% dari minyak masak di sheet (${besarQty}/${kecilQty} ${satuan || "ml"}) — wajib dihitung`;
  }

  const suggestedInputMode: WeightInputMode =
    matched && matched.bddPct < 100 && preferRawGross ? "BERAT_KOTOR" : "BERAT_BERSIH";

  return {
    matched,
    confidence,
    suggestedInputMode,
    gramsBesar,
    gramsKecil,
    unitGramsUsed,
    agNote,
  };
}

/**
 * Menghitung ulang gramasi per porsi untuk bahan yang ditandai Khusus SD atau Khusus Balita/B3
 * (contoh: Mekarsari 11 Desember di mana total kebutuhan kecil dibagi ke seluruh 1.110 PK padahal
 * roti hanya untuk 827 SD dan beras/tempe/sayur hanya untuk 278 Balita).
 */
export function computeSubGroupGramsKecil(params: {
  gramsKecilDefault: number;
  totalKecilSheet: number;
  satuanRaw: string;
  unitGramsUsed: number;
  subGroupPortions: number;
  totalKecilPortions: number;
}): number {
  const { gramsKecilDefault, totalKecilSheet, satuanRaw, unitGramsUsed, subGroupPortions, totalKecilPortions } = params;
  if (subGroupPortions <= 0) return gramsKecilDefault;

  const unitLower = satuanRaw.toLowerCase().trim();
  const isPieceUnit = ["pcs", "buah", "butir", "bks", "kotak", "ptg", "potong", "sachet", "slice"].includes(unitLower);

  if (totalKecilSheet > 0) {
    if (isPieceUnit) {
      // totalKecilSheet berada dalam satuan pcs/ptg
      const pcsPerPortion = totalKecilSheet / subGroupPortions;
      return Math.round(pcsPerPortion * unitGramsUsed * 10) / 10;
    }
    // totalKecilSheet berada dalam satuan Kg atau Liter -> kali 1000 gram
    const gramsPerPortion = (totalKecilSheet * 1000) / subGroupPortions;
    return Math.round(gramsPerPortion * 10) / 10;
  }

  if (totalKecilPortions > 0 && subGroupPortions < totalKecilPortions) {
    return Math.round(gramsKecilDefault * (totalKecilPortions / subGroupPortions) * 10) / 10;
  }

  return gramsKecilDefault;
}

/**
 * Parse raw 2D cell array from `gsheets readonly read ... --json`
 */
export function parseKitchenMenuSheet(params: {
  sheetName: string;
  spreadsheetTitle: string;
  rows: string[][];
  foods: FoodCandidate[];
}): ParsedKitchenMenuSheet {
  const { sheetName, spreadsheetTitle, rows, foods } = params;

  const porsiKecil: PortionBudgetSummary = {
    anakSekolah: 0, b3: 0, organoleptik: 0, totalPorsi: 0, hargaPerPorsi: 8000, kebutuhanAnggaran: 0,
  };
  const porsiBesar: PortionBudgetSummary = {
    anakSekolah: 0, b3: 0, organoleptik: 0, totalPorsi: 0, hargaPerPorsi: 10000, kebutuhanAnggaran: 0,
  };

  let tableHeaderRow = -1;
  let hasOrganoleptikCol = true;
  let explicitDateFromCell: string | null = null;
  const fallbackYearMatch = `${sheetName} ${spreadsheetTitle}`.match(/202\d/);
  const fallbackYear = fallbackYearMatch ? Number(fallbackYearMatch[0]) : 2026;

  for (let i = 0; i < Math.min(20, rows.length); i++) {
    const r = rows[i] || [];

    // Cek sel TANGGAL : di baris atas sheet (misal "Senin, 29 September 2025" atau "Senin. 2 Maret 2026")
    if (i <= 2 && !explicitDateFromCell) {
      const rowJoined = r.join(" ");
      if (rowJoined.toUpperCase().includes("TANGGAL")) {
        const parsedCellDate = parseIndonesianDateString(rowJoined, fallbackYear);
        if (parsedCellDate) explicitDateFromCell = parsedCellDate;
      }
    }

    const colD = (r[3] || "").trim().toUpperCase();
    if (colD === "JENIS PORSI") {
      hasOrganoleptikCol = r.some((cell) => (cell || "").toLowerCase().includes("organoleptik"));
    } else if (colD === "KECIL") {
      porsiKecil.anakSekolah = Math.round(parseNum(r[4]));
      porsiKecil.b3 = Math.round(parseNum(r[5]));
      if (hasOrganoleptikCol) {
        porsiKecil.organoleptik = Math.round(parseNum(r[6]));
        porsiKecil.totalPorsi = Math.round(parseNum(r[7]));
        porsiKecil.hargaPerPorsi = Math.round(parseNum(r[8]));
        porsiKecil.kebutuhanAnggaran = Math.round(parseNum(r[10]) || parseNum(r[9]));
      } else {
        porsiKecil.organoleptik = 0;
        porsiKecil.totalPorsi = Math.round(parseNum(r[6]));
        porsiKecil.hargaPerPorsi = Math.round(parseNum(r[7]));
        porsiKecil.kebutuhanAnggaran = Math.round(parseNum(r[8]));
      }
    } else if (colD === "BESAR") {
      porsiBesar.anakSekolah = Math.round(parseNum(r[4]));
      porsiBesar.b3 = Math.round(parseNum(r[5]));
      if (hasOrganoleptikCol) {
        porsiBesar.organoleptik = Math.round(parseNum(r[6]));
        porsiBesar.totalPorsi = Math.round(parseNum(r[7]));
        porsiBesar.hargaPerPorsi = Math.round(parseNum(r[8]));
        porsiBesar.kebutuhanAnggaran = Math.round(parseNum(r[10]) || parseNum(r[9]));
      } else {
        porsiBesar.organoleptik = 0;
        porsiBesar.totalPorsi = Math.round(parseNum(r[6]));
        porsiBesar.hargaPerPorsi = Math.round(parseNum(r[7]));
        porsiBesar.kebutuhanAnggaran = Math.round(parseNum(r[8]));
      }
    }

    const colA = (r[0] || "").trim().toLowerCase();
    const colB = (r[1] || "").trim().toLowerCase();
    if (colA === "no" && colB === "menu") {
      tableHeaderRow = i;
    }
  }

  const startIdx = tableHeaderRow >= 0 ? tableHeaderRow + 2 : 9;
  const ingredients: ParsedSheetIngredient[] = [];
  const skippedRows: { rowNumber: number; bahan: string; reason: string }[] = [];
  const menuNames: string[] = [];

  let currentMenu = "";
  let inAllergySection = false;

  for (let i = startIdx; i < rows.length; i++) {
    const r = rows[i] || [];
    const menuCell = (r[1] || "").trim();
    const kategori = (r[2] || "").trim();
    const bahan = (r[3] || "").trim();

    if (menuCell.toUpperCase().includes("ALERGI")) {
      inAllergySection = true;
      skippedRows.push({ rowNumber: i + 1, bahan: menuCell, reason: "Bagian menu khusus alergi (ditandai Khusus Alergi)" });
      continue;
    }

    if (menuCell && !["ada", "-"].includes(menuCell.toLowerCase())) {
      currentMenu = menuCell;
      if (!inAllergySection && !menuNames.includes(menuCell)) {
        menuNames.push(menuCell);
      }
    }

    if (!bahan) continue;

    const besarPrediksi = parseNum(r[4]);
    const besarSafety = parseNum(r[5]);
    const kecilPrediksi = parseNum(r[6]);
    const kecilSafety = parseNum(r[7]);
    const satuan = (r[8] || "gram").trim();
    const totalBesarSheet = parseNum(r[9]);
    const totalKecilSheet = parseNum(r[10]);
    const hargaPorsiBesar = Math.round(parseNum(r[13]));
    const hargaPorsiKecil = Math.round(parseNum(r[14]));

    // Gunakan kolom Safety stock sebagai basis perhitungan gizi (fallback ke Prediksi jika kolom Safety stock kosong)
    const besarQty = besarSafety > 0 ? besarSafety : besarPrediksi;
    const kecilQty = kecilSafety > 0 ? kecilSafety : kecilPrediksi;

    if (besarQty <= 0 && kecilQty <= 0) {
      skippedRows.push({ rowNumber: i + 1, bahan, reason: "Gramasi 0 / stok sudah tersedia" });
      continue;
    }

    const lowerBahan = bahan.toLowerCase();
    if (kategori.toLowerCase() === "lain" || SKIP_KEYWORDS.some((kw) => lowerBahan.includes(kw))) {
      skippedRows.push({ rowNumber: i + 1, bahan, reason: "Bukan bahan pangan (kemasan / non-pangan)" });
      continue;
    }

    const { isSeasoning, isMandatorySeasoning } = classifySeasoning(kategori, bahan);
    const m = matchSheetIngredientToFood(bahan, satuan, besarQty, kecilQty, foods);

    // Rempah mikro tak terpetakan (<2g seperti daun salam/daun jeruk/serai) dilewati agar tabel tetap ringkas
    if (!m.matched && isSeasoning && besarQty <= 2 && kecilQty <= 2) {
      skippedRows.push({ rowNumber: i + 1, bahan, reason: "Rempah mikro tanpa kalori (<2g)" });
      continue;
    }

    const allocationTag: AllocationTag = inAllergySection ? "KHUSUS_ALERGI" : "REGULER";

    ingredients.push({
      rowNumber: i + 1,
      menuGroup: currentMenu || kategori || "Menu Harian",
      kategori: kategori || "Lainnya",
      bahanRaw: bahan,
      satuanRaw: satuan,
      besarPrediksi,
      besarSafety,
      kecilPrediksi,
      kecilSafety,
      totalBesarSheet,
      totalKecilSheet,
      hargaPorsiBesar,
      hargaPorsiKecil,
      matchedFoodId: m.matched?.id || null,
      matchedFoodName: m.matched?.name || null,
      matchedFoodSource: m.matched?.source || null,
      matchConfidence: m.confidence,
      suggestedInputMode: m.suggestedInputMode,
      gramsBesar: m.gramsBesar,
      gramsKecil: m.gramsKecil,
      unitGramsUsed: m.unitGramsUsed,
      isSeasoning,
      isMandatorySeasoning,
      allocationTag,
      agNote: m.agNote,
    });
  }

  const inferredFromName = inferDateFromSheetAndTitle(sheetName, spreadsheetTitle);
  const hasExplicitTabDate =
    Boolean(parseIndonesianDateString(sheetName, fallbackYear)) ||
    /^0?\d{1,2}$/.test(sheetName.trim());

  return {
    sheetName,
    inferredDate: hasExplicitTabDate ? inferredFromName : explicitDateFromCell || inferredFromName,
    menuTitleSummary: menuNames.length > 0 ? menuNames.join(", ") : `Menu Harian Tab ${sheetName}`,
    porsiKecil,
    porsiBesar,
    ingredients,
    skippedRows,
  };
}
