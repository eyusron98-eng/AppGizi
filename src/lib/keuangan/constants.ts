import crypto from "node:crypto";

export const JENIS_KATEGORI: Record<string, string[]> = {
  "Bahan Baku": ["Semua Kategori"],
  Operasional: [
    "Gaji/honor relawan pekerja SPPG",
    "Insentif Guru/PIC Sekolah",
    "Insentif Kader Posyandu",
    "Asuransi kecelakaan kerja (BPJS) relawan",
    "Sewa Kendaraan",
    "Listrik",
    "Air Galon Masak",
    "Air Bersih (Sumur)",
    "BBM Operasional Kendaraan",
    "Pulsa",
    "Internet/Telepon",
    "Gas",
    "ATK",
    "Alat Kebersihan",
    "Air Minum",
    "APD",
    "Barang Habis Pakai",
    "Sampah",
    "Jasa General Cleaning",
    "Kecelakaan/Musibah/Duka",
    "Konsumsi Tamu",
    "Biaya Rapat Koordinasi",
    "Perlengkapan Dapur",
    "Survey Lapangan",
    "Survey Pasar",
    "Biaya Admin Bank",
    "Lain-lain",
  ],
  "Fasilitas SPPG": ["Sewa Gedung"],
};

export const KATEGORI_LAMA: Record<string, string[]> = {};
export const SUB_BHP = ["ATK", "Alat Kebersihan", "APD", "Lain-lain"];
export const KATEGORI_OPS_REALISASI_SAMA = [
  "Gaji/honor relawan pekerja SPPG",
  "Insentif Guru/PIC Sekolah",
  "Insentif Kader Posyandu",
];
export const KATEGORI_BAHAN = [
  "Karbohidrat",
  "Protein hewani",
  "Protein nabati",
  "Sayuran",
  "Buah",
  "Susu",
  "Minyak dan bumbu",
  "Lainnya",
];
export const KATEGORI_KUITANSI = [
  "Insentif Guru/PIC Sekolah",
  "Insentif Kader Posyandu",
  "Sewa Kendaraan",
];

export const ROLE_PENYETUJU = ["yayasan", "pic", "admin"];
export const PERAN_SEBAGAI = ["akuntan", "pic", "aslap", "yayasan", "asisten"];
export const AWALAN_CATATAN_AKUNTAN = "Catatan akuntan: ";
export const BIAYA_ADMIN_PREFIX = "ADMIN:";
export const BIAYA_ADMIN_MAX = 50000;
export const BIAYA_TRANSFER_ANTARBANK = 6500;
export const PW_MIN = 6;
export const TTD_MAX_BYTES = 300 * 1024;
export const NAMA_YAYASAN = "Yayasan Insan Sinergi Cendikia";
export const PAGU_OPS_PER_PM = 3000;
export const LOGO_KEY = "LOGO_KOP";
export const RELAWAN_TETAP = "DAFTAR:";

export const LPDH_FIELDS = [
  "id_sppg",
  "desa",
  "kecamatan",
  "kabupaten",
  "provinsi",
  "yayasan",
  "no_va",
  "bank",
  "pengawas_nama",
  "pengawas_nik",
  "kepala_nama",
  "kepala_nip",
  "wakil_nama",
  "wakil_nik",
  "bast_folder",
] as const;

export const LPDH_KELOMPOK = [
  "KS-01",
  "KS-02",
  "KS-03",
  "KS-04",
  "KS-05",
  "KS-06",
  "KS-07",
  "KS-08",
  "KS-09",
  "PTK",
];

export const LPDH_ALASAN = [
  "Kualitas tidak layak/tidak standar",
  "Kemasan rusak/tumpah",
  "PM tidak hadir",
  "Libur/kegiatan mendadak",
  "Keterlambatan pengiriman",
  "Kelebihan kirim/dikembalikan",
  "Lainnya",
];

export const LPDH_SYARAT = ["kontaminasi", "fatal", "suspend", "verifikasi", "sipgn"];
export const LPDH_RASIO = [10, 3, 2];
export const LPDH_KOMP = ["Bahan Baku", "Operasional", "Insentif"];

export const JENIS_PENERIMA: Record<string, string> = {
  RELAWAN: "Relawan",
  PIC_SEKOLAH: "PIC Sekolah",
  KADER: "Kader Posyandu",
};

export const JENIS_KW_FILE = ["RELAWAN", "PIC_SEKOLAH", "KADER", "INSENTIF"];
export const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];

export const TX_FIELDS_ALL = [
  "tanggal",
  "no_bukti",
  "jenis",
  "kategori",
  "uraian",
  "sumber",
  "riil",
  "unriil",
  "bukti_url",
] as const;

// ── Date / Time helpers (Asia/Jakarta = GMT+7) ────────────────

function jakartaParts(date = new Date()) {
  const d = new Date(date.getTime() + 7 * 3600 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  return { y, m, day, hh, mm, ss };
}

export function nowStamp(): string {
  const { y, m, day, hh, mm, ss } = jakartaParts();
  return `${y}${m}${day}${hh}${mm}${ss}`;
}

export function nowTimestamp(): string {
  const { y, m, day, hh, mm, ss } = jakartaParts();
  return `${y}-${m}-${day}T${hh}:${mm}:${ss}`;
}

export function todayStr(): string {
  const { y, m, day } = jakartaParts();
  return `${y}-${m}-${day}`;
}

export function idUnik(awalan: string): string {
  return `${awalan}${nowStamp()}-${crypto.randomUUID().replace(/-/g, "").substring(0, 8)}`;
}

export function rupiah(n: number): string {
  return "Rp " + new Intl.NumberFormat("id-ID").format(Math.round(n || 0));
}

export function butuhRencanaRealisasi(jenis: string, kategori: string): boolean {
  return jenis === "Operasional" && !KATEGORI_OPS_REALISASI_SAMA.includes(kategori);
}

export function kategoriSah(jenis: string, kat: string, katLama?: string): boolean {
  const daftar = JENIS_KATEGORI[jenis];
  return (
    !!daftar &&
    (daftar.includes(kat) || (kat === katLama && (KATEGORI_LAMA[jenis] || []).includes(kat)))
  );
}

export function pakaiKuitansi(it: { jenis: string; kategori: string }): boolean {
  return (
    it.jenis === "Fasilitas SPPG" ||
    (it.jenis === "Operasional" && KATEGORI_KUITANSI.includes(it.kategori))
  );
}

export function isHonorRelawan(t: { jenis?: string; kategori?: string } | null | undefined): boolean {
  return !!t && t.jenis === "Operasional" && /^gaji\/honor relawan/i.test(String(t.kategori || ""));
}

export function isFeeLink(l: string | null | undefined): boolean {
  return String(l || "").startsWith(BIAYA_ADMIN_PREFIX);
}

export function isLinkedTx(t: { pengajuan_item_id?: string | null }): boolean {
  const l = String(t.pengajuan_item_id || "");
  return !!l && !l.startsWith("DARURAT");
}

export function normNB(v: unknown): string {
  return String(v == null ? "" : v).toUpperCase().replace(/\s+/g, "");
}

export function normRek(v: unknown): string {
  return String(v == null ? "" : v).replace(/\D/g, "").replace(/^0+/, "");
}

export function selisihHari(a: string, b: string): number {
  return Math.round((new Date(a + "T00:00:00Z").getTime() - new Date(b + "T00:00:00Z").getTime()) / 864e5);
}

export function nilaiLPDH(t: { unriil?: number; riil?: number }): number {
  return Number(t.unriil) > 0 ? Number(t.unriil) : Number(t.riil) || 0;
}

export function lpdhKompIdx(jenis: string): number {
  return jenis === "Bahan Baku" ? 0 : jenis === "Fasilitas SPPG" ? 2 : 1;
}

export function bagiRupiah(total: number, bobot: number[]): number[] {
  const sum = bobot.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return [total, 0, 0];
  const r = bobot.map((b) => Math.floor((total * b) / sum));
  let iMax = 0;
  bobot.forEach((b, i) => {
    if (b > bobot[iMax]) iMax = i;
  });
  r[iMax] += total - r.reduce((a, b) => a + b, 0);
  return r;
}

export function kodeBank(b: unknown): string {
  const s = String(b || "").toUpperCase();
  if (/\bBSI\b|SYARIAH INDONESIA/.test(s)) return "BSI";
  if (/\bBRI\b|RAKYAT INDONESIA/.test(s)) return "BRI";
  if (/\bBNI\b|NEGARA INDONESIA/.test(s)) return "BNI";
  if (/MANDIRI/.test(s)) return "MANDIRI";
  if (/\bBCA\b|CENTRAL ASIA/.test(s)) return "BCA";
  if (/\bBTN\b|TABUNGAN NEGARA/.test(s)) return "BTN";
  return s.trim();
}

export function feeTransfer(bankPenerima: unknown, bankVA: unknown): number {
  const a = kodeBank(bankPenerima);
  const b = kodeBank(bankVA);
  if (!b) return 0;
  return a && a === b ? 0 : BIAYA_TRANSFER_ANTARBANK;
}

export function parseFee(v: unknown): number {
  if (v === undefined || v === null || v === "" || v === false || v === "false" || Number(v) === 0) {
    return 0;
  }
  const n = Math.round(Number(v));
  if (!(n > 0) || n > BIAYA_ADMIN_MAX) return -1;
  return n;
}

export function bacaJson<T = unknown>(v: unknown): T | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string") return v as T;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

export interface RincianBahanItem {
  nama: string;
  kategori: string;
  volume: number;
  satuan: string;
  harga: number;
}

export function bacaRincian(v: unknown): RincianBahanItem[] {
  if (!v) return [];
  try {
    const a = typeof v === "string" ? JSON.parse(v) : v;
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

export function cekRincian(raw: unknown, nominal: number): { value?: string; error?: string } {
  let a: unknown = raw;
  if (typeof a === "string") {
    try {
      a = JSON.parse(a);
    } catch {
      return { error: "Format rincian bahan tidak valid" };
    }
  }
  if (!Array.isArray(a) || !a.length) {
    return { error: "Rincian bahan wajib diisi (nama, kategori, volume, satuan, harga satuan)" };
  }
  if (a.length > 40) return { error: "Rincian bahan maksimal 40 baris" };
  const bersih: RincianBahanItem[] = [];
  let total = 0;
  for (let i = 0; i < a.length; i++) {
    const x = (a[i] || {}) as Record<string, unknown>;
    const n = i + 1;
    const r: RincianBahanItem = {
      nama: String(x.nama || "").trim(),
      kategori: String(x.kategori || ""),
      volume: Number(x.volume),
      satuan: String(x.satuan || "").trim(),
      harga: Number(x.harga),
    };
    if (!r.nama) return { error: `Rincian ${n}: nama bahan wajib` };
    if (!KATEGORI_BAHAN.includes(r.kategori)) return { error: `Rincian ${n}: kategori bahan tidak valid` };
    if (!(r.volume > 0)) return { error: `Rincian ${n}: volume harus lebih dari 0` };
    if (!r.satuan) return { error: `Rincian ${n}: satuan wajib` };
    if (!(r.harga > 0)) return { error: `Rincian ${n}: harga satuan harus lebih dari 0` };
    total += r.volume * r.harga;
    bersih.push(r);
  }
  if (Math.abs(Math.round(total) - Number(nominal)) > 1) {
    return {
      error: `Jumlah rincian bahan (${rupiah(total)}) harus sama dengan nominal (${rupiah(nominal)})`,
    };
  }
  return { value: JSON.stringify(bersih) };
}

export function cekNotaUrl(u: unknown): string | null {
  const s = String(u || "").trim();
  return !s || /^https:\/\//.test(s) || /^\/api\/keuangan\/file\//.test(s) ? s : null;
}

export function catatanAkuntanDari(c: unknown): string {
  const s = String(c || "");
  const i = s.indexOf(AWALAN_CATATAN_AKUNTAN);
  return i < 0 ? "" : s.substring(i + AWALAN_CATATAN_AKUNTAN.length).trim();
}

export function catatanPengaju(v: unknown): string {
  const t = String(v || "").replace(/\s+/g, " ").trim().substring(0, 400);
  return t ? AWALAN_CATATAN_AKUNTAN + t : "";
}

export function terbilang(n: number): string {
  const abs = Math.floor(Math.abs(Number(n) || 0));
  const s = [
    "",
    "satu",
    "dua",
    "tiga",
    "empat",
    "lima",
    "enam",
    "tujuh",
    "delapan",
    "sembilan",
    "sepuluh",
    "sebelas",
  ];
  function t(x: number): string {
    if (x < 12) return s[x];
    if (x < 20) return t(x - 10) + " belas";
    if (x < 100) return t(Math.floor(x / 10)) + " puluh" + (x % 10 ? " " + t(x % 10) : "");
    if (x < 200) return "seratus" + (x > 100 ? " " + t(x - 100) : "");
    if (x < 1000) return t(Math.floor(x / 100)) + " ratus" + (x % 100 ? " " + t(x % 100) : "");
    if (x < 2000) return "seribu" + (x > 1000 ? " " + t(x - 1000) : "");
    if (x < 1e6) return t(Math.floor(x / 1000)) + " ribu" + (x % 1000 ? " " + t(x % 1000) : "");
    if (x < 1e9) return t(Math.floor(x / 1e6)) + " juta" + (x % 1e6 ? " " + t(x % 1e6) : "");
    if (x < 1e12) return t(Math.floor(x / 1e9)) + " miliar" + (x % 1e9 ? " " + t(x % 1e9) : "");
    return t(Math.floor(x / 1e12)) + " triliun" + (x % 1e12 ? " " + t(x % 1e12) : "");
  }
  const h = abs === 0 ? "nol" : t(abs);
  return (h.charAt(0).toUpperCase() + h.slice(1) + " rupiah").replace(/\s+/g, " ");
}

export function escHtml(v: unknown): string {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function imgTtd(u: unknown): string {
  return /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(u || ""))
    ? `<img src="${u}" style="max-height:64px;max-width:200px"/>`
    : "";
}

export function nomorRelawan(seq: number, kode: string, tanggal: string): string {
  const b = Number(tanggal.substring(5, 7));
  return `${seq < 1000 ? ("00" + seq).slice(-3) : String(seq)}/TTUR/SPPG-${kode || "X"}/${ROMAWI[b - 1]}/${tanggal.substring(0, 4)}`;
}

export function nomorBasti(seq: number, kode: string, tanggal: string): string {
  const b = Number(tanggal.substring(5, 7));
  return `${String(seq).padStart(2, "0")}/BASTI/SPPG-${kode || "X"}/${ROMAWI[b - 1]}/${tanggal.substring(0, 4)}`;
}

export function sha256HexUpper(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex").toUpperCase();
}
