import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import type { FinActor, FinParams, FinResult } from "./context";
import { findActiveDapurUser, kunciRuangNomor, listDapurRows, logFinActivity, ruangDapur } from "./context";
import {
  BIAYA_ADMIN_PREFIX,
  JENIS_KATEGORI,
  LPDH_ALASAN,
  LPDH_FIELDS,
  LPDH_KELOMPOK,
  LPDH_KOMP,
  LPDH_RASIO,
  LPDH_SYARAT,
  PAGU_OPS_PER_PM,
  RELAWAN_TETAP,
  bacaJson,
  bagiRupiah,
  butuhRencanaRealisasi,
  catatanAkuntanDari,
  cekNotaUrl,
  idUnik,
  isFeeLink,
  isHonorRelawan,
  lpdhKompIdx,
  nilaiLPDH,
  nowTimestamp,
  parseFee,
  rupiah,
} from "./constants";
import { driveFileIdDari, getExistingAssetKeys, lupakanAsetMemori } from "./drive";
import { ikatBerkasUnggahanSendiri } from "./berkas-ikat";
import { mapPengajuanItem, mapPeriode, mapTx, type PeriodeDto, type TxDto } from "./periode";

export function lpdhDapur(me: FinActor, dapur?: unknown): string | null {
  if (me.role === "akuntan" || me.role === "pic" || me.role === "aslap") return me.dapur || null;
  if (me.role === "admin" || me.role === "yayasan") return String(dapur || "") || null;
  return null;
}

export function bisaIsiLPDH(me: FinActor): boolean {
  return ["admin", "akuntan", "pic"].includes(me.role);
}

export function bisaCatatLapangan(me: FinActor): boolean {
  return ["admin", "akuntan", "pic", "aslap"].includes(me.role);
}

/**
 * Aslap mencatat kehadiran, tapi tidak boleh melihat upah per orang (review ketiga,
 * lpdh.ts:985 dan dispatch.ts:247). Nama, tugas, hari dan kehadiran tetap dikirim.
 */
function samarkanUpah<T extends { upah?: unknown }>(me: FinActor, rows: T[]): T[] {
  return me.role === "aslap" ? rows.map((r) => ({ ...r, upah: null })) : rows;
}

function bisaKelengkapan(me: FinActor): boolean {
  return me.role === "admin" || me.role === "akuntan";
}

function rencanaDapur(me: FinActor, dapur?: unknown): string | null {
  if (me.role === "akuntan" || me.role === "pic") return me.dapur || null;
  if (me.role === "admin" || me.role === "yayasan") return String(dapur || "") || null;
  return null;
}

export function mapIdentitas(row: {
  idSppg: string;
  desa: string;
  kecamatan: string;
  kabupaten: string;
  provinsi: string;
  yayasan: string;
  noVa: string;
  bank: string;
  pengawasNama: string;
  pengawasNik: string;
  kepalaNama: string;
  kepalaNip: string;
  wakilNama: string;
  wakilNik: string;
  bastFolder: string;
} | null) {
  if (!row) return {};
  return {
    id_sppg: row.idSppg,
    desa: row.desa,
    kecamatan: row.kecamatan,
    kabupaten: row.kabupaten,
    provinsi: row.provinsi,
    yayasan: row.yayasan,
    no_va: row.noVa,
    bank: row.bank,
    pengawas_nama: row.pengawasNama,
    pengawas_nik: row.pengawasNik,
    kepala_nama: row.kepalaNama,
    kepala_nip: row.kepalaNip,
    wakil_nama: row.wakilNama,
    wakil_nik: row.wakilNik,
    bast_folder: row.bastFolder,
  };
}

// ── Identitas LPDH ────────────────────────────────────────────

export async function getIdentitasLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };
  const row = await prisma.finIdentitasLPDH.findUnique({ where: { dapurId } });
  return { ok: true, data: mapIdentitas(row) };
}

export async function saveIdentitasLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya admin, akuntan, atau PIC" };
  const dapurId = lpdhDapur(me, p.dapur);
  const dapurs = await listDapurRows();
  if (!dapurId || !dapurs.some((x) => x.id === dapurId)) {
    return { ok: false, error: "Pilih dapur" };
  }
  const v: Record<string, string> = {};
  for (const f of LPDH_FIELDS) v[f] = String(p[f] == null ? "" : p[f]).trim();
  const cekAngka = (val: string, n: number, label: string) =>
    !val || new RegExp(`^\\d{${n}}$`).test(val) ? null : `${label} harus ${n} digit angka`;
  if (v.bast_folder && !/^https:\/\//.test(v.bast_folder)) {
    return { ok: false, error: "Link folder BAST harus diawali https://" };
  }
  const err =
    cekAngka(v.pengawas_nik, 16, "NIK Pengawas Keuangan") ||
    cekAngka(v.kepala_nip, 18, "NIP Kepala SPPG") ||
    cekAngka(v.wakil_nik, 16, "NIK Perwakilan Yayasan");
  if (err) return { ok: false, error: err };

  const data = {
    idSppg: v.id_sppg,
    desa: v.desa,
    kecamatan: v.kecamatan,
    kabupaten: v.kabupaten,
    provinsi: v.provinsi,
    yayasan: v.yayasan,
    noVa: v.no_va,
    bank: v.bank,
    pengawasNama: v.pengawas_nama,
    pengawasNik: v.pengawas_nik,
    kepalaNama: v.kepala_nama,
    kepalaNip: v.kepala_nip,
    wakilNama: v.wakil_nama,
    wakilNik: v.wakil_nik,
    bastFolder: v.bast_folder,
    updatedAt: nowTimestamp(),
    updatedBy: me.id,
  };
  await prisma.finIdentitasLPDH.upsert({
    where: { dapurId },
    update: data,
    create: { dapurId, ...data },
  });
  await logFinActivity(me.id, "saveIdentitasLPDH", dapurId);
  return { ok: true };
}

// ── LPDH Harian (PM / POP / Produksi / Syarat) ────────────────

async function pmRencanaTanggalDb(dapurId: string, tgl: string) {
  const per = await prisma.finPeriode.findFirst({
    where: { dapurId, tanggalMulai: { lte: tgl }, tanggalAkhir: { gte: tgl } },
  });
  if (!per) return { pm: null as number | null, libur: false };
  const r = await prisma.finRencanaOps.findUnique({
    where: { dapurId_periodeId: { dapurId, periodeId: per.id } },
  });
  const d = bacaJson<{ hari?: Record<string, { pm?: number; libur?: boolean }> }>(r?.dataJson) || {};
  const h = (d.hari || {})[tgl] || {};
  const dow = new Date(tgl + "T00:00:00Z").getUTCDay();
  const libur = h.libur !== undefined ? !!h.libur : dow === 0 || dow === 6;
  return {
    pm: libur ? 0 : h.pm && h.pm > 0 ? Number(h.pm) : per.penerima || 0,
    libur,
  };
}

export async function getHarianLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  const tgl = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }

  const [tepat, sebelum, pmR] = await Promise.all([
    prisma.finLPDHHarian.findUnique({ where: { dapurId_tanggal: { dapurId, tanggal: tgl } } }),
    prisma.finLPDHHarian.findFirst({
      where: { dapurId, tanggal: { lt: tgl } },
      orderBy: { tanggal: "desc" },
    }),
    pmRencanaTanggalDb(dapurId, tgl),
  ]);

  if (tepat) {
    return {
      ok: true,
      data: {
        data: bacaJson(tepat.dataJson),
        sumber: "tersimpan",
        pmRencana: pmR.pm,
        liburRencana: pmR.libur,
      },
    };
  }
  if (sebelum) {
    const salin = bacaJson<{ pm?: { bast?: string; link?: string }[] }>(sebelum.dataJson);
    if (salin) {
      (salin.pm || []).forEach((r) => {
        r.bast = "";
        r.link = "";
      });
      return {
        ok: true,
        data: {
          data: salin,
          sumber: `disalin dari ${sebelum.tanggal}`,
          pmRencana: pmR.pm,
          liburRencana: pmR.libur,
        },
      };
    }
  }
  return {
    ok: true,
    data: { data: null, sumber: "baru", pmRencana: pmR.pm, liburRencana: pmR.libur },
  };
}

export async function saveHarianLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaCatatLapangan(me)) {
    return { ok: false, error: "Hanya PIC, aslap, akuntan, atau admin" };
  }
  const dapurId = lpdhDapur(me, p.dapur);
  const tgl = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }

  const d = bacaJson<Record<string, unknown>>(p.data);
  if (!d) return { ok: false, error: "Format data harian tidak valid" };

  const bulat = (v: unknown) => {
    const n = Number(v);
    return v === "" || v == null ? 0 : Number.isInteger(n) && n >= 0 ? n : NaN;
  };
  const JENJANG_PM = ["B3_HAMIL", "B3_MENYUSUI", "PAUD", "SD", "SMP", "SMA", "SANTRI", "PTK"];
  const sekolahIn = Array.isArray(d.sekolah) ? d.sekolah : [];
  if (sekolahIn.length > 100) return { ok: false, error: "Maksimal 100 sekolah/penerima per hari" };

  const sekolahOut: Record<string, unknown>[] = [];
  for (let i = 0; i < sekolahIn.length; i++) {
    const x = (sekolahIn[i] || {}) as Record<string, unknown>;
    const o = {
      nama: String(x.nama || "").trim().substring(0, 80),
      jenjang: String(x.jenjang || ""),
      besar: bulat(x.besar),
      kecil: bulat(x.kecil),
      dikirim: x.dikirim !== false,
    };
    if (!o.nama) return { ok: false, error: `Sekolah baris ${i + 1}: nama wajib` };
    if (!JENJANG_PM.includes(o.jenjang)) return { ok: false, error: `${o.nama}: pilih jenjang/kelompok` };
    if (Number.isNaN(o.besar) || Number.isNaN(o.kecil)) {
      return { ok: false, error: `${o.nama}: porsi harus bilangan bulat ≥ 0` };
    }
    sekolahOut.push(o);
  }

  const pmMap: Record<string, Record<string, unknown>> = {};
  if (Array.isArray(d.pm)) {
    for (const r of d.pm as Record<string, unknown>[]) {
      if (r && r.kode) pmMap[String(r.kode)] = r;
    }
  }
  const pmOut: Record<string, unknown>[] = [];
  for (const k of LPDH_KELOMPOK) {
    const r = pmMap[k] || {};
    const o = {
      kode: k,
      target: bulat(r.target),
      distribusi: bulat(r.distribusi),
      diterima: bulat(r.diterima),
      tidak: bulat(r.tidak),
      alasan: String(r.alasan || ""),
      bnba: r.bnba === "Ya" ? "Ya" : r.bnba === "Tidak" ? "Tidak" : "",
      bast: String(r.bast || "").trim(),
      link: String(r.link || "").trim(),
    };
    if ([o.target, o.distribusi, o.diterima, o.tidak].some((x) => Number.isNaN(x))) {
      return { ok: false, error: `${k}: jumlah porsi harus bilangan bulat ≥ 0` };
    }
    if (o.alasan && !LPDH_ALASAN.includes(o.alasan)) {
      return { ok: false, error: `${k}: alasan tidak dikenal` };
    }
    if (o.link && !/^https:\/\//.test(o.link)) {
      return { ok: false, error: `${k}: link BAST harus diawali https://` };
    }
    pmOut.push(o);
  }

  const prodIn = (d.produksi || {}) as Record<string, unknown>;
  const produksi: Record<string, number> = {};
  for (const k of ["total", "organoleptik", "sampel", "tidak_terdistribusi", "buffer"]) {
    produksi[k] = bulat(prodIn[k]);
    if (Number.isNaN(produksi[k])) {
      return { ok: false, error: "Data produksi harus bilangan bulat ≥ 0" };
    }
  }

  const syIn = (d.syarat || {}) as Record<string, unknown>;
  const syarat: Record<string, string> = {};
  for (const k of LPDH_SYARAT) {
    const v = syIn[k];
    syarat[k] = v === "Ya" || v === "Tidak" ? v : "";
  }

  const clean = { pm: pmOut, produksi, syarat, sekolah: sekolahOut };
  await prisma.finLPDHHarian.upsert({
    where: { dapurId_tanggal: { dapurId, tanggal: tgl } },
    update: { dataJson: JSON.stringify(clean), updatedAt: nowTimestamp(), updatedBy: me.id },
    create: { dapurId, tanggal: tgl, dataJson: JSON.stringify(clean), updatedAt: nowTimestamp(), updatedBy: me.id },
  });
  await logFinActivity(me.id, "saveHarianLPDH", `${dapurId} ${tgl}`);
  return { ok: true };
}

// ── Relawan Bayar & Relawan Tetap ─────────────────────────────

interface RelawanRow {
  id?: string;
  nama: string;
  tugas: string;
  hari: number;
  upah: number;
  metode: string;
  hadir: boolean;
}

export async function getRelawanBayar(me: FinActor, p: FinParams): Promise<FinResult> {
  const tx = await prisma.finTransaksi.findUnique({ where: { id: String(p.transaksi_id || "") } });
  if (!tx || !isHonorRelawan(tx)) {
    return { ok: false, error: "Transaksi honor relawan tidak ditemukan" };
  }
  if (lpdhDapur(me, tx.dapurId) !== tx.dapurId) return { ok: false, error: "Bukan dapur Anda" };

  const saved = await prisma.finRelawanBayar.findUnique({ where: { transaksiId: tx.id } });
  if (saved) {
    const rows = (bacaJson<RelawanRow[]>(saved.dataJson) || []).map((r) => ({ ...r, hadir: r.hadir !== false }));
    return { ok: true, data: { rows: samarkanUpah(me, rows), sumber: "tersimpan", total: tx.riil } };
  }

  const kwHari = await prisma.finKwitansiHarian.findMany({
    where: { dapurId: tx.dapurId, tanggal: tx.tanggal, jenis: "RELAWAN" },
    orderBy: { seq: "asc" },
  });
  if (kwHari.length) {
    return {
      ok: true,
      data: {
        rows: samarkanUpah(me, kwHari.map((x) => ({
          nama: x.pengganti ? `${x.pengganti} (pengganti ${x.nama})` : x.nama,
          tugas: x.jabatan || "",
          hari: 1,
          upah: x.nominal || 0,
          metode: "Transfer",
          hadir: true,
        }))),
        sumber: "sinkron otomatis dari kehadiran Aslap",
        total: tx.riil,
      },
    };
  }

  const dp = await prisma.finDataPenerima.findMany({
    where: { dapurId: tx.dapurId, jenis: "RELAWAN" },
    orderBy: { nama: "asc" },
  });
  if (dp.length) {
    return {
      ok: true,
      data: {
        rows: samarkanUpah(me, dp.map((x) => ({
          id: x.id,
          nama: x.nama,
          tugas: x.jabatan,
          hari: 1,
          upah: x.nominal,
          metode: x.metode || "Transfer",
          hadir: x.aktif,
        }))),
        sumber: "disalin dari daftar relawan tetap",
        total: tx.riil,
      },
    };
  }

  const last = await prisma.finRelawanBayar.findFirst({
    where: { dapurId: tx.dapurId, NOT: { transaksiId: { startsWith: RELAWAN_TETAP } } },
    orderBy: { updatedAt: "desc" },
  });
  const lastRows = (bacaJson<RelawanRow[]>(last?.dataJson) || []).map((r) => ({
    ...r,
    hadir: true,
    hari: r.hari > 0 ? r.hari : 1,
  }));
  return {
    ok: true,
    data: {
      rows: samarkanUpah(me, lastRows),
      sumber: last ? "disalin dari daftar terakhir" : "baru",
      total: tx.riil,
    },
  };
}

export async function saveRelawanBayar(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const tx = await prisma.finTransaksi.findUnique({ where: { id: String(p.transaksi_id || "") } });
  if (!tx || !isHonorRelawan(tx)) {
    return { ok: false, error: "Transaksi honor relawan tidak ditemukan" };
  }
  if (lpdhDapur(me, tx.dapurId) !== tx.dapurId) return { ok: false, error: "Bukan dapur Anda" };

  const a = bacaJson<Record<string, unknown>[]>(p.rows);
  if (!Array.isArray(a) || !a.length) return { ok: false, error: "Daftar relawan kosong" };
  if (a.length > 200) return { ok: false, error: "Daftar relawan maksimal 200 orang" };

  const rows: RelawanRow[] = [];
  let total = 0;
  let nHadir = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] || {};
    const r: RelawanRow = {
      nama: String(x.nama || "").trim(),
      tugas: String(x.tugas || "").trim(),
      hari: Number(x.hari) || 0,
      upah: Number(x.upah) || 0,
      metode: x.metode === "Tunai" ? "Tunai" : "Transfer",
      hadir: x.hadir !== false && x.hadir !== "false",
    };
    if (!r.nama) return { ok: false, error: `Baris ${i + 1}: nama wajib` };
    if (r.hadir && (!(r.hari > 0) || !(r.upah > 0))) {
      return { ok: false, error: `Baris ${i + 1} (${r.nama}): hari kerja & upah harian wajib > 0` };
    }
    if (r.hadir) {
      total += r.hari * r.upah;
      nHadir++;
    }
    rows.push(r);
  }
  if (!nHadir) return { ok: false, error: "Belum ada relawan yang dicentang hadir" };
  if (nHadir > 60) {
    return { ok: false, error: "Maksimal 60 relawan dibayar per transaksi (kapasitas lembar C1 PPK)" };
  }
  if (Math.round(total) !== Math.round(tx.riil)) {
    return {
      ok: false,
      error: `Total daftar ${rupiah(total)} ≠ nilai transaksi ${rupiah(tx.riil)} (selisih ${rupiah(total - tx.riil)})`,
    };
  }

  await prisma.finRelawanBayar.upsert({
    where: { transaksiId: tx.id },
    update: { dataJson: JSON.stringify(rows), updatedAt: nowTimestamp(), updatedBy: me.id },
    create: {
      transaksiId: tx.id,
      dapurId: tx.dapurId,
      dataJson: JSON.stringify(rows),
      updatedAt: nowTimestamp(),
      updatedBy: me.id,
    },
  });
  await logFinActivity(me.id, "saveRelawanBayar", `${tx.id} (${rows.length} orang)`);
  return { ok: true };
}

/**
 * Versi daftar relawan tetap dapur: berubah setiap kali ada relawan ditambah, dihapus, atau
 * diubah. Simpanan dari daftar usang ditolak, supaya relawan yang baru ditambahkan orang
 * lain tidak ikut terhapus (review kelima, lpdh.ts:589).
 */
function versiRelawan(
  rows: { id: string; nama: string; jabatan: string; nominal: number; metode: string; aktif: boolean }[],
): string {
  const isi = rows
    .map((x) => [x.id, x.nama, x.jabatan, x.nominal, x.metode, x.aktif ? 1 : 0].join("\u0001"))
    .sort()
    .join("\u0002");
  return crypto.createHash("sha1").update(isi).digest("hex").substring(0, 16);
}

export async function getRelawanTetap(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };

  const dp = await prisma.finDataPenerima.findMany({
    where: { dapurId, jenis: "RELAWAN" },
    orderBy: { nama: "asc" },
  });
  // Versi dihitung dari upah, jadi peran yang upahnya disamarkan (aslap) tidak menerimanya:
  // hash pendek bisa ditebak ulang untuk menemukan nominal (review keenam, lpdh.ts:514).
  // Peran itu memang tidak bisa menyimpan daftar ini.
  const versiUntuk = (rows: Parameters<typeof versiRelawan>[0]) =>
    bisaIsiLPDH(me) ? versiRelawan(rows) : undefined;
  if (dp.length) {
    return {
      ok: true,
      data: {
        rows: samarkanUpah(me, dp.map((x) => ({
          id: x.id,
          nama: x.nama,
          tugas: x.jabatan,
          hari: 1,
          upah: x.nominal,
          metode: x.metode || "Transfer",
          hadir: x.aktif,
        }))),
        sumber: "tetap",
        versi: versiUntuk(dp),
      },
    };
  }
  const legacy = await prisma.finRelawanBayar.findUnique({
    where: { transaksiId: RELAWAN_TETAP + dapurId },
  });
  if (legacy) {
    return {
      ok: true,
      data: {
        rows: samarkanUpah(me, bacaJson<RelawanRow[]>(legacy.dataJson) || []),
        sumber: "tetap",
        versi: versiUntuk([]),
      },
    };
  }
  const last = await prisma.finRelawanBayar.findFirst({
    where: { dapurId, NOT: { transaksiId: { startsWith: RELAWAN_TETAP } } },
    orderBy: { updatedAt: "desc" },
  });
  return {
    ok: true,
    data: {
      rows: samarkanUpah(me, (bacaJson<RelawanRow[]>(last?.dataJson) || []).map((r) => ({ ...r, hadir: true }))),
      sumber: last ? "dari pembayaran terakhir" : "baru",
      versi: versiUntuk([]),
    },
  };
}

export async function saveRelawanTetap(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };

  const a = bacaJson<Record<string, unknown>[]>(p.rows);
  if (!Array.isArray(a)) return { ok: false, error: "Daftar relawan tidak valid" };
  if (a.length > 200) return { ok: false, error: "Daftar relawan maksimal 200 orang" };

  const rows: RelawanRow[] = [];
  for (let i = 0; i < a.length; i++) {
    const x = a[i] || {};
    const r: RelawanRow = {
      id: typeof x.id === "string" ? x.id.substring(0, 60) : undefined,
      nama: String(x.nama || "").trim().substring(0, 80),
      tugas: String(x.tugas || "").trim().substring(0, 60),
      hari: Number(x.hari) || 1,
      upah: Math.round(Number(x.upah) || 0),
      metode: x.metode === "Tunai" ? "Tunai" : "Transfer",
      hadir: x.hadir !== false && x.hadir !== "false",
    };
    if (!r.nama) return { ok: false, error: `Baris ${i + 1}: nama wajib` };
    if (!(r.upah > 0)) return { ok: false, error: `Baris ${i + 1} (${r.nama}): upah per hari wajib > 0` };
    rows.push(r);
  }

  const versiDibuka = typeof p.versi === "string" ? p.versi : "";
  if (!versiDibuka) return { ok: false, error: "Daftar relawan usang. Tutup formulir, muat ulang, lalu ulangi." };

  // Semua ID dicocokkan dan diperiksa dulu, lalu daftar ditulis dalam satu transaksi.
  // Simpan yang ditolak tidak mengubah apa pun (review ketiga, lpdh.ts:549).
  const now = nowTimestamp();
  let dihapus: string[] = [];
  const gagal = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, `fin:relawan:${dapurId}`);
    const lama = await db.finDataPenerima.findMany({ where: { dapurId, jenis: "RELAWAN" } });
    if (versiRelawan(lama) !== versiDibuka) {
      return "Daftar relawan baru saja diubah orang lain. Tutup formulir, muat ulang, lalu ulangi.";
    }
    const dipakai = new Set<string>();
    const rencana: { r: RelawanRow; id: string; ada: boolean }[] = [];
    for (const r of rows) {
      // Relawan yang diubah namanya tetap memakai ID lamanya, supaya kuitansi masih menemukan
      // tanda tangannya (review kedua, lpdh.ts:545). ID dari klien hanya diterima bila memang
      // relawan dapur ini dan belum dipakai baris lain; selain itu dicocokkan lewat nama.
      const lewatId = r.id ? lama.find((x) => x.id === r.id && !dipakai.has(x.id)) : undefined;
      if (r.id && !lewatId) return `Relawan ${r.nama} tidak dikenal di dapur ini. Muat ulang daftar.`;
      const ada =
        lewatId ||
        lama.find((x) => !dipakai.has(x.id) && x.nama.toLowerCase() === r.nama.toLowerCase());
      const id = ada ? ada.id : idUnik("DP");
      dipakai.add(id);
      rencana.push({ r, id, ada: !!ada });
    }
    for (const { r, id, ada } of rencana) {
      const data = {
        nama: r.nama,
        jabatan: r.tugas,
        nominal: r.upah,
        metode: r.metode,
        aktif: r.hadir,
        updatedAt: now,
        updatedBy: me.id,
      };
      if (ada) {
        await db.finDataPenerima.update({ where: { id }, data });
      } else {
        await db.finDataPenerima.create({
          data: { ...data, id, dapurId, jenis: "RELAWAN", lembaga: "", pm: 0 },
        });
      }
    }
    dihapus = lama.filter((x) => !dipakai.has(x.id)).map((x) => x.id);
    if (dihapus.length) {
      await db.finDataPenerima.deleteMany({ where: { id: { in: dihapus } } });
      await db.finAsset.deleteMany({ where: { key: { in: dihapus.map((id) => `TTD_P_${id}`) } } });
    }
    return "";
  });
  if (gagal) return { ok: false, error: gagal };
  // Baris aset sudah dihapus di dalam transaksi; sesudah commit cukup buang salinan memori
  // (review kelima, lpdh.ts:597).
  for (const id of dihapus) lupakanAsetMemori(`TTD_P_${id}`);

  await logFinActivity(me.id, "saveRelawanTetap", `${dapurId} (${rows.length} orang)`);
  return {
    ok: true,
    data: {
      jumlah: rows.length,
      perHari: rows.filter((r) => r.hadir).reduce((acc, r) => acc + r.upah * (r.hari || 1), 0),
    },
  };
}

// ── Topup LPDH, Insentif LPDH, Saldo LPDH ─────────────────────

export async function saveTopupLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaKelengkapan(me)) return { ok: false, error: "Hanya akuntan atau admin" };
  const t = await prisma.finVATopup.findUnique({ where: { id: String(p.id || "") } });
  if (!t) return { ok: false, error: "Top up tidak ditemukan" };
  if (me.role === "akuntan" && t.dapurId !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };
  const bukti = String(p.bukti_url || "").trim();
  if (bukti && !/^https:\/\//.test(bukti)) {
    return { ok: false, error: "Link bukti terima harus diawali https://" };
  }
  await prisma.$transaction(async (db) => {
    await db.finVATopup.update({
      where: { id: t.id },
      data: {
        noSp2d: String(p.no_sp2d || "").trim(),
        noKuitansi: String(p.no_kuitansi || "").trim(),
        buktiUrl: bukti,
      },
    });
    if (bukti) await ikatBerkasUnggahanSendiri(db, me, bukti, t.dapurId);
  });
  await logFinActivity(me.id, "saveTopupLPDH", t.id);
  return { ok: true };
}

export async function saveInsentifLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaKelengkapan(me)) return { ok: false, error: "Hanya akuntan atau admin" };
  const tx = await prisma.finTransaksi.findUnique({ where: { id: String(p.transaksi_id || "") } });
  if (!tx || tx.jenis !== "Fasilitas SPPG") {
    return { ok: false, error: "Transaksi insentif (Fasilitas SPPG) tidak ditemukan" };
  }
  if (me.role === "akuntan" && tx.dapurId !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };
  const nilai = p.nilai_ppk === "" || p.nilai_ppk == null ? "" : Number(p.nilai_ppk);
  if (nilai !== "" && !(Number(nilai) >= 0)) {
    return { ok: false, error: "Nilai pernyataan PPK tidak valid" };
  }
  // Baca-ubah-tulis diserialkan per transaksi supaya tanda tangan PIC dan rincian akuntan
  // yang disimpan bersamaan tidak saling menimpa (review kedua, lpdh.ts:641).
  await prisma.$transaction(async (db) => {
  await kunciRuangNomor(db, `fin:insentif:${tx.id}`);
  const ada = await db.finInsentifBayar.findUnique({ where: { transaksiId: tx.id } });
  const prevData = bacaJson<Record<string, unknown>>(ada?.dataJson) || {};
  const d: Record<string, unknown> = {
    no_ppk: String(p.no_ppk || "").trim(),
    nilai_ppk: nilai,
    no_kuitansi: String(p.no_kuitansi || "").trim(),
    kuitansi_ttd: p.kuitansi_ttd === "Ya" ? "Ya" : p.kuitansi_ttd === "Tidak" ? "Tidak" : "",
    ref_va: String(p.ref_va || "").trim(),
  };
  if (prevData.ttd_url) d.ttd_url = prevData.ttd_url;
  if (prevData.ttd_file_id) d.ttd_file_id = prevData.ttd_file_id;
  // Status "sudah bertanda tangan" dari unggahan PIC tidak dihapus oleh simpan rincian PPK
  // (review ketiga, lpdh.ts:652).
  if (prevData.ttd_url && !d.kuitansi_ttd) d.kuitansi_ttd = prevData.kuitansi_ttd || "Ya";

  await db.finInsentifBayar.upsert({
    where: { transaksiId: tx.id },
    update: { dataJson: JSON.stringify(d), updatedAt: nowTimestamp(), updatedBy: me.id },
    create: {
      transaksiId: tx.id,
      dapurId: tx.dapurId,
      dataJson: JSON.stringify(d),
      updatedAt: nowTimestamp(),
      updatedBy: me.id,
    },
  });
  });
  await logFinActivity(me.id, "saveInsentifLPDH", tx.id);
  return { ok: true };
}

export async function saveTtdInsentif(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const tx = await prisma.finTransaksi.findUnique({ where: { id: String(p.transaksi_id || "") } });
  if (!tx || tx.jenis !== "Fasilitas SPPG") {
    return { ok: false, error: "Transaksi insentif (Fasilitas SPPG) tidak ditemukan" };
  }
  if (lpdhDapur(me, tx.dapurId) !== tx.dapurId) return { ok: false, error: "Bukan dapur Anda" };
  const url = String(p.ttd_url || "").trim();
  if (!/^https:\/\//.test(url)) {
    return { ok: false, error: "File kuitansi bertanda tangan belum terunggah" };
  }
  // ID berkas Drive disimpan bersama catatan insentif, supaya rute berkas bisa mengizinkan
  // akuntan dan PIC dapur ini membukanya tanpa membuat berkas publik (review ketiga, lpdh.ts:688).
  const fileId = driveFileIdDari(url);
  if (!fileId) return { ok: false, error: "Link kuitansi bertanda tangan bukan berkas Google Drive" };

  const hasil = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, `fin:insentif:${tx.id}`);
    // Kuitansi harus diunggah lewat aplikasi oleh akun ini, lalu diikat ke dapur transaksi.
    // Link tempelan tidak bisa memindahkan pemilik berkas (review kelima, lpdh.ts:691).
    const berkas = await db.finBerkas.findUnique({ where: { fileId } });
    if (!berkas || berkas.userId !== me.id) {
      return "Unggah kuitansi bertanda tangan lewat tombol unggah di aplikasi.";
    }
    if (berkas.dapurId && berkas.dapurId !== tx.dapurId) {
      return "Kuitansi ini diunggah untuk dapur lain.";
    }
    if (!berkas.dapurId) {
      await db.finBerkas.update({ where: { fileId }, data: { dapurId: tx.dapurId } });
    }
    const ada = await db.finInsentifBayar.findUnique({ where: { transaksiId: tx.id } });
    const d = {
      ...(bacaJson<Record<string, unknown>>(ada?.dataJson) || {}),
      ttd_url: url,
      ttd_file_id: fileId,
      kuitansi_ttd: "Ya",
    };
    await db.finInsentifBayar.upsert({
      where: { transaksiId: tx.id },
      update: { dataJson: JSON.stringify(d), updatedAt: nowTimestamp(), updatedBy: me.id },
      create: {
        transaksiId: tx.id,
        dapurId: tx.dapurId,
        dataJson: JSON.stringify(d),
        updatedAt: nowTimestamp(),
        updatedBy: me.id,
      },
    });
    return null;
  });
  if (hasil) return { ok: false, error: hasil };
  await logFinActivity(me.id, "saveTtdInsentif", tx.id);
  return { ok: true };
}

export async function saveSaldoLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaKelengkapan(me)) return { ok: false, error: "Hanya akuntan atau admin" };
  const dapurId = lpdhDapur(me, p.dapur);
  const tgl = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }
  const saldo = Number(p.saldo_va);
  if (p.saldo_va === "" || p.saldo_va == null || Number.isNaN(saldo)) {
    return { ok: false, error: "Saldo VA wajib diisi (angka)" };
  }
  await prisma.finLPDHSaldo.upsert({
    where: { dapurId_tanggal: { dapurId, tanggal: tgl } },
    update: {
      saldoVa: saldo,
      penjelasan: String(p.penjelasan || "").trim(),
      updatedAt: nowTimestamp(),
      updatedBy: me.id,
    },
    create: {
      dapurId,
      tanggal: tgl,
      saldoVa: saldo,
      penjelasan: String(p.penjelasan || "").trim(),
      updatedAt: nowTimestamp(),
      updatedBy: me.id,
    },
  });
  await logFinActivity(me.id, "saveSaldoLPDH", `${dapurId} ${tgl}`);
  return { ok: true };
}

// ── Perhitungan Saldo Per Komponen LPDH & getDataLPDH ─────────

function komponenLPDHCalc(
  tgl: string,
  allPer: PeriodeDto[],
  allTx: TxDto[],
  allTu: {
    id: string;
    periodeId: string;
    tanggal: string;
    jumlah: number;
    keterangan: string;
    noSp2d: string;
    noKuitansi: string;
    buktiUrl: string;
  }[]
) {
  const per = allPer
    .filter((r) => r.tanggal_mulai <= tgl)
    .sort((a, b) => (a.tanggal_mulai < b.tanggal_mulai ? -1 : 1));
  let bal: number[] | null = null;
  let hasil: Record<string, unknown> | null = null;
  const riwayat = [0, 0, 0];

  for (const pr of per) {
    const total0 = pr.saldoVA + pr.saldoPettyAwal;
    let curBal: number[] = bagiRupiah(
      total0,
      riwayat[0] + riwayat[1] + riwayat[2] > 0 ? riwayat : LPDH_RASIO
    );
    const hari: Record<string, { sp: number[]; tu: typeof allTu }> = {};
    const akhir = pr.tanggal_akhir < tgl ? pr.tanggal_akhir : tgl;

    for (const t of allTx) {
      if (t.periode_id === pr.id && t.tanggal <= akhir) {
        const h = (hari[t.tanggal] = hari[t.tanggal] || { sp: [0, 0, 0], tu: [] });
        h.sp[lpdhKompIdx(t.jenis)] += nilaiLPDH(t);
      }
    }
    for (const t of allTu) {
      if (t.periodeId === pr.id && t.tanggal <= akhir) {
        const h = (hari[t.tanggal] = hari[t.tanggal] || { sp: [0, 0, 0], tu: [] });
        h.tu.push(t);
      }
    }

    for (const d of Object.keys(hari).sort()) {
      const h = hari[d];
      const sp = h.sp;
      const awal = curBal.slice();
      const T = h.tu.reduce((s, t) => s + t.jumlah, 0);
      const kurang = sp.map((x, k) => Math.max(0, x - curBal[k]));
      const sumK = kurang[0] + kurang[1] + kurang[2];
      let alok = sumK >= T ? bagiRupiah(T, kurang) : kurang.slice();
      if (sumK < T) {
        const pola = riwayat[0] + riwayat[1] + riwayat[2] > 0 ? riwayat : LPDH_RASIO;
        const sumPola = pola[0] + pola[1] + pola[2];
        const totalSetelah = curBal[0] + curBal[1] + curBal[2] + T - (sp[0] + sp[1] + sp[2]);
        const posisi = curBal.map((b, k) => b + kurang[k] - sp[k]);
        const celah = posisi.map((x, k) => Math.max(0, (totalSetelah * pola[k]) / sumPola - x));
        const sisa = bagiRupiah(T - sumK, celah[0] + celah[1] + celah[2] > 0 ? celah : pola);
        alok = alok.map((a, k) => a + sisa[k]);
      }
      if (!(T > 0)) alok = [0, 0, 0];
      const setelahTU: number[] = curBal.map((b, k) => b + alok[k]);

      const geser: { dari: number; ke: number; jumlah: number }[] = [];
      for (let k = 0; k < 3; k++) {
        let perlu = sp[k] - setelahTU[k];
        [0, 1, 2]
          .filter((j) => j !== k)
          .sort((a, b) => setelahTU[b] - sp[b] - (setelahTU[a] - sp[a]))
          .forEach((j) => {
            const luang = setelahTU[j] - sp[j];
            if (perlu > 0 && luang > 0) {
              const x = Math.min(perlu, luang);
              setelahTU[j] -= x;
              setelahTU[k] += x;
              perlu -= x;
              geser.push({ dari: j, ke: k, jumlah: x });
            }
          });
      }

      let sisaAlok = alok.slice();
      const baris = h.tu.map((t, i) => {
        const b = i === h.tu.length - 1 ? sisaAlok.slice() : bagiRupiah(t.jumlah, alok);
        sisaAlok = sisaAlok.map((x, k) => x - b[k]);
        return {
          id: t.id,
          tanggal: t.tanggal,
          jumlah: t.jumlah,
          keterangan: t.keterangan,
          bagi: b,
          no_sp2d: t.noSp2d,
          no_kuitansi: t.noKuitansi,
          bukti_url: t.buktiUrl,
        };
      });

      if (d === tgl) {
        const awalGeser = awal.slice();
        geser.forEach((g) => {
          awalGeser[g.dari] -= g.jumlah;
          awalGeser[g.ke] += g.jumlah;
        });
        hasil = { awal: awalGeser, awalSebelumGeser: awal, topups: baris, geser };
      }
      curBal = setelahTU.map((b, k) => b - sp[k]);
      sp.forEach((x, k) => {
        riwayat[k] += x;
      });
    }
    bal = curBal;
  }

  if (!hasil) {
    hasil = {
      awal: bal || [0, 0, 0],
      awalSebelumGeser: bal || [0, 0, 0],
      topups: [],
      geser: [],
    };
  }
  hasil.nama = LPDH_KOMP;
  return hasil;
}

export async function getDataLPDH(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };
  const tgl = String(p.tanggal || "").substring(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tgl)) return { ok: false, error: "Tanggal tidak valid" };

  const dapurs = await listDapurRows();
  const dapur = dapurs.find((x) => x.id === dapurId);
  if (!dapur) return { ok: false, error: "Dapur tidak ditemukan" };

  const [semuaPerRaw, semuaTxRaw, semuaTu, identRow, harianRow, saldoRow, insentifRows, kwHari, kwFileRows, assetKeys, akn, pic] =
    await Promise.all([
      prisma.finPeriode.findMany({ where: { dapurId } }),
      prisma.finTransaksi.findMany({ where: { dapurId }, orderBy: { seq: "asc" } }),
      prisma.finVATopup.findMany({ where: { dapurId } }),
      prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
      prisma.finLPDHHarian.findUnique({ where: { dapurId_tanggal: { dapurId, tanggal: tgl } } }),
      prisma.finLPDHSaldo.findUnique({ where: { dapurId_tanggal: { dapurId, tanggal: tgl } } }),
      prisma.finInsentifBayar.findMany({ where: { dapurId }, orderBy: { updatedAt: "asc" } }),
      prisma.finKwitansiHarian.findMany({ where: { dapurId, tanggal: tgl }, orderBy: { seq: "asc" } }),
      prisma.finKwitansiFile.findMany({ where: { dapurId, tanggal: tgl } }),
      getExistingAssetKeys("TTD_"),
      findActiveDapurUser(dapurId, "akuntan"),
      findActiveDapurUser(dapurId, "pic"),
    ]);

  const semuaPer = semuaPerRaw.map(mapPeriode);
  const periode = semuaPer.find((r) => tgl >= r.tanggal_mulai && tgl <= r.tanggal_akhir);
  if (!periode) return { ok: false, error: `Tanggal ${tgl} tidak berada di periode mana pun` };

  const semuaTx = semuaTxRaw.map(mapTx);
  const tx = semuaTx.filter((t) => t.periode_id === periode.id);
  const topups = semuaTu.filter((t) => t.periodeId === periode.id);
  const saldoAwal =
    periode.saldoVA +
    periode.saldoPettyAwal +
    topups.filter((t) => t.tanggal < tgl).reduce((s, t) => s + t.jumlah, 0) -
    tx.filter((t) => t.tanggal < tgl).reduce((s, t) => s + nilaiLPDH(t), 0);

  const txHari = tx.filter((t) => t.tanggal === tgl);
  const linkedItemIds = [
    ...new Set(
      txHari
        .map((t) => {
          const l = t.pengajuan_item_id;
          if (!l || l.startsWith("DARURAT")) return "";
          return isFeeLink(l) ? l.substring(BIAYA_ADMIN_PREFIX.length) : l;
        })
        .filter(Boolean)
    ),
  ];

  const [itemRows, relawanRows] = await Promise.all([
    linkedItemIds.length
      ? prisma.finPengajuanItem.findMany({ where: { id: { in: linkedItemIds } } })
      : [],
    txHari.some(isHonorRelawan)
      ? prisma.finRelawanBayar.findMany({ where: { transaksiId: { in: txHari.map((t) => t.id) } } })
      : [],
  ]);
  const headIds = [...new Set(itemRows.map((i) => i.pengajuanId))];
  const headRows = headIds.length
    ? await prisma.finPengajuan.findMany({ where: { id: { in: headIds } } })
    : [];

  const itemsMap = Object.fromEntries(itemRows.map((i) => [i.id, mapPengajuanItem(i)]));
  const headsMap = Object.fromEntries(headRows.map((h) => [h.id, h]));
  const relawanMap = Object.fromEntries(
    relawanRows.map((r) => [r.transaksiId, bacaJson<RelawanRow[]>(r.dataJson) || []])
  );
  const insentifMap = Object.fromEntries(
    insentifRows.map((r) => [r.transaksiId, bacaJson<Record<string, unknown>>(r.dataJson) || {}])
  );

  let ppkTerakhirVal = "";
  for (const r of insentifRows) {
    const d = bacaJson<{ no_ppk?: string }>(r.dataJson);
    if (d?.no_ppk) ppkTerakhirVal = d.no_ppk;
  }

  const kwRelawanHari = kwHari
    .filter((x) => x.jenis === "RELAWAN")
    .map((x) => ({
      nama: x.pengganti ? `${x.pengganti} (pengganti ${x.nama})` : x.nama,
      tugas: x.jabatan || "",
      hari: 1,
      upah: x.nominal || 0,
      metode: "Transfer",
      hadir: true,
      dariAslap: true,
    }));

  const ttdOtomatis = !!(pic && assetKeys.has(`TTD_${pic.id}`) && akn && assetKeys.has(`TTD_${akn.id}`));

  const hari = txHari
    .map((t) => {
      const link = t.pengajuan_item_id || "";
      const it = itemsMap[isFeeLink(link) ? link.substring(BIAYA_ADMIN_PREFIX.length) : link];
      const relList = isHonorRelawan(t)
        ? relawanMap[t.id]
          ? relawanMap[t.id].filter((r) => r.hadir !== false)
          : kwRelawanHari.length
          ? kwRelawanHari
          : null
        : null;
      return {
        id: t.id,
        tanggal: t.tanggal,
        no_bukti: t.no_bukti,
        jenis: t.jenis,
        kategori: t.kategori,
        uraian: t.uraian,
        sumber: t.sumber,
        riil: nilaiLPDH(t),
        aktual: t.riil,
        bukti_url: t.bukti_url,
        pemasok: it ? (isFeeLink(link) ? it.bank : it.penerima_nama) : "",
        seq: t.seq,
        rincian: it && !isFeeLink(link) && t.jenis === "Bahan Baku" ? it.rincian : [],
        nota_url: it && !isFeeLink(link) ? it.nota_url : "",
        relawan: relList ? samarkanUpah(me, relList) : relList,
        relawanDariAslap: !!(isHonorRelawan(t) && !relawanMap[t.id] && kwRelawanHari.length),
        insentif:
          t.jenis === "Fasilitas SPPG"
            ? { ...(insentifMap[t.id] || {}), ttd_otomatis: ttdOtomatis }
            : null,
        ref: it && headsMap[it.pengajuan_id] ? `${headsMap[it.pengajuan_id].nomor} #${it.urut}` : "",
        catatan: it && !isFeeLink(link) ? catatanAkuntanDari(it.catatan) : "",
      };
    })
    .sort((a, b) => a.seq - b.seq);

  const kwitansiLinks: Record<string, string> = {};
  // Arsip PDF kwitansi memuat nominal per orang; aslap tidak menerimanya, sama seperti
  // di getKwitansiHarian (review kedua, dispatch.ts:259).
  if (me.role !== "aslap") {
    for (const f of kwFileRows) {
      if (/^https:\/\//.test(f.url)) kwitansiLinks[f.jenis] = f.url;
    }
  }
  const kwitansiNomor: { PIC_SEKOLAH: string[]; KADER: string[]; RELAWAN: Record<string, string> } = {
    PIC_SEKOLAH: [],
    KADER: [],
    RELAWAN: {},
  };
  for (const x of kwHari) {
    if (!x.nomor) continue;
    if (x.jenis === "RELAWAN") {
      kwitansiNomor.RELAWAN[x.nama.trim().toLowerCase()] = x.nomor;
      if (x.pengganti) {
        kwitansiNomor.RELAWAN[`${x.pengganti} (pengganti ${x.nama})`.trim().toLowerCase()] =
          x.nomor;
      }
    } else if (x.jenis === "PIC_SEKOLAH") {
      kwitansiNomor.PIC_SEKOLAH.push(x.nomor);
    } else if (x.jenis === "KADER") {
      kwitansiNomor.KADER.push(x.nomor);
    }
  }

  return {
    ok: true,
    data: {
      dapur: { id: dapur.id, nama: dapur.nama, kode: dapur.kode },
      identitas: mapIdentitas(identRow),
      periode: {
        id: periode.id,
        periode_no: periode.periode_no,
        tanggal_mulai: periode.tanggal_mulai,
        tanggal_akhir: periode.tanggal_akhir,
        status: periode.status,
      },
      tanggal: tgl,
      saldoAwal,
      transaksi: hari,
      komponen: komponenLPDHCalc(tgl, semuaPer, semuaTx, semuaTu),
      harian: harianRow ? bacaJson(harianRow.dataJson) : null,
      topups: topups
        .filter((t) => t.tanggal === tgl)
        .map((t) => ({
          id: t.id,
          tanggal: t.tanggal,
          jumlah: t.jumlah,
          keterangan: t.keterangan,
          no_sp2d: t.noSp2d,
          no_kuitansi: t.noKuitansi,
          bukti_url: t.buktiUrl,
        })),
      ppkTerakhir: ppkTerakhirVal,
      kwitansi: kwitansiLinks,
      kwitansiNomor,
      saldoRekening: saldoRow
        ? { saldo_va: saldoRow.saldoVa, penjelasan: saldoRow.penjelasan }
        : null,
    },
  };
}

// ── Rencana Operasional & Pagu Harian ─────────────────────────

function adminBBInfo(
  dapurId: string,
  periodeId: string,
  itemsMap: Record<string, ReturnType<typeof mapPengajuanItem>>,
  headMap: Record<string, { tanggal: string; dapurId: string; periodeId: string }>,
  txPer: TxDto[]
) {
  const nyata: Record<string, number> = {};
  const belumRealisasi: Record<string, number> = {};
  const ada: Record<string, boolean> = {};

  for (const t of txPer) {
    if (t.jenis === "Bahan Baku") ada[t.tanggal] = true;
    const l = t.pengajuan_item_id || "";
    if (!isFeeLink(l)) continue;
    const it = itemsMap[l.substring(BIAYA_ADMIN_PREFIX.length)];
    if (it && it.jenis === "Bahan Baku") {
      nyata[t.tanggal] = (nyata[t.tanggal] || 0) + nilaiLPDH(t);
      ada[t.tanggal] = true;
    }
  }
  for (const it of Object.values(itemsMap)) {
    if (it.dapur !== dapurId || it.periode_id !== periodeId || it.jenis !== "Bahan Baku") continue;
    if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI", "TEREALISASI"].includes(it.status)) continue;
    const h = headMap[it.pengajuan_id];
    const tgl = h?.tanggal || "";
    if (!tgl) continue;
    ada[tgl] = true;
    if (it.status !== "TEREALISASI" && !it.transaksi_id && it.biaya_admin > 0) {
      nyata[tgl] = (nyata[tgl] || 0) + it.biaya_admin;
      belumRealisasi[tgl] = (belumRealisasi[tgl] || 0) + it.biaya_admin;
    }
  }
  return { nyata, belumRealisasi, ada };
}

function adminSewaInfo(
  dapurId: string,
  periodeId: string,
  itemsMap: Record<string, ReturnType<typeof mapPengajuanItem>>,
  headMap: Record<string, { tanggal: string; dapurId: string; periodeId: string }>,
  txPer: TxDto[]
) {
  const nyata: Record<string, number> = {};
  const belumRealisasi: Record<string, number> = {};
  for (const t of txPer) {
    const l = t.pengajuan_item_id || "";
    if (!isFeeLink(l)) continue;
    const it = itemsMap[l.substring(BIAYA_ADMIN_PREFIX.length)];
    if (it && it.jenis === "Fasilitas SPPG") {
      nyata[t.tanggal] = (nyata[t.tanggal] || 0) + nilaiLPDH(t);
    }
  }
  for (const it of Object.values(itemsMap)) {
    if (it.dapur !== dapurId || it.periode_id !== periodeId || it.jenis !== "Fasilitas SPPG") continue;
    if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI"].includes(it.status)) continue;
    if (it.transaksi_id || !(it.biaya_admin > 0)) continue;
    const tgl = headMap[it.pengajuan_id]?.tanggal || "";
    if (!tgl) continue;
    nyata[tgl] = (nyata[tgl] || 0) + it.biaya_admin;
    belumRealisasi[tgl] = (belumRealisasi[tgl] || 0) + it.biaya_admin;
  }
  return { nyata, belumRealisasi };
}

function bbTransferBawaanCalc(
  allPer: PeriodeDto[],
  excludePeriodeId: string,
  allTx: TxDto[],
  itemsMap: Record<string, ReturnType<typeof mapPengajuanItem>>
) {
  const pers = allPer
    .filter((r) => r.id !== excludePeriodeId)
    .sort((a, b) => (a.tanggal_mulai < b.tanggal_mulai ? 1 : -1));
  for (const pr of pers) {
    const hari: Record<string, number> = {};
    let n = 0;
    for (const t of allTx) {
      if (t.periode_id !== pr.id) continue;
      const l = t.pengajuan_item_id || "";
      if (!isFeeLink(l)) continue;
      const it = itemsMap[l.substring(BIAYA_ADMIN_PREFIX.length)];
      if (it && it.jenis === "Bahan Baku") {
        n++;
        hari[t.tanggal] = 1;
      }
    }
    if (n && Object.keys(hari).length >= 3) return Math.round(n / Object.keys(hari).length);
  }
  return 0;
}

export async function getRencanaOps(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = rencanaDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };

  const [allPerRaw, allTxRaw, allItemsRaw, allHeadsRaw, identRow, penerimaRows, dapurs] =
    await Promise.all([
      prisma.finPeriode.findMany({ where: { dapurId } }),
      prisma.finTransaksi.findMany({ where: { dapurId } }),
      prisma.finPengajuanItem.findMany({ where: { dapurId } }),
      prisma.finPengajuan.findMany({ where: { dapurId } }),
      prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
      prisma.finPenerima.findMany({ where: { aktif: true }, orderBy: { nama: "asc" } }),
      listDapurRows(),
    ]);

  const allPer = allPerRaw.map(mapPeriode);
  const per = p.periode_id
    ? allPer.find((r) => r.id === String(p.periode_id))
    : allPer.find((r) => r.status === "AKTIF");
  if (!per) return { ok: false, error: "Tidak ada periode aktif untuk dapur ini" };

  const [rencanaRow, harianRows] = await Promise.all([
    prisma.finRencanaOps.findUnique({
      where: { dapurId_periodeId: { dapurId, periodeId: per.id } },
    }),
    prisma.finLPDHHarian.findMany({
      where: { dapurId, tanggal: { gte: per.tanggal_mulai, lte: per.tanggal_akhir } },
    }),
  ]);

  const allTx = allTxRaw.map(mapTx);
  const itemsMap = Object.fromEntries(allItemsRaw.map((i) => [i.id, mapPengajuanItem(i)]));
  const headMap = Object.fromEntries(allHeadsRaw.map((h) => [h.id, h]));

  // Riwayat operasional periode sebelumnya
  const prevPers = allPer
    .filter((r) => r.tanggal_mulai < per.tanggal_mulai)
    .sort((a, b) => (a.tanggal_mulai < b.tanggal_mulai ? 1 : -1));
  type RiwayatOps = { periode_no: number; hari: number; tx: unknown[]; dilewati?: number[] };
  let riwayat: RiwayatOps | null = null;
  let cadangan: RiwayatOps | null = null;
  const dilewati: number[] = [];

  for (const pr of prevPers) {
    if (riwayat) break;
    const tx = allTx.filter((t) => t.periode_id === pr.id);
    const ops = tx.filter(
      (t) =>
        t.jenis === "Operasional" &&
        t.kategori !== "Biaya Admin Bank" &&
        !isFeeLink(t.pengajuan_item_id)
    );
    if (!ops.length) {
      dilewati.push(pr.periode_no);
      continue;
    }
    const hariBB: Record<string, number> = {};
    tx.forEach((t) => {
      if (t.jenis === "Bahan Baku") hariBB[t.tanggal] = 1;
    });
    const cukup =
      Object.keys(hariBB).length >= 3 &&
      ops.filter((t) => t.kategori !== "Sewa Kendaraan").length >= 5;
    const cand = {
      periode_no: pr.periode_no,
      hari: Math.max(1, Object.keys(hariBB).length),
      tx: ops.map((t) => {
        const it = itemsMap[t.pengajuan_item_id];
        return {
          tanggal: t.tanggal,
          kategori: t.kategori,
          uraian: t.uraian || "",
          nominal: nilaiLPDH(t),
          penerima_id: it ? it.penerima_id : "",
        };
      }),
    };
    if (cukup) riwayat = cand;
    else {
      dilewati.push(pr.periode_no);
      if (!cadangan) cadangan = cand;
    }
  }
  if (!riwayat) riwayat = cadangan;
  if (riwayat) riwayat.dilewati = dilewati.filter((n) => n !== riwayat!.periode_no);

  const rencanaRaw = bacaJson<{
    versi?: number;
    setelan?: Record<string, unknown>;
    hari?: Record<string, unknown>;
    items?: Record<string, unknown>[];
  }>(rencanaRow?.dataJson);

  const txPer = allTx.filter((t) => t.periode_id === per.id);
  const txMap: Record<string, TxDto> = {};
  const txByPItem: Record<string, TxDto> = {};
  const feeByPItem: Record<string, TxDto> = {};
  for (const t of txPer) {
    txMap[t.id] = t;
    const lk = t.pengajuan_item_id || "";
    if (isFeeLink(lk)) feeByPItem[lk.substring(BIAYA_ADMIN_PREFIX.length)] = t;
    else if (lk && !lk.startsWith("DARURAT")) txByPItem[lk] = t;
  }

  const status: Record<string, string[]> = {};
  const pItemsByHead: Record<string, ReturnType<typeof mapPengajuanItem>[]> = {};
  if (rencanaRaw?.items) {
    const pids = new Set(rencanaRaw.items.map((x) => String(x.pengajuan_id || "")).filter(Boolean));
    for (const it of Object.values(itemsMap)) {
      if (!pids.has(it.pengajuan_id)) continue;
      (pItemsByHead[it.pengajuan_id] = pItemsByHead[it.pengajuan_id] || []).push(it);
    }
    for (const pid of Object.keys(pItemsByHead)) {
      pItemsByHead[pid].sort((a, b) => a.urut - b.urut);
      status[pid] = pItemsByHead[pid].map((it) => it.status);
    }
  }

  const rencana = rencanaRaw
    ? {
        ...rencanaRaw,
        items: (() => {
          const urut: Record<string, number> = {};
          return (rencanaRaw.items || []).map((x) => {
            const pid = String(x.pengajuan_id || "");
            if (!pid) return x;
            const idx = urut[pid] || 0;
            urut[pid] = idx + 1;
            const it = (pItemsByHead[pid] || [])[idx];
            if (!it || !["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI", "TEREALISASI"].includes(it.status)) {
              return x;
            }
            const tx = (it.transaksi_id && txMap[it.transaksi_id]) || txByPItem[it.id] || null;
            const feeTx = feeByPItem[it.id] || null;
            const h = headMap[it.pengajuan_id];
            const patched: Record<string, unknown> = {
              ...x,
              nominal: tx ? nilaiLPDH(tx) : it.nominal,
              tanggal: tx?.tanggal || h?.tanggal || x.tanggal,
              kategori: tx?.kategori || it.kategori || x.kategori,
              uraian: it.uraian || x.uraian,
            };
            if (butuhRencanaRealisasi("Operasional", String(patched.kategori))) {
              patched.rencana_riil = tx ? tx.riil || nilaiLPDH(tx) : it.rencana_riil || it.nominal;
            }
            if (feeTx) patched.biaya_admin = nilaiLPDH(feeTx);
            else if (it.biaya_admin !== undefined) patched.biaya_admin = it.biaya_admin || 0;
            return patched;
          });
        })(),
      }
    : null;

  const pidRencana = new Set(
    ((rencana?.items as Record<string, unknown>[]) || [])
      .map((x) => String(x.pengajuan_id || ""))
      .filter(Boolean)
  );
  const luar: Record<string, unknown>[] = [];
  for (const it of Object.values(itemsMap)) {
    if (it.dapur !== dapurId || it.periode_id !== per.id || it.jenis !== "Operasional" || pidRencana.has(it.pengajuan_id)) {
      continue;
    }
    if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI", "TEREALISASI"].includes(it.status)) {
      continue;
    }
    const h = headMap[it.pengajuan_id];
    const tx = (it.transaksi_id && txMap[it.transaksi_id]) || txByPItem[it.id] || null;
    const feeTx = feeByPItem[it.id] || null;
    const rowLuar: Record<string, unknown> = {
      id: `LUAR-${it.id}`,
      pitem_id: it.id,
      tanggal: tx ? tx.tanggal : h?.tanggal || "",
      kategori: tx?.kategori || it.kategori,
      uraian: it.uraian,
      nominal: tx ? nilaiLPDH(tx) : it.nominal,
      penerima_id: it.penerima_id,
      pengajuan_id: it.pengajuan_id,
      nomor: h?.nomor || "",
      status: it.status,
      biaya_admin: feeTx ? nilaiLPDH(feeTx) : it.biaya_admin || 0,
    };
    if (butuhRencanaRealisasi("Operasional", String(rowLuar.kategori))) {
      rowLuar.rencana_riil = tx ? tx.riil || nilaiLPDH(tx) : it.rencana_riil || it.nominal;
    }
    luar.push(rowLuar);
  }
  for (const t of txPer) {
    const l = t.pengajuan_item_id || "";
    if (t.jenis !== "Operasional" || t.sumber === "Petty Cash" || (l && !l.startsWith("DARURAT"))) {
      continue;
    }
    luar.push({
      id: `LUAR-${t.id}`,
      tanggal: t.tanggal,
      kategori: t.kategori,
      uraian: t.uraian,
      nominal: nilaiLPDH(t),
      rencana_riil: t.riil || nilaiLPDH(t),
      penerima_id: "",
      pengajuan_id: "",
      nomor: t.no_bukti,
      status: "TRANSAKSI",
    });
  }

  const aktual: Record<string, number> = {};
  for (const t of txPer) {
    if (t.jenis !== "Operasional" || t.sumber === "Petty Cash") continue;
    aktual[t.tanggal] = (aktual[t.tanggal] || 0) + nilaiLPDH(t);
  }

  const bbInfo = adminBBInfo(dapurId, per.id, itemsMap, headMap, txPer);
  const sewaInfo = adminSewaInfo(dapurId, per.id, itemsMap, headMap, txPer);

  const pmPop: Record<string, number> = {};
  for (const hr of harianRows) {
    const jd = bacaJson<{
      sekolah?: { dikirim?: boolean; besar?: number; kecil?: number }[];
      pm?: { distribusi?: number }[];
      produksi?: { total?: number };
    }>(hr.dataJson);
    if (!jd) continue;
    const totSk = (jd.sekolah || []).length
      ? (jd.sekolah || [])
          .filter((s) => s.dikirim !== false)
          .reduce((a, s) => a + (Number(s.besar) || 0) + (Number(s.kecil) || 0), 0)
      : (jd.pm || []).reduce((a, x) => a + (Number(x.distribusi) || 0), 0);
    const totProd = Number(jd.produksi?.total) || 0;
    pmPop[hr.tanggal] = totProd > 0 ? totProd : totSk;
  }

  return {
    ok: true,
    data: {
      dapur: dapurId,
      periode: {
        id: per.id,
        periode_no: per.periode_no,
        tanggal_mulai: per.tanggal_mulai,
        tanggal_akhir: per.tanggal_akhir,
        penerima: per.penerima,
        status: per.status,
      },
      rencana,
      riwayat,
      status,
      luar,
      dapurNama: dapurs.find((x) => x.id === dapurId)?.nama || "",
      bankVA: identRow?.bank || "",
      aktual,
      adminBB: bbInfo.nyata,
      adminBBAda: bbInfo.ada,
      adminSewa: sewaInfo.nyata,
      bbDefault: bbTransferBawaanCalc(allPer, per.id, allTx, itemsMap),
      pmPop,
      penerima: penerimaRows.map((r) => ({
        id: r.id,
        nama: r.nama,
        bank: r.bank,
        no_rek: r.noRek,
      })),
      bisaUbah: me.role === "akuntan" || me.role === "admin",
    },
  };
}

export async function saveRencanaOps(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan" && me.role !== "admin") {
    return { ok: false, error: "Hanya akuntan atau admin" };
  }
  const dapurId = rencanaDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };

  const allPer = (await prisma.finPeriode.findMany({ where: { dapurId } })).map(mapPeriode);
  const per = p.periode_id
    ? allPer.find((r) => r.id === String(p.periode_id))
    : allPer.find((r) => r.status === "AKTIF");
  if (!per) return { ok: false, error: "Periode tidak ditemukan" };
  if (per.status !== "AKTIF") return { ok: false, error: "Periode sudah ditutup" };

  const d = bacaJson<Record<string, unknown>>(p.data);
  if (!d || typeof d !== "object") return { ok: false, error: "Data rencana tidak valid" };

  const itemsIn = Array.isArray(d.items) ? (d.items as Record<string, unknown>[]) : [];
  if (itemsIn.length > 400) return { ok: false, error: "Rencana maksimal 400 baris" };

  const kat = JENIS_KATEGORI.Operasional;
  const setelanIn = (d.setelan || {}) as Record<string, unknown>;
  const bersih: {
    versi: number;
    setelan: { indeks: number; batas: number; bb: number };
    hari: Record<string, { pm: number; libur: boolean }>;
    items: Record<string, unknown>[];
  } = {
    versi: (Number(d.versi) || 0) + 1,
    setelan: {
      indeks: Math.min(300, Math.max(50, Number(setelanIn.indeks) || 100)),
      batas: Math.min(100, Math.max(50, Number(setelanIn.batas) || 95)),
      bb: Math.min(60, Math.max(0, Math.round(Number(setelanIn.bb) || 0))),
    },
    hari: {},
    items: [],
  };

  const hariIn = (d.hari || {}) as Record<string, Record<string, unknown>>;
  for (const t of Object.keys(hariIn)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t) || t < per.tanggal_mulai || t > per.tanggal_akhir) continue;
    const h = hariIn[t] || {};
    bersih.hari[t] = { pm: Math.max(0, Math.round(Number(h.pm) || 0)), libur: !!h.libur };
  }

  for (let i = 0; i < itemsIn.length; i++) {
    const x = itemsIn[i] || {};
    const tgl = String(x.tanggal || "");
    if (tgl && (!/^\d{4}-\d{2}-\d{2}$/.test(tgl) || tgl < per.tanggal_mulai || tgl > per.tanggal_akhir)) {
      return { ok: false, error: `Baris ${i + 1}: tanggal di luar periode` };
    }
    const kategori = String(x.kategori || "");
    if (!kat.includes(kategori)) {
      return { ok: false, error: `Baris ${i + 1}: kategori operasional tidak valid` };
    }
    const nom = Math.round(Number(x.nominal) || 0);
    if (!(nom > 0)) return { ok: false, error: `Baris ${i + 1}: nominal wajib > 0` };
    const nUrl = cekNotaUrl(x.nota_url);
    if (nUrl === null) return { ok: false, error: `Baris ${i + 1}: tautan bukti/nota tidak valid` };

    const item: Record<string, unknown> = {
      id: String(x.id || idUnik("RO")).substring(0, 40),
      tanggal: tgl,
      kategori,
      uraian: String(x.uraian || "").trim().substring(0, 200),
      nominal: nom,
      penerima_id: String(x.penerima_id || "").substring(0, 40),
      rutin: !!x.rutin,
      bagian: String(x.bagian || "").substring(0, 10),
      pengajuan_id: String(x.pengajuan_id || "").substring(0, 60),
      nomor: String(x.nomor || "").substring(0, 60),
    };
    if (butuhRencanaRealisasi("Operasional", kategori) && Number(x.rencana_riil) > 0) {
      item.rencana_riil = Math.round(Number(x.rencana_riil));
    }
    if (nUrl) item.nota_url = nUrl;
    const nNo = String(x.nota_no || "").trim().substring(0, 60);
    if (nNo) item.nota_no = nNo;
    if (x.biaya_admin !== undefined && x.biaya_admin !== "" && x.biaya_admin !== null) {
      const fv = parseFee(x.biaya_admin);
      if (fv < 0) return { ok: false, error: `Baris ${i + 1}: biaya admin tidak valid` };
      item.biaya_admin = fv;
    }
    bersih.items.push(item);
  }

  const json = JSON.stringify(bersih);
  if (json.length > 45000) {
    return { ok: false, error: "Rencana terlalu besar — kurangi jumlah baris" };
  }

  // Kunci dapur (sama dengan tutup periode): periode dicek ulang masih AKTIF, dan versi
  // dibandingkan lalu ditulis tanpa celah, jadi hanya satu simpanan bersamaan yang menang
  // (review kedua, lpdh.ts:1414 dan 1505).
  const gagal = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(dapurId));
    const perKini = await db.finPeriode.findUnique({ where: { id: per.id } });
    if (!perKini || perKini.status.toUpperCase() !== "AKTIF") return "Periode sudah ditutup";
    const ada = await db.finRencanaOps.findUnique({
      where: { dapurId_periodeId: { dapurId, periodeId: per.id } },
    });
    const versiAda = Number(bacaJson<{ versi?: number }>(ada?.dataJson)?.versi) || 0;
    if (versiAda !== (Number(d.versi) || 0)) {
      return "Rencana sudah diubah di perangkat lain. Muat ulang halaman, lalu ulangi perubahan Anda.";
    }
    await db.finRencanaOps.upsert({
      where: { dapurId_periodeId: { dapurId, periodeId: per.id } },
      update: { dataJson: json, updatedAt: nowTimestamp(), updatedBy: me.id },
      create: { dapurId, periodeId: per.id, dataJson: json, updatedAt: nowTimestamp(), updatedBy: me.id },
    });
    return null;
  });
  if (gagal) return { ok: false, error: gagal };
  await logFinActivity(
    me.id,
    "saveRencanaOps",
    `${dapurId} ${per.id} v${bersih.versi} (${bersih.items.length} baris)`
  );
  return { ok: true, data: { versi: bersih.versi } };
}

export async function getPaguOps(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = rencanaDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };
  const tgl = String(p.tanggal || "").substring(0, 10);

  const allPer = (await prisma.finPeriode.findMany({ where: { dapurId } })).map(mapPeriode);
  const per = allPer.find((r) => tgl >= r.tanggal_mulai && tgl <= r.tanggal_akhir);
  if (!per) return { ok: true, data: null };

  const [rencanaRow, allHeads, allItemsRaw, allTxRaw, identRow] = await Promise.all([
    prisma.finRencanaOps.findUnique({
      where: { dapurId_periodeId: { dapurId, periodeId: per.id } },
    }),
    prisma.finPengajuan.findMany({ where: { dapurId } }),
    prisma.finPengajuanItem.findMany({ where: { dapurId } }),
    prisma.finTransaksi.findMany({ where: { dapurId } }),
    prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
  ]);

  const d =
    bacaJson<{
      hari?: Record<string, { pm?: number; libur?: boolean }>;
      setelan?: { indeks?: number; bb?: number };
      items?: { tanggal?: string; pengajuan_id?: string; nominal?: number }[];
    }>(rencanaRow?.dataJson) || {};
  const h = (d.hari || {})[tgl] || {};
  const set = d.setelan || {};
  const pm = h.pm && h.pm > 0 ? h.pm : per.penerima;
  const indeks = Number(set.indeks) || 100;
  const dow = new Date(tgl + "T00:00:00Z").getUTCDay();
  const libur = h.libur !== undefined ? !!h.libur : dow === 0 || dow === 6;

  const headMap = Object.fromEntries(allHeads.map((x) => [x.id, x]));
  const itemsMap = Object.fromEntries(allItemsRaw.map((i) => [i.id, mapPengajuanItem(i)]));
  const allTx = allTxRaw.map(mapTx);
  const txPer = allTx.filter((t) => t.periode_id === per.id);

  let diajukan = 0;
  let nDiajukan = 0;
  for (const it of Object.values(itemsMap)) {
    if (headMap[it.pengajuan_id]?.tanggal !== tgl) continue;
    if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI"].includes(it.status)) continue;
    if (it.jenis === "Operasional") {
      diajukan += it.nominal + (it.biaya_admin || 0);
      nDiajukan++;
    } else if (it.jenis === "Fasilitas SPPG" && it.biaya_admin > 0) {
      diajukan += it.biaya_admin;
    }
  }

  const rencanaBelum = (d.items || [])
    .filter((x) => x.tanggal === tgl && !x.pengajuan_id)
    .reduce((a, x) => a + (Number(x.nominal) || 0), 0);

  const terpakai = txPer
    .filter((t) => t.tanggal === tgl && t.jenis === "Operasional" && t.sumber !== "Petty Cash")
    .reduce((s, t) => s + nilaiLPDH(t), 0);

  const bbInfo = adminBBInfo(dapurId, per.id, itemsMap, headMap, txPer);
  const cadanganBB = bbInfo.ada[tgl]
    ? bbInfo.belumRealisasi[tgl] || 0
    : libur
    ? 0
    : Math.max(
        0,
        (set.bb !== undefined
          ? Number(set.bb) || 0
          : bbTransferBawaanCalc(allPer, per.id, allTx, itemsMap)) * 6500
      );

  return {
    ok: true,
    data: {
      tanggal: tgl,
      pm,
      indeks,
      libur,
      pagu: libur ? 0 : Math.round((PAGU_OPS_PER_PM * pm * indeks) / 100),
      terpakai,
      cadanganBB,
      diajukan,
      nDiajukan,
      rencanaBelum,
      bankVA: identRow?.bank || "",
    },
  };
}
