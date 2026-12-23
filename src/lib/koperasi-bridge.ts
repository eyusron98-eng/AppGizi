import crypto from "node:crypto";
import { z } from "zod";

// ============================================================================
// Penghubung Faktur Koperasi ISS -> Nota Draf AppGizi & Rekonsiliasi (Tahap 5)
// Aturan keras:
// 1. Buku Koperasi (KOP) dan Yayasan (YYS) tetap terpisah; hanya terhubung lewat no_faktur.
// 2. Harga beli & margin koperasi TIDAK PERNAH diterima atau dikirim ke pengguna dapur.
// 3. Token bridge hanya boleh membuat nota DRAF (tidak boleh finalisasi/ubah/hapus).
// ============================================================================

export const MIN_BRIDGE_TOKEN_LENGTH = 24;

const FORBIDDEN_KOPERASI_KEYS = new Set([
  "hargabeli",
  "harga_beli",
  "margin",
  "profit",
  "labakotor",
  "laba_kotor",
  "hargamodal",
  "harga_modal",
]);

/**
 * Memeriksa apakah payload dari Koperasi secara tidak sengaja menyertakan kolom rahasia
 * (harga beli / margin). Bila ada, payload wajib ditolak agar data modal KOP tak pernah masuk YYS.
 */
export function findForbiddenKoperasiFields(obj: unknown, prefix = ""): string[] {
  const found: string[] = [];
  if (!obj || typeof obj !== "object") return found;
  if (Array.isArray(obj)) {
    obj.forEach((el, idx) => {
      found.push(...findForbiddenKoperasiFields(el, `${prefix}[${idx}]`));
    });
    return found;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const normalized = k.toLowerCase().replace(/[^a-z_]/g, "");
    const pathKey = prefix ? `${prefix}.${k}` : k;
    if (FORBIDDEN_KOPERASI_KEYS.has(normalized)) {
      found.push(pathKey);
    } else if (v && typeof v === "object") {
      found.push(...findForbiddenKoperasiFields(v, pathKey));
    }
  }
  return found;
}

/**
 * Memverifikasi token Authorization: Bearer <token> terhadap KOPERASI_BRIDGE_TOKEN secara timing-safe.
 */
export function verifyKoperasiBridgeToken(
  authHeader: string | null | undefined,
  env: Record<string, string | undefined> = process.env
): boolean {
  const expected = String(env.KOPERASI_BRIDGE_TOKEN || "").trim();
  if (!expected || expected.length < MIN_BRIDGE_TOKEN_LENGTH) return false;

  const raw = String(authHeader || "").trim();
  const match = /^Bearer\s+(.+)$/i.exec(raw);
  if (!match) return false;
  const provided = match[1].trim();
  if (!provided) return false;

  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export const koperasiFakturItemSchema = z.object({
  uraian: z.string().trim().min(2, "Nama/uraian barang wajib diisi").max(250),
  bahanKode: z.string().trim().toUpperCase().optional().nullable(),
  posBiayaKode: z.string().trim().toUpperCase().default("BB"),
  qty: z.number().finite().positive("Qty harus > 0"),
  satuan: z.string().trim().min(1, "Satuan wajib diisi").max(40),
  hargaJual: z.number().int("Harga jual harus bilangan bulat rupiah").min(0),
  keterangan: z.string().trim().max(300).optional().nullable(),
});

export const koperasiFakturPayloadSchema = z.object({
  noFaktur: z
    .string()
    .trim()
    .min(4, "Nomor faktur koperasi wajib diisi")
    .max(50)
    .regex(/^[A-Z0-9][A-Z0-9/_.-]{3,49}$/i, "Format nomor faktur koperasi tidak valid"),
  dapurKode: z.string().trim().min(2).toUpperCase(),
  periodeKode: z.string().trim().min(4),
  tglBelanja: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal kirim/belanja harus YYYY-MM-DD"),
  pemasokKode: z.string().trim().toUpperCase().default("SUP-001"),
  jenis: z.enum(["RUTIN", "TAMBAHAN"]).default("RUTIN"),
  items: z.array(koperasiFakturItemSchema).min(1, "Faktur minimal berisi 1 barang"),
});

export const konfirmasiTerimaSchema = z.object({
  qtyDiterima: z.number().finite().positive("Jumlah diterima harus > 0"),
  catatanPenerimaan: z.string().trim().max(300).optional().nullable(),
});

// ===== Rekonsiliasi Bulanan Faktur Koperasi vs Nota Dapur =====

export interface FakturKoperasiRekon {
  noFaktur: string;
  dapurKode: string;
  tanggal: string;
  totalHargaJual: number;
}

export interface NotaDapurRekon {
  noNota: string;
  dapurKode: string;
  tglBelanja: string;
  total: number;
  status: "DRAF" | "FINAL" | "KOREKSI";
}

export type StatusRekonsiliasiItem =
  | "COCOK"
  | "SELISIH_NOMINAL"
  | "BELUM_KONFIRMASI_DAPUR"
  | "HANYA_DI_KOPERASI"
  | "HANYA_DI_DAPUR";

export interface RekonsiliasiFakturItem {
  noFaktur: string;
  dapurKode: string;
  totalFakturKoperasi: number;
  totalNotaDapurFinal: number;
  totalNotaDapurDraf: number;
  selisih: number; // totalFakturKoperasi - totalNotaDapurFinal
  status: StatusRekonsiliasiItem;
}

export interface RekonsiliasiBulananResult {
  totalFakturKoperasi: number;
  totalNotaDapurFinal: number;
  totalNotaDapurDraf: number;
  selisihTotal: number;
  jumlahCocok: number;
  jumlahSelisih: number;
  perDapur: {
    dapurKode: string;
    totalFakturKoperasi: number;
    totalNotaDapurFinal: number;
    totalNotaDapurDraf: number;
    selisih: number;
  }[];
  items: RekonsiliasiFakturItem[];
  daftarSelisih: RekonsiliasiFakturItem[];
}

/**
 * Mengekstrak nomor faktur induk dari noNota dapur (menghapus akhiran item `-01` / koreksi `-K01`).
 */
export function extractBaseNoFaktur(noNota: string): string {
  return noNota
    .trim()
    .replace(/-K\d{2,}$/i, "")
    .replace(/-\d{2}$/, "");
}

/**
 * Mencocokkan total faktur Koperasi (harga jual) terhadap total nota dapur dari Koperasi.
 */
export function reconcileKoperasiBulanan(
  fakturList: FakturKoperasiRekon[],
  notaDapurList: NotaDapurRekon[]
): RekonsiliasiBulananResult {
  const map = new Map<
    string,
    {
      noFaktur: string;
      dapurKode: string;
      totalFakturKoperasi: number;
      totalNotaDapurFinal: number;
      totalNotaDapurDraf: number;
      hasKoperasi: boolean;
      hasDapur: boolean;
    }
  >();

  for (const f of fakturList) {
    const noFaktur = f.noFaktur.trim();
    const dapurKode = f.dapurKode.trim().toUpperCase();
    const key = `${dapurKode}::${noFaktur.toUpperCase()}`;
    const entry = map.get(key) || {
      noFaktur,
      dapurKode,
      totalFakturKoperasi: 0,
      totalNotaDapurFinal: 0,
      totalNotaDapurDraf: 0,
      hasKoperasi: false,
      hasDapur: false,
    };
    entry.totalFakturKoperasi += Math.round(f.totalHargaJual);
    entry.hasKoperasi = true;
    map.set(key, entry);
  }

  // Cocokkan nota dapur ke nomor faktur eksak terlebih dahulu, lalu ke basis faktur (untuk multi-item)
  for (const n of notaDapurList) {
    const dapurKode = n.dapurKode.trim().toUpperCase();
    const exactKey = `${dapurKode}::${n.noNota.trim().toUpperCase()}`;
    const baseNo = extractBaseNoFaktur(n.noNota);
    const baseKey = `${dapurKode}::${baseNo.toUpperCase()}`;
    const chosenKey = map.has(exactKey) ? exactKey : baseKey;
    const chosenNoFaktur = map.has(exactKey) ? n.noNota.trim() : baseNo;

    const entry = map.get(chosenKey) || {
      noFaktur: chosenNoFaktur,
      dapurKode,
      totalFakturKoperasi: 0,
      totalNotaDapurFinal: 0,
      totalNotaDapurDraf: 0,
      hasKoperasi: false,
      hasDapur: false,
    };
    if (n.status === "DRAF") {
      entry.totalNotaDapurDraf += n.total;
    } else {
      entry.totalNotaDapurFinal += n.total;
    }
    entry.hasDapur = true;
    map.set(chosenKey, entry);
  }

  const perDapurMap = new Map<
    string,
    {
      dapurKode: string;
      totalFakturKoperasi: number;
      totalNotaDapurFinal: number;
      totalNotaDapurDraf: number;
      selisih: number;
    }
  >();

  const items: RekonsiliasiFakturItem[] = [];
  let totalFakturKoperasi = 0;
  let totalNotaDapurFinal = 0;
  let totalNotaDapurDraf = 0;

  for (const e of map.values()) {
    const selisih = e.totalFakturKoperasi - e.totalNotaDapurFinal;
    let status: StatusRekonsiliasiItem = "COCOK";
    if (e.hasKoperasi && !e.hasDapur) {
      status = "HANYA_DI_KOPERASI";
    } else if (!e.hasKoperasi && e.hasDapur) {
      status = "HANYA_DI_DAPUR";
    } else if (e.totalNotaDapurDraf > 0 && e.totalNotaDapurFinal === 0) {
      status = "BELUM_KONFIRMASI_DAPUR";
    } else if (selisih !== 0 || e.totalNotaDapurDraf > 0) {
      status = "SELISIH_NOMINAL";
    }

    items.push({
      noFaktur: e.noFaktur,
      dapurKode: e.dapurKode,
      totalFakturKoperasi: e.totalFakturKoperasi,
      totalNotaDapurFinal: e.totalNotaDapurFinal,
      totalNotaDapurDraf: e.totalNotaDapurDraf,
      selisih,
      status,
    });

    totalFakturKoperasi += e.totalFakturKoperasi;
    totalNotaDapurFinal += e.totalNotaDapurFinal;
    totalNotaDapurDraf += e.totalNotaDapurDraf;

    const dp = perDapurMap.get(e.dapurKode) || {
      dapurKode: e.dapurKode,
      totalFakturKoperasi: 0,
      totalNotaDapurFinal: 0,
      totalNotaDapurDraf: 0,
      selisih: 0,
    };
    dp.totalFakturKoperasi += e.totalFakturKoperasi;
    dp.totalNotaDapurFinal += e.totalNotaDapurFinal;
    dp.totalNotaDapurDraf += e.totalNotaDapurDraf;
    dp.selisih = dp.totalFakturKoperasi - dp.totalNotaDapurFinal;
    perDapurMap.set(e.dapurKode, dp);
  }

  items.sort((a, b) => a.dapurKode.localeCompare(b.dapurKode) || a.noFaktur.localeCompare(b.noFaktur));
  const daftarSelisih = items.filter((i) => i.status !== "COCOK");

  return {
    totalFakturKoperasi,
    totalNotaDapurFinal,
    totalNotaDapurDraf,
    selisihTotal: totalFakturKoperasi - totalNotaDapurFinal,
    jumlahCocok: items.length - daftarSelisih.length,
    jumlahSelisih: daftarSelisih.length,
    perDapur: Array.from(perDapurMap.values()).sort((a, b) => a.dapurKode.localeCompare(b.dapurKode)),
    items,
    daftarSelisih,
  };
}
