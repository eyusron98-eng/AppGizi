import crypto from "node:crypto";
import type { SessionUser } from "./auth";

// ============================================================================
// Generator Berita Acara dari Tabel Nota per Periode (Tahap 4 — Pilihan B)
// Aturan dasar: Berita Acara dihasilkan langsung dari data Nota, bukan diketik ulang.
// ============================================================================

export interface NotaForBeritaAcara {
  id: string;
  noNota: string;
  tglBelanja: Date | string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  total: number;
  jenis: "RUTIN" | "TAMBAHAN";
  status: "DRAF" | "FINAL" | "KOREKSI";
  isTelat: boolean;
  koreksiDariNoNota: string | null;
  alasanKoreksi: string | null;
  pemasok: { kode: string; nama: string; pihakBerelasi: boolean };
  posBiaya: { kode: string; nama: string; kelompokPos: string; lpdhSheet: string };
}

export interface BeritaAcaraSummary {
  dapurKode: string;
  periodeKode: string;
  jumlahNota: number;
  jumlahDraf: number;
  jumlahFinal: number;
  jumlahKoreksi: number;
  jumlahTelat: number;
  totalNominal: number;
  ringkasanPos: { kode: string; nama: string; jumlahNota: number; total: number }[];
  ringkasanPemasok: { kode: string; nama: string; pihakBerelasi: boolean; jumlahNota: number; total: number }[];
  baris: {
    no: number;
    noNota: string;
    tglBelanja: string;
    pemasok: string;
    posBiaya: string;
    uraian: string;
    qty: number;
    satuan: string;
    hargaSatuan: number;
    total: number;
    status: string;
    koreksiDariNoNota: string | null;
  }[];
  kodeVerifikasi: string;
}

export function canGenerateBeritaAcara(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  if (!user) return false;
  return user.role === "ADMIN_PUSAT" || user.role === "AKUNTAN_SPPG" || user.role === "KEPALA_SPPG";
}

export function canApproveBeritaAcara(user: Pick<SessionUser, "role"> | null | undefined): boolean {
  if (!user) return false;
  return user.role === "ADMIN_PUSAT" || user.role === "KEPALA_SPPG";
}

/**
 * Menghasilkan kode verifikasi SHA-256 deterministik (XXXX-XXXX-XXXX) atas seluruh baris nota.
 * Bila ada satu nota berubah/ditambah/dikoreksi, kode verifikasi otomatis ikut berubah.
 */
export function computeBeritaAcaraVerificationCode(
  dapurKode: string,
  periodeKode: string,
  notaList: Pick<NotaForBeritaAcara, "id" | "noNota" | "total" | "status">[]
): string {
  const sorted = [...notaList].sort((a, b) => a.noNota.localeCompare(b.noNota));
  const canonical = [
    dapurKode.trim().toUpperCase(),
    periodeKode.trim().toUpperCase(),
    ...sorted.map((n) => `${n.id}~${n.noNota}~${n.total}~${n.status}`),
  ].join("|");
  const hex = crypto.createHash("sha256").update(canonical, "utf8").digest("hex").toUpperCase();
  return `${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

/**
 * Menyusun data Berita Acara secara deterministik langsung dari baris Nota pada dapur & periode.
 */
export function buildBeritaAcaraFromNotas(
  dapurKode: string,
  periodeKode: string,
  notaList: NotaForBeritaAcara[]
): BeritaAcaraSummary {
  const sorted = [...notaList].sort((a, b) => {
    const tA = typeof a.tglBelanja === "string" ? a.tglBelanja : a.tglBelanja.toISOString();
    const tB = typeof b.tglBelanja === "string" ? b.tglBelanja : b.tglBelanja.toISOString();
    return tA.localeCompare(tB) || a.noNota.localeCompare(b.noNota);
  });

  const posMap = new Map<string, { kode: string; nama: string; jumlahNota: number; total: number }>();
  const supMap = new Map<
    string,
    { kode: string; nama: string; pihakBerelasi: boolean; jumlahNota: number; total: number }
  >();

  let totalNominal = 0;
  let jumlahDraf = 0;
  let jumlahFinal = 0;
  let jumlahKoreksi = 0;
  let jumlahTelat = 0;

  const baris = sorted.map((n, idx) => {
    totalNominal += n.total;
    if (n.status === "DRAF") jumlahDraf++;
    else if (n.status === "FINAL") jumlahFinal++;
    else if (n.status === "KOREKSI") jumlahKoreksi++;
    if (n.isTelat) jumlahTelat++;

    const posEntry = posMap.get(n.posBiaya.kode) || {
      kode: n.posBiaya.kode,
      nama: n.posBiaya.nama,
      jumlahNota: 0,
      total: 0,
    };
    posEntry.jumlahNota += 1;
    posEntry.total += n.total;
    posMap.set(n.posBiaya.kode, posEntry);

    const supEntry = supMap.get(n.pemasok.kode) || {
      kode: n.pemasok.kode,
      nama: n.pemasok.nama,
      pihakBerelasi: n.pemasok.pihakBerelasi,
      jumlahNota: 0,
      total: 0,
    };
    supEntry.jumlahNota += 1;
    supEntry.total += n.total;
    supMap.set(n.pemasok.kode, supEntry);

    return {
      no: idx + 1,
      noNota: n.noNota,
      tglBelanja: (typeof n.tglBelanja === "string" ? n.tglBelanja : n.tglBelanja.toISOString()).slice(0, 10),
      pemasok: `${n.pemasok.kode} — ${n.pemasok.nama}`,
      posBiaya: `${n.posBiaya.kode} — ${n.posBiaya.nama}`,
      uraian: n.uraian,
      qty: n.qty,
      satuan: n.satuan,
      hargaSatuan: n.hargaSatuan,
      total: n.total,
      status: n.status,
      koreksiDariNoNota: n.koreksiDariNoNota,
    };
  });

  const kodeVerifikasi = computeBeritaAcaraVerificationCode(dapurKode, periodeKode, sorted);

  return {
    dapurKode: dapurKode.trim().toUpperCase(),
    periodeKode: periodeKode.trim().toUpperCase(),
    jumlahNota: sorted.length,
    jumlahDraf,
    jumlahFinal,
    jumlahKoreksi,
    jumlahTelat,
    totalNominal,
    ringkasanPos: Array.from(posMap.values()).sort((a, b) => a.kode.localeCompare(b.kode)),
    ringkasanPemasok: Array.from(supMap.values()).sort((a, b) => a.kode.localeCompare(b.kode)),
    baris,
    kodeVerifikasi,
  };
}
