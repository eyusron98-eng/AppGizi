/**
 * Smart Excel (.xlsx) Column Mapping & Parsing Helpers for AppGizi SPPG
 */

export type SyncEntityType = "foods" | "organizations" | "kitchen_logs";

export interface SyncFieldDef {
  key: string;
  label: string;
  required: boolean;
  aliases: string[];
}

export const SYNC_FIELDS: Record<SyncEntityType, SyncFieldDef[]> = {
  foods: [
    { key: "code", label: "Kode Bahan", required: false, aliases: ["kode", "code", "id bahan", "kode tkpi", "no"] },
    { key: "name", label: "Nama Bahan Pangan", required: true, aliases: ["nama", "nama bahan", "bahan makanan", "pangan", "food", "item", "uraian"] },
    { key: "category", label: "Kategori", required: false, aliases: ["kategori", "kelompok", "golongan", "category", "grup"] },
    { key: "source", label: "Sumber (TKPI/DKBM/ING)", required: false, aliases: ["sumber", "source", "referensi", "asal"] },
    { key: "bddPct", label: "BDD (%)", required: false, aliases: ["bdd", "bdd (%)", "bdd%", "bagian dapat dimakan", "edible"] },
    { key: "rawToCookedFactor", label: "Faktor Mentah-Matang (Fk)", required: false, aliases: ["fk", "faktor konversi", "konversi", "raw to cooked", "mentah matang"] },
    { key: "energi", label: "Energi (kkal)", required: true, aliases: ["energi", "kalori", "kkal", "energy", "kcal", "energi (kkal)"] },
    { key: "protein", label: "Protein (g)", required: true, aliases: ["protein", "prot", "protein (g)"] },
    { key: "lemak", label: "Lemak (g)", required: true, aliases: ["lemak", "fat", "lemak (g)"] },
    { key: "karbohidrat", label: "Karbohidrat (g)", required: true, aliases: ["karbohidrat", "karbo", "kh", "carb", "karbohidrat (g)"] },
    { key: "serat", label: "Serat (g)", required: false, aliases: ["serat", "fiber", "serat (g)", "serat pangan"] },
    { key: "kalsium", label: "Kalsium (mg)", required: false, aliases: ["kalsium", "ca", "calcium", "kalsium (mg)"] },
    { key: "besi", label: "Zat Besi / Fe (mg)", required: false, aliases: ["besi", "fe", "zat besi", "iron", "besi (mg)"] },
    { key: "natrium", label: "Natrium / Na (mg)", required: false, aliases: ["natrium", "na", "sodium", "garam", "natrium (mg)"] },
    { key: "zinc", label: "Seng / Zinc (mg)", required: false, aliases: ["zinc", "zn", "seng", "zinc (mg)"] },
    { key: "vitA", label: "Vitamin A (mcg)", required: false, aliases: ["vit a", "vitamin a", "vita", "retinol"] },
    { key: "vitC", label: "Vitamin C (mg)", required: false, aliases: ["vit c", "vitamin c", "vitc", "asam askorbat"] },
  ],
  organizations: [
    { key: "sppgCode", label: "Kode SPPG", required: true, aliases: ["kode sppg", "sppg code", "id sppg"] },
    { key: "sppgName", label: "Nama SPPG", required: true, aliases: ["nama sppg", "sppg", "unit sppg"] },
    { key: "region", label: "Wilayah / Kota", required: false, aliases: ["wilayah", "kota", "kabupaten", "region", "daerah"] },
    { key: "sppgAddress", label: "Alamat SPPG", required: false, aliases: ["alamat sppg", "alamat", "address"] },
    { key: "headName", label: "Kepala SPPG", required: false, aliases: ["kepala sppg", "kepala", "pimpinan", "head"] },
    { key: "nutritionistName", label: "Ahli Gizi PJ", required: false, aliases: ["ahli gizi", "nutrisionis", "gizi", "pj gizi"] },
    { key: "kitchenCode", label: "Kode Dapur", required: false, aliases: ["kode dapur", "kitchen code", "id dapur"] },
    { key: "kitchenName", label: "Nama Dapur", required: false, aliases: ["nama dapur", "dapur", "unit dapur", "kitchen"] },
    { key: "kitchenPic", label: "PIC Dapur", required: false, aliases: ["pic dapur", "pic", "penanggung jawab dapur", "koordinator dapur"] },
    { key: "dailyCapacity", label: "Kapasitas Porsi/Hari", required: false, aliases: ["kapasitas", "kapasitas harian", "kapasitas porsi", "capacity"] },
  ],
  kitchen_logs: [
    { key: "logDate", label: "Tanggal (YYYY-MM-DD)", required: true, aliases: ["tanggal", "tgl", "date", "hari"] },
    { key: "kitchenCodeOrName", label: "Kode / Nama Dapur", required: true, aliases: ["dapur", "nama dapur", "kode dapur", "kitchen"] },
    { key: "mealTime", label: "Waktu Makan", required: false, aliases: ["waktu makan", "waktu", "sesi", "meal", "jadwal"] },
    { key: "targetGroup", label: "Kelompok Sasaran", required: true, aliases: ["sasaran", "kelompok sasaran", "jenjang", "kategori", "target"] },
    { key: "menuTitle", label: "Nama Menu", required: true, aliases: ["menu", "nama menu", "paket menu", "hidangan"] },
    { key: "portionsPlanned", label: "Porsi Rencana", required: false, aliases: ["porsi rencana", "rencana", "target porsi", "planned"] },
    { key: "portionsActual", label: "Porsi Aktual", required: true, aliases: ["porsi aktual", "porsi", "jumlah porsi", "realisasi porsi", "actual"] },
    { key: "energi", label: "Energi / Porsi (kkal)", required: true, aliases: ["energi", "kalori", "kkal", "energi (kkal)", "e (kkal)"] },
    { key: "protein", label: "Protein / Porsi (g)", required: true, aliases: ["protein", "prot", "protein (g)", "p (g)"] },
    { key: "lemak", label: "Lemak / Porsi (g)", required: false, aliases: ["lemak", "lemak (g)", "l (g)", "fat"] },
    { key: "karbohidrat", label: "Karbohidrat / Porsi (g)", required: false, aliases: ["karbohidrat", "karbo", "kh", "karbo (g)", "kh (g)"] },
    { key: "serat", label: "Serat / Porsi (g)", required: false, aliases: ["serat", "serat (g)"] },
    { key: "kalsium", label: "Kalsium (mg)", required: false, aliases: ["kalsium", "ca", "kalsium (mg)"] },
    { key: "besi", label: "Zat Besi / Fe (mg)", required: false, aliases: ["besi", "fe", "zat besi", "fe (mg)"] },
    { key: "notes", label: "Catatan Dapur", required: false, aliases: ["catatan", "keterangan", "notes", "ket"] },
  ],
};

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[_\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Secara otomatis memetakan nama kolom Excel pengguna ke field sistem AppGizi.
 */
export function autoMapHeaders(
  entityType: SyncEntityType,
  excelHeaders: string[]
): Record<string, string> {
  const fields = SYNC_FIELDS[entityType];
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();

  // Pass 1: exact alias match
  for (const field of fields) {
    for (const rawHeader of excelHeaders) {
      if (usedHeaders.has(rawHeader)) continue;
      const norm = normalizeHeader(rawHeader);
      if (norm === field.key.toLowerCase() || field.aliases.includes(norm)) {
        mapping[field.key] = rawHeader;
        usedHeaders.add(rawHeader);
        break;
      }
    }
  }

  // Pass 2: partial/contains match for remaining fields
  for (const field of fields) {
    if (mapping[field.key]) continue;
    for (const rawHeader of excelHeaders) {
      if (usedHeaders.has(rawHeader)) continue;
      const norm = normalizeHeader(rawHeader);
      if (field.aliases.some((alias) => norm.includes(alias) || alias.includes(norm))) {
        mapping[field.key] = rawHeader;
        usedHeaders.add(rawHeader);
        break;
      }
    }
  }

  return mapping;
}

export function parseNumericCell(val: unknown, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const cleaned = val
      .replace(/[^\d.,\-]/g, "")
      .replace(/,/g, ".");
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export function parseExcelDate(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  const str = String(val).trim();
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, "0");
    const mm = dmy[2].padStart(2, "0");
    return `${dmy[3]}-${mm}-${dd}`;
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return null;
}

export function extractCellText(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === "object") {
    const obj = val as Record<string, unknown>;
    if ("result" in obj && obj.result !== undefined) return extractCellText(obj.result);
    if ("text" in obj && obj.text !== undefined) return String(obj.text);
    if ("richText" in obj && Array.isArray(obj.richText)) {
      return obj.richText.map((r: { text?: string }) => r.text || "").join("");
    }
  }
  return String(val).trim();
}
