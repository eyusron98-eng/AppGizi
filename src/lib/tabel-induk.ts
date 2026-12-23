import { z } from "zod";
import type { SessionUser } from "./auth";

// Pola kode sesuai kamus-data.md
export const KODE_ENTITAS_RE = /^[A-Z0-9-]{2,12}$/;
export const KODE_DAPUR_RE = /^[A-Z0-9]{2,10}$/;
export const KODE_PERIODE_RE = /^\d{4}-\d{2}$/;
export const KODE_TITIK_RE = /^[A-Z0-9]{2,10}-[SP]\d{2,3}$/;
export const KODE_PEMASOK_RE = /^SUP-\d{3,4}$/;
export const KODE_BAHAN_RE = /^[A-Z]{3,6}$/;
export const KODE_POS_BIAYA_RE = /^[A-Z0-9-]{2,16}$/;

/**
 * Hanya ADMIN_PUSAT yang boleh mengubah tabel induk (bagian 1 s.d. 7 kamus-data.md).
 * Peran lain hanya membaca.
 */
export function canEditTabelInduk(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  return Boolean(user && user.role === "ADMIN_PUSAT");
}

/**
 * Mengonversi kuantitas satuan pemasok ke satuan baku bahan dengan pembulatan terkontrol.
 */
export function konversiKeSatuanBaku(
  qtyPemasok: number,
  faktorKeSatuanBaku: number,
  presisiDesimal = 4
): number {
  if (!Number.isFinite(qtyPemasok) || qtyPemasok < 0) {
    throw new Error("Kuantitas pemasok harus berupa angka >= 0.");
  }
  if (!Number.isFinite(faktorKeSatuanBaku) || faktorKeSatuanBaku <= 0) {
    throw new Error("Faktor konversi satuan harus lebih besar dari 0.");
  }
  const skala = 10 ** presisiDesimal;
  return Math.round(qtyPemasok * faktorKeSatuanBaku * skala) / skala;
}

/**
 * Menghitung total rupiah (qty * hargaSatuan) dengan pembulatan ke rupiah terdekat.
 */
export function hitungTotalRupiah(qty: number, hargaSatuan: number): number {
  if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(hargaSatuan) || hargaSatuan < 0) {
    throw new Error("Kuantitas dan harga satuan harus berupa angka >= 0.");
  }
  return Math.round(qty * hargaSatuan);
}

/**
 * Mem-parse angka ribuan format Indonesia (mis. "1.250.000", "Rp 15.500", "2,5") secara akurat.
 */
export function parseAngkaIndonesia(raw: string | number): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw)) throw new Error("Angka tidak valid.");
    return raw;
  }
  const bersih = String(raw || "")
    .replace(/rp\.?/gi, "")
    .replace(/\s+/g, "")
    .trim();
  if (!bersih) throw new Error("Angka tidak boleh kosong.");

  // Jika ada titik sebagai pemisah ribuan (pola .ddd) dan opsional koma desimal
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(bersih)) {
    const normalized = bersih.replace(/\./g, "").replace(",", ".");
    return Number(normalized);
  }
  // Jika memakai koma desimal tanpa pemisah ribuan (mis. "2,5")
  if (/^\d+,\d+$/.test(bersih)) {
    return Number(bersih.replace(",", "."));
  }
  // Angka standar ASCII (mis. "15000" atau "2.5")
  if (/^\d+(\.\d+)?$/.test(bersih)) {
    return Number(bersih);
  }
  throw new Error(`Format angka tidak dikenali: "${raw}"`);
}

// ===== Skema Validasi Zod untuk 7 Tabel Induk =====

export const entitasSchema = z.object({
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(KODE_ENTITAS_RE, "Kode entitas harus huruf kapital/angka/tanda hubung (contoh: YYS, KOP, PTN-TL)"),
  nama: z.string().trim().min(2, "Nama entitas minimal 2 karakter"),
  bukuSendiri: z.boolean().default(true),
  catatan: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const dapurIndukSchema = z.object({
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(KODE_DAPUR_RE, "Kode dapur harus 2–10 karakter kapital/angka (contoh: MKS, CPK2, CPJ2, WGS)"),
  entitasKode: z.string().trim().toUpperCase().regex(KODE_ENTITAS_RE, "Kode entitas tidak valid").default("YYS"),
  namaResmi: z.string().trim().min(3, "Nama resmi dapur minimal 3 karakter"),
  aliasNamaLama: z.string().trim().max(200).optional().nullable(),
  kodeBgn: z.string().trim().max(30).optional().nullable(),
  status: z.enum(["AKTIF", "BERHENTI_SEMENTARA", "NONAKTIF"]).default("AKTIF"),
  sppgId: z.string().trim().optional().nullable(),
});

export const periodeSchema = z
  .object({
    kode: z
      .string()
      .trim()
      .regex(KODE_PERIODE_RE, "Kode periode harus berformat TAHUN-NOMOR, misalnya 2026-31"),
    tanggalMulai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal mulai harus YYYY-MM-DD"),
    tanggalSelesai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal selesai harus YYYY-MM-DD"),
    hariLayanan: z.number().int().min(1).max(31).default(10),
    catatan: z.string().trim().max(300).optional().nullable(),
    isActive: z.boolean().optional(),
  })
  .refine((d) => d.tanggalSelesai >= d.tanggalMulai, {
    message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai",
    path: ["tanggalSelesai"],
  });

export const titikLayananSchema = z
  .object({
    kodeTitik: z
      .string()
      .trim()
      .toUpperCase()
      .regex(KODE_TITIK_RE, "Kode titik harus berformat DAPUR-S## atau DAPUR-P##, misalnya MKS-S07"),
    dapurKode: z.string().trim().toUpperCase().regex(KODE_DAPUR_RE, "Kode dapur tidak valid"),
    namaTitik: z.string().trim().min(2, "Nama titik layanan wajib diisi"),
    jenjang: z.enum(["PAUD_KB_TK", "SD", "SMP", "SMA_SMK", "TIGA_B"]),
    pmSps: z.number().int().min(0, "pm_sps tidak boleh negatif"),
    spsVersi: z.string().trim().min(1, "Versi SPS wajib diisi (misalnya SPS 3)"),
    berlakuMulai: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Tanggal berlaku_mulai harus YYYY-MM-DD"),
    isActive: z.boolean().optional(),
  })
  .refine((d) => d.kodeTitik.startsWith(`${d.dapurKode}-`), {
    message: "Awalan kode_titik harus cocok dengan kode dapur (contoh: MKS-S01 untuk dapur MKS)",
    path: ["kodeTitik"],
  });

export const pemasokSchema = z.object({
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(KODE_PEMASOK_RE, "Kode pemasok harus berformat SUP-001 dst."),
  nama: z.string().trim().min(2, "Nama pemasok wajib diisi"),
  jenis: z.enum(["KOPERASI", "USAHA_UMUM", "UMKM_LOKAL", "POKTAN"]),
  pihakBerelasi: z.boolean().default(false),
  komoditas: z.array(z.string().trim().toUpperCase().regex(KODE_BAHAN_RE)).default([]),
  dapurDilayani: z.array(z.string().trim().toUpperCase().regex(KODE_DAPUR_RE)).default([]),
  catatan: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const konversiSatuanSchema = z.object({
  satuanPemasok: z.string().trim().min(1, "Satuan pemasok wajib diisi"),
  faktorKeSatuanBaku: z.number().positive("Faktor konversi harus > 0"),
  catatan: z.string().trim().max(200).optional().nullable(),
});

export const bahanIndukSchema = z.object({
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(KODE_BAHAN_RE, "Kode bahan harus 3–6 huruf kapital (contoh: BRS, SYR, TLR)"),
  kelompok: z.string().trim().min(2, "Nama kelompok bahan wajib diisi"),
  satuanBaku: z.string().trim().min(1, "Satuan baku wajib diisi"),
  keterangan: z.string().trim().max(300).optional().nullable(),
  isActive: z.boolean().optional(),
  konversiSatuan: z.array(konversiSatuanSchema).optional(),
});

export const posBiayaSchema = z.object({
  kode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(KODE_POS_BIAYA_RE, "Kode pos biaya tidak valid (contoh: BB, OP-GAS, SDM-REL)"),
  nama: z.string().trim().min(2, "Nama pos biaya wajib diisi"),
  kelompokPos: z.enum([
    "BB",
    "OP-GAS",
    "OP-BBM",
    "OP-UTL",
    "OP-LAIN",
    "SDM-REL",
    "SDM-PIC",
    "SDM-BPJS",
    "FAS-SEWA",
  ]),
  lpdhSheet: z.enum(["B_BahanBaku", "C_Operasional", "C1_Relawan", "D_Insentif"]),
  lpdhBaris: z.number().int().min(1).max(100).optional().nullable(),
  isActive: z.boolean().optional(),
});

export const JENJANG_LABELS: Record<string, string> = {
  PAUD_KB_TK: "PAUD/KB/TK",
  SD: "SD",
  SMP: "SMP",
  SMA_SMK: "SMA/SMK",
  TIGA_B: "3B (Bumil, Busui, Balita)",
};

export const STATUS_DAPUR_LABELS: Record<string, string> = {
  AKTIF: "Aktif",
  BERHENTI_SEMENTARA: "Berhenti Sementara",
  NONAKTIF: "Nonaktif",
};

export const JENIS_PEMASOK_LABELS: Record<string, string> = {
  KOPERASI: "Koperasi",
  USAHA_UMUM: "Usaha Umum",
  UMKM_LOKAL: "UMKM Lokal",
  POKTAN: "Poktan",
};
