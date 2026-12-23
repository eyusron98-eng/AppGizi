import { z } from "zod";
import type { SessionUser } from "./auth";

// ============================================================================
// Aturan Bisnis & Validasi Buku Nota Dapur (Tahap 3 — kamus-data.md Bagian 8)
// ============================================================================

export const NO_NOTA_STANDAR_RE = /^[A-Z0-9]{2,10}-\d{8}-SUP-\d{3,4}-\d{2,4}$/;
export const NO_FAKTUR_KOPERASI_RE = /^[A-Z0-9][A-Z0-9/_.-]{2,49}$/i;
export const BATAS_TELAT_HARI = 2;
export const MAX_BUKTI_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB per berkas bukti privat
export const ALLOWED_BUKTI_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export const STATUS_NOTA_LABELS: Record<string, string> = {
  DRAF: "Draf",
  FINAL: "Final",
  KOREKSI: "Koreksi",
};

export const JENIS_NOTA_LABELS: Record<string, string> = {
  RUTIN: "Rutin",
  TAMBAHAN: "Tambahan",
};

// ===== RBAC Nota (acuan kamus-data.md Bagian 10) =====

export function canViewNota(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  return Boolean(user);
}

/**
 * Yang boleh mengisi nota: Admin Pusat, Akuntan SPPG, Petugas Belanja, Kepala SPPG, Operator Dapur.
 * Pengawas Yayasan (AUDITOR) tidak mengisi; Ahli Gizi mengisi menu & pm_diantar (bukan nota).
 */
export function canCreateNota(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  if (!user) return false;
  return (
    user.role === "ADMIN_PUSAT" ||
    user.role === "AKUNTAN_SPPG" ||
    user.role === "PETUGAS_BELANJA" ||
    user.role === "KEPALA_SPPG" ||
    user.role === "OPERATOR_DAPUR"
  );
}

export function canFinalizeNota(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  return canCreateNota(user);
}

/**
 * Yang boleh membuat baris koreksi: Admin Pusat, Akuntan SPPG, Kepala SPPG.
 */
export function canCreateKoreksiNota(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  if (!user) return false;
  return user.role === "ADMIN_PUSAT" || user.role === "AKUNTAN_SPPG" || user.role === "KEPALA_SPPG";
}

export function canImportCsvNota(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  return canCreateKoreksiNota(user);
}

/**
 * Memastikan pengguna dapur hanya bisa mengakses dapur/SPPG miliknya sendiri di server.
 */
export function canAccessDapurSppg(
  user: Pick<SessionUser, "role" | "sppgId">,
  dapurSppgId: string | null | undefined
): boolean {
  if (user.role === "ADMIN_PUSAT") return true;
  if (user.role === "AUDITOR" && !user.sppgId) return true;
  return Boolean(user.sppgId && dapurSppgId && user.sppgId === dapurSppgId);
}

// ===== Format & Validasi Nomor Nota =====

export function formatTanggalKompak(tglIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tglIso.trim());
  if (!m) throw new Error(`Format tanggal harus YYYY-MM-DD: "${tglIso}"`);
  return `${m[1]}${m[2]}${m[3]}`;
}

export function formatNoNotaStandar(
  dapurKode: string,
  tglBelanjaIso: string,
  pemasokKode: string,
  urutan: number
): string {
  if (!Number.isInteger(urutan) || urutan < 1) {
    throw new Error("Nomor urut nota harus bilangan bulat >= 1.");
  }
  const yyyymmdd = formatTanggalKompak(tglBelanjaIso);
  const seq = urutan < 100 ? String(urutan).padStart(2, "0") : String(urutan);
  return `${dapurKode.trim().toUpperCase()}-${yyyymmdd}-${pemasokKode.trim().toUpperCase()}-${seq}`;
}

export function validateNoNota(noNota: string, isKoperasi: boolean): boolean {
  const trimmed = noNota.trim();
  if (isKoperasi) {
    return NO_FAKTUR_KOPERASI_RE.test(trimmed);
  }
  return NO_NOTA_STANDAR_RE.test(trimmed.toUpperCase());
}

/**
 * Menghasilkan pasangan kunci 32-bit bertanda deterministik untuk pg_advisory_xact_lock(k1, k2)
 * agar penerbitan nomor nota bersamaan pada dapur+tanggal+pemasok yang sama tidak pernah bentrok.
 */
export function buildAdvisoryLockKeys(scope: string): [number, number] {
  let h1 = 2166136261 >>> 0;
  let h2 = 0x811c9dc5 >>> 0;
  for (let i = 0; i < scope.length; i++) {
    const ch = scope.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619) >>> 0;
    h2 ^= ch + ((i + 1) & 0xff);
    h2 = Math.imul(h2, 2246822519) >>> 0;
  }
  return [h1 | 0, h2 | 0];
}

// ===== Deteksi Keterlambatan Input (> 2 hari kalender WIB) =====

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function toWibDayIndex(date: Date): number {
  const shifted = new Date(date.getTime() + WIB_OFFSET_MS);
  return Math.floor(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) / DAY_MS
  );
}

/**
 * Menghitung selisih hari kalender (WIB) antara tglInput dan tglBelanja.
 * Ditandai telat bila selisih > 2 hari (sesuai kamus-data.md Bagian 8 & 11).
 */
export function hitungKeterlambatanNota(
  tglBelanja: Date,
  tglInput: Date = new Date()
): { selisihHariInput: number; isTelat: boolean } {
  // tglBelanja disimpan sebagai tanggal murni UTC 00:00:00Z, ambil komponen kalendernya langsung
  const belanjaDay = Math.floor(
    Date.UTC(tglBelanja.getUTCFullYear(), tglBelanja.getUTCMonth(), tglBelanja.getUTCDate()) / DAY_MS
  );
  const inputDay = toWibDayIndex(tglInput);
  const selisihHariInput = inputDay - belanjaDay;
  return {
    selisihHariInput,
    isTelat: selisihHariInput > BATAS_TELAT_HARI,
  };
}

// ===== Aturan Uang & Parser Angka Ribuan (Indonesia & Inggris) =====

/**
 * Mem-parse angka format Indonesia ("1.250.000", "Rp 15.500", "2,5", "1.500,75")
 * maupun format Inggris ("1,250,000.50", "15000", "0.333") tanpa salah baca ribuan.
 */
export function parseAngkaNota(
  raw: string | number,
  options: { allowNegative?: boolean } = {}
): number {
  const { allowNegative = false } = options;
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) throw new Error("Angka tidak valid.");
    if (!allowNegative && raw < 0) throw new Error("Angka tidak boleh negatif.");
    return raw;
  }

  let bersih = String(raw ?? "")
    .replace(/rp\.?/gi, "")
    .replace(/\s+/g, "")
    .trim();

  if (!bersih) throw new Error("Angka tidak boleh kosong.");

  // Format akuntansi kurung mis. "(150.000)" -> negatif
  let isNegative = false;
  if (bersih.startsWith("(") && bersih.endsWith(")")) {
    isNegative = true;
    bersih = bersih.slice(1, -1);
  } else if (bersih.startsWith("-")) {
    isNegative = true;
    bersih = bersih.slice(1);
  } else if (bersih.startsWith("+")) {
    bersih = bersih.slice(1);
  }

  if (isNegative && !allowNegative) {
    throw new Error(`Angka negatif tidak diizinkan: "${raw}"`);
  }

  let value: number | null = null;

  // 1. Format Indonesia dengan pemisah ribuan titik (leading digit 1-9, mis. 1.000 atau 1.250.000,50)
  if (/^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(bersih)) {
    value = Number(bersih.replace(/\./g, "").replace(",", "."));
  }
  // 2. Format Inggris dengan pemisah ribuan koma (mis. 1,000 atau 1,250,000.50)
  else if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(bersih)) {
    value = Number(bersih.replace(/,/g, ""));
  }
  // 3. Desimal koma Indonesia tanpa ribuan (mis. "2,5" atau "0,75")
  else if (/^\d+,\d+$/.test(bersih)) {
    value = Number(bersih.replace(",", "."));
  }
  // 4. Angka ASCII standar (mis. "15000", "2.5", "0.333")
  else if (/^\d+(\.\d+)?$/.test(bersih)) {
    value = Number(bersih);
  }

  if (value === null || !Number.isFinite(value)) {
    throw new Error(`Format angka tidak dikenali: "${raw}"`);
  }

  return isNegative ? -value : value;
}

/**
 * Menghitung total rupiah (qty * hargaSatuan) dibulatkan ke rupiah bulat terdekat.
 * Untuk nota normal (DRAF/FINAL): qty > 0 dan hargaSatuan >= 0.
 * Untuk nota KOREKSI: qty boleh negatif (pengurangan/pembalikan), tetapi tidak boleh 0.
 */
export function hitungTotalNota(
  qty: number,
  hargaSatuan: number,
  options: { allowNegativeQty?: boolean } = {}
): number {
  const { allowNegativeQty = false } = options;
  if (!Number.isFinite(qty) || !Number.isFinite(hargaSatuan)) {
    throw new Error("Kuantitas dan harga satuan harus berupa angka valid.");
  }
  if (!Number.isInteger(hargaSatuan) || hargaSatuan < 0) {
    throw new Error("Harga satuan harus berupa bilangan bulat rupiah >= 0.");
  }
  if (qty === 0) {
    throw new Error("Kuantitas tidak boleh 0.");
  }
  if (!allowNegativeQty && qty < 0) {
    throw new Error("Kuantitas tidak boleh negatif pada nota reguler.");
  }
  // Pembulatan simetris menjauhi nol pada .5 agar koreksi negatif tepat membalik nota positif
  const raw = qty * hargaSatuan;
  const rounded = raw < 0 ? -Math.round(Math.abs(raw)) : Math.round(raw);
  return Object.is(rounded, -0) ? 0 : rounded;
}

// ===== Validasi Magic Bytes Bukti Privat =====

export function validateBuktiFile(
  buffer: Uint8Array,
  mimeType: string
): string | null {
  if (!ALLOWED_BUKTI_MIMES.has(mimeType)) {
    return "Format bukti harus JPEG, PNG, WebP, atau PDF.";
  }
  if (buffer.byteLength === 0) {
    return "Berkas bukti tidak boleh kosong.";
  }
  if (buffer.byteLength > MAX_BUKTI_SIZE_BYTES) {
    return "Ukuran berkas bukti maksimal 2 MB.";
  }

  // Periksa magic bytes agar berkas non-gambar/PDF tidak dapat disamarkan
  if (mimeType === "image/jpeg") {
    if (!(buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) {
      return "Isi berkas tidak cocok dengan format JPEG.";
    }
  } else if (mimeType === "image/png") {
    if (
      !(
        buffer.length >= 4 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      )
    ) {
      return "Isi berkas tidak cocok dengan format PNG.";
    }
  } else if (mimeType === "image/webp") {
    const riff = String.fromCharCode(...buffer.slice(0, 4));
    const webp = String.fromCharCode(...buffer.slice(8, 12));
    if (buffer.length < 12 || riff !== "RIFF" || webp !== "WEBP") {
      return "Isi berkas tidak cocok dengan format WebP.";
    }
  } else if (mimeType === "application/pdf") {
    const sig = String.fromCharCode(...buffer.slice(0, 4));
    if (buffer.length < 4 || sig !== "%PDF") {
      return "Isi berkas tidak cocok dengan format PDF.";
    }
  }

  return null;
}

// ===== Skema Zod API Nota =====

export const createNotaSchema = z.object({
  noNota: z.string().trim().max(60).optional().nullable(),
  tglBelanja: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal belanja harus berformat YYYY-MM-DD"),
  periodeKode: z.string().trim().min(4, "Kode periode wajib diisi"),
  dapurKode: z.string().trim().min(2, "Kode dapur wajib diisi").toUpperCase(),
  pemasokKode: z.string().trim().min(4, "Kode pemasok wajib diisi").toUpperCase(),
  bahanKode: z.string().trim().toUpperCase().optional().nullable(),
  posBiayaKode: z.string().trim().min(2, "Kode pos biaya wajib diisi").toUpperCase(),
  uraian: z.string().trim().min(2, "Uraian barang/jasa minimal 2 karakter").max(300),
  qty: z.number().finite().positive("Kuantitas harus lebih besar dari 0"),
  satuan: z.string().trim().min(1, "Satuan wajib diisi").max(40),
  hargaSatuan: z.number().int("Harga satuan harus bilangan bulat rupiah").min(0, "Harga satuan >= 0"),
  jenis: z.enum(["RUTIN", "TAMBAHAN"]).default("RUTIN"),
  status: z.enum(["DRAF", "FINAL"]).default("DRAF"),
  keterangan: z.string().trim().max(400).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

export const createKoreksiSchema = z.object({
  qty: z.number().finite().refine((v) => v !== 0, "Kuantitas koreksi tidak boleh 0"),
  satuan: z.string().trim().min(1).max(40).optional(),
  hargaSatuan: z.number().int("Harga satuan harus bilangan bulat rupiah").min(0),
  uraian: z.string().trim().min(2).max(300).optional(),
  alasanKoreksi: z.string().trim().min(5, "Alasan koreksi wajib diisi (minimal 5 karakter)").max(400),
  tglBelanja: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  keterangan: z.string().trim().max(400).optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional().nullable(),
});

// ===== Parser CSV (Format Kamus Data Standar & Format Templat Nota Sheet) =====

export interface ParsedCsvNotaRow {
  rowNumber: number;
  noNota: string | null;
  tglBelanja: string;
  periodeKode: string;
  dapurKode: string;
  pemasokKode: string;
  bahanKode: string | null;
  posBiayaKode: string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  jenis: "RUTIN" | "TAMBAHAN";
  keterangan: string | null;
  idempotencyKey: string;
  warnings: string[];
}

export interface CsvParseError {
  rowNumber: number;
  message: string;
}

export interface CsvParseResult {
  format: "KAMUS_DATA" | "TEMPLAT_SHEET";
  rows: ParsedCsvNotaRow[];
  errors: CsvParseError[];
}

const BULAN_MAP: Record<string, string> = {
  jan: "01",
  feb: "02",
  mar: "03",
  apr: "04",
  mei: "05",
  may: "05",
  jun: "06",
  jul: "07",
  agu: "08",
  agt: "08",
  aug: "08",
  sep: "09",
  okt: "10",
  oct: "10",
  nov: "11",
  des: "12",
  dec: "12",
};

/**
 * Mengurai tanggal dari format ISO (YYYY-MM-DD), DD-MM-YYYY, DD/MM/YYYY, atau DD-Mon-YY(YY).
 */
export function parseTanggalFleksibel(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) throw new Error("Tanggal belanja kosong.");

  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }

  const dmy = /^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/.exec(s);
  if (dmy) {
    const yyyy = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${yyyy}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }

  const dMonY = /^(\d{1,2})[-\s/]([A-Za-z]{3,})[-\s/](\d{2,4})$/.exec(s);
  if (dMonY) {
    const mon = BULAN_MAP[dMonY[2].slice(0, 3).toLowerCase()];
    if (mon) {
      const yyyy = dMonY[3].length === 2 ? `20${dMonY[3]}` : dMonY[3];
      return `${yyyy}-${mon}-${dMonY[1].padStart(2, "0")}`;
    }
  }

  throw new Error(`Format tanggal tidak dikenali: "${raw}"`);
}

function detectDelimiter(csvText: string): "," | ";" {
  const sampleLines = csvText.split(/\r?\n/).slice(0, 15).join("\n");
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < sampleLines.length; i++) {
    const ch = sampleLines[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === ",") commas++;
      else if (ch === ";") semis++;
    }
  }
  return semis > commas ? ";" : ",";
}

export function parseCsvMatrix(csvText: string): string[][] {
  const cleaned = csvText.replace(/^\uFEFF/, "");
  const delimiter = detectDelimiter(cleaned);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else if (ch === "\r") {
      // skip CR
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

function normalizeHeader(h: string): string {
  return h
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
}

function splitQtyAndSatuan(rawQty: string, fallbackSatuan: string): { qty: number; satuan: string } {
  const s = rawQty.trim();
  const m = /^([0-9.,]+)\s*([A-Za-z][A-Za-z0-9/\s-]{0,20})?$/.exec(s);
  if (!m) {
    return { qty: parseAngkaNota(s), satuan: fallbackSatuan || "unit" };
  }
  return {
    qty: parseAngkaNota(m[1]),
    satuan: (m[2] || fallbackSatuan || "unit").trim(),
  };
}

function buildCsvRowFingerprint(parts: (string | number | null)[]): string {
  const raw = parts.map((p) => String(p ?? "").trim().toUpperCase()).join("|");
  const [h1, h2] = buildAdvisoryLockKeys(raw);
  return `csv-${(h1 >>> 0).toString(16).padStart(8, "0")}-${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

export function parseCsvNota(
  csvText: string,
  defaults: {
    dapurKode: string;
    periodeKode: string;
    pemasokKode: string;
    posBiayaKode?: string;
  }
): CsvParseResult {
  const matrix = parseCsvMatrix(csvText);
  const errors: CsvParseError[] = [];
  const rows: ParsedCsvNotaRow[] = [];

  if (matrix.length === 0) {
    return { format: "KAMUS_DATA", rows, errors: [{ rowNumber: 1, message: "Berkas CSV kosong." }] };
  }

  // Cari baris header (mendukung baik Format Kamus Data maupun Templat Nota Sheet Cipaku)
  let headerIdx = -1;
  let format: "KAMUS_DATA" | "TEMPLAT_SHEET" = "KAMUS_DATA";
  let headers: string[] = [];

  for (let i = 0; i < Math.min(matrix.length, 25); i++) {
    const norm = matrix[i].map(normalizeHeader);
    if (
      (norm.includes("tgl_belanja") || norm.includes("tanggal_belanja")) &&
      (norm.includes("harga_satuan") || norm.includes("harga"))
    ) {
      headerIdx = i;
      format = "KAMUS_DATA";
      headers = norm;
      break;
    }
    if (
      (norm.includes("nama_barang") || norm.includes("uraian")) &&
      (norm.includes("banyak") || norm.includes("qty")) &&
      (norm.includes("harga") || norm.includes("harga_satuan"))
    ) {
      headerIdx = i;
      format = "TEMPLAT_SHEET";
      headers = norm;
      break;
    }
  }

  if (headerIdx === -1) {
    return {
      format: "KAMUS_DATA",
      rows: [],
      errors: [
        {
          rowNumber: 1,
          message:
            "Header CSV tidak dikenali. Gunakan templat standar (tgl_belanja, uraian, qty, harga_satuan) atau templat nota sheet (Nama Barang, Banyak, Harga, Jumlah).",
        },
      ],
    };
  }

  // Jika format Templat Nota Sheet, ekstrak metadata Tanggal & No Faktur dari baris sebelum header
  let sheetTanggal = "";
  let sheetNoFaktur = "";
  if (format === "TEMPLAT_SHEET") {
    for (let i = 0; i < headerIdx; i++) {
      const joined = matrix[i].filter(Boolean).join(" ").trim();
      const mFaktur = /no\.?\s*faktur\s*:?\s*([A-Za-z0-9/_.-]+)/i.exec(joined);
      if (mFaktur) sheetNoFaktur = mFaktur[1].trim();
      const mTgl = /tanggal\s*:?\s*([0-9]{1,2}[-/\s][A-Za-z0-9]{2,4}[-/\s][0-9]{2,4}|[0-9]{4}-[0-9]{2}-[0-9]{2})/i.exec(
        joined
      );
      if (mTgl) sheetTanggal = mTgl[1].trim();
    }
  }

  const col = (...names: string[]): number => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const idxNoNota = col("no_nota", "no_faktur", "nomor_nota");
  const idxTgl = col("tgl_belanja", "tanggal_belanja", "tanggal");
  const idxPeriode = col("periode", "kode_periode");
  const idxDapur = col("dapur", "kode_dapur");
  const idxPemasok = col("pemasok", "kode_pemasok");
  const idxBahan = col("bahan", "kode_bahan");
  const idxPosBiaya = col("pos_biaya", "kode_pos", "pos");
  const idxUraian = col("uraian", "nama_barang", "barang", "deskripsi");
  const idxQty = col("qty", "banyak", "jumlah_barang", "kuantitas");
  const idxSatuan = col("satuan");
  const idxHarga = col("harga_satuan", "harga");
  const idxTotal = col("total", "jumlah");
  const idxJenis = col("jenis");
  const idxKet = col("keterangan", "catatan");

  let itemSeq = 0;

  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const cells = matrix[r];
    const rowNumber = r + 1;
    const nonEmpty = cells.filter((c) => c.trim() !== "");
    if (nonEmpty.length === 0) continue;

    // Hentikan / lewati baris footer pada templat nota sheet (Transfer, Total, Hormat kami, Pembeli)
    const joinedLower = nonEmpty.join(" ").toLowerCase();
    if (
      format === "TEMPLAT_SHEET" &&
      /\b(transfer|hormat kami|pembeli|grand total|subtotal|total keseluruhan)\b/.test(joinedLower)
    ) {
      continue;
    }

    const uraian = (idxUraian >= 0 ? cells[idxUraian] : "")?.trim() || "";
    const rawQty = (idxQty >= 0 ? cells[idxQty] : "")?.trim() || "";
    const rawHarga = (idxHarga >= 0 ? cells[idxHarga] : "")?.trim() || "";

    // Lewati baris templat kosong (mis. nomor urut terisi tapi Nama Barang & Banyak kosong)
    if (!uraian && !rawQty) continue;

    try {
      if (!uraian) throw new Error("Uraian / Nama Barang wajib diisi.");
      if (!rawQty) throw new Error("Kolom qty / Banyak wajib diisi.");
      if (!rawHarga) throw new Error("Kolom harga_satuan / Harga wajib diisi.");

      const rawTgl = (idxTgl >= 0 ? cells[idxTgl] : "")?.trim() || sheetTanggal;
      const tglBelanja = parseTanggalFleksibel(rawTgl);

      const periodeKode = ((idxPeriode >= 0 ? cells[idxPeriode] : "")?.trim() || defaults.periodeKode).toUpperCase();
      const dapurKode = ((idxDapur >= 0 ? cells[idxDapur] : "")?.trim() || defaults.dapurKode).toUpperCase();
      const pemasokKode = ((idxPemasok >= 0 ? cells[idxPemasok] : "")?.trim() || defaults.pemasokKode).toUpperCase();
      const bahanKodeRaw = (idxBahan >= 0 ? cells[idxBahan] : "")?.trim().toUpperCase() || null;
      const posBiayaKode = (
        (idxPosBiaya >= 0 ? cells[idxPosBiaya] : "")?.trim() ||
        defaults.posBiayaKode ||
        "BB"
      ).toUpperCase();

      const fallbackSatuan = (idxSatuan >= 0 ? cells[idxSatuan] : "")?.trim() || "kg";
      const { qty, satuan } = splitQtyAndSatuan(rawQty, fallbackSatuan);
      const hargaFloat = parseAngkaNota(rawHarga);
      const hargaSatuan = Math.round(hargaFloat);
      const total = hitungTotalNota(qty, hargaSatuan);

      const warnings: string[] = [];
      if (Math.abs(hargaFloat - hargaSatuan) > 0.001) {
        warnings.push(`Harga satuan dibulatkan ke Rp ${hargaSatuan.toLocaleString("id-ID")}`);
      }

      const rawTotal = (idxTotal >= 0 ? cells[idxTotal] : "")?.trim();
      if (rawTotal) {
        const csvTotal = Math.round(parseAngkaNota(rawTotal));
        if (csvTotal > 0 && csvTotal !== total) {
          warnings.push(
            `Total CSV (${csvTotal.toLocaleString("id-ID")}) berbeda dengan qty x harga (${total.toLocaleString("id-ID")}); sistem memakai hasil hitung server.`
          );
        }
      }

      const rawJenis = ((idxJenis >= 0 ? cells[idxJenis] : "")?.trim() || "RUTIN").toUpperCase();
      const jenis: "RUTIN" | "TAMBAHAN" = rawJenis === "TAMBAHAN" ? "TAMBAHAN" : "RUTIN";

      itemSeq++;
      let noNota: string | null = (idxNoNota >= 0 ? cells[idxNoNota] : "")?.trim() || null;
      if (!noNota && sheetNoFaktur) {
        noNota = `${sheetNoFaktur}-${String(itemSeq).padStart(2, "0")}`;
      }

      const keterangan = (idxKet >= 0 ? cells[idxKet] : "")?.trim() || null;
      const idempotencyKey = buildCsvRowFingerprint([
        dapurKode,
        periodeKode,
        tglBelanja,
        pemasokKode,
        noNota || `ROW-${itemSeq}`,
        uraian,
        qty,
        satuan,
        hargaSatuan,
        posBiayaKode,
      ]);

      rows.push({
        rowNumber,
        noNota,
        tglBelanja,
        periodeKode,
        dapurKode,
        pemasokKode,
        bahanKode: bahanKodeRaw,
        posBiayaKode,
        uraian,
        qty,
        satuan,
        hargaSatuan,
        total,
        jenis,
        keterangan,
        idempotencyKey,
        warnings,
      });
    } catch (err) {
      errors.push({
        rowNumber,
        message: err instanceof Error ? err.message : "Baris tidak valid",
      });
    }
  }

  return { format, rows, errors };
}

export const CSV_TEMPLATE_KAMUS_DATA = [
  "no_nota,tgl_belanja,periode,dapur,pemasok,bahan,uraian,qty,satuan,harga_satuan,total,pos_biaya,jenis,keterangan",
  "CPK2-20261215-SUP-002-01,2026-12-15,2026-31,CPK2,SUP-002,BRS,Beras Premium Contoh,50,kg,14500,725000,BB,RUTIN,Contoh data buatan",
].join("\n");
