import type { Prisma } from "@prisma/client";
import type { SessionUser } from "./auth";
import { konversiKeSatuanBaku } from "./tabel-induk";
import {
  buildAdvisoryLockKeys,
  canAccessDapurSppg,
  formatNoNotaStandar,
  formatTanggalKompak,
  hitungKeterlambatanNota,
  hitungTotalNota,
  validateNoNota,
} from "./nota";

export interface AtomicCreateNotaInput {
  user: SessionUser;
  noNota?: string | null;
  tglBelanja: string; // YYYY-MM-DD
  periodeKode: string;
  dapurKode: string;
  pemasokKode: string;
  bahanKode?: string | null;
  posBiayaKode: string;
  uraian: string;
  qty: number;
  satuan: string;
  hargaSatuan: number;
  jenis: "RUTIN" | "TAMBAHAN";
  status: "DRAF" | "FINAL";
  keterangan?: string | null;
  idempotencyKey?: string | null;
  importBatchId?: string | null;
}

export class NotaDomainError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

/**
 * Mengakuisisi kunci transaksi PostgreSQL agar penerbitan nomor nota / koreksi
 * pada cakupan yang sama tidak pernah bentrok meski diklik bersamaan.
 */
export async function acquireNotaAdvisoryLock(
  tx: Prisma.TransactionClient,
  scope: string
): Promise<void> {
  const [k1, k2] = buildAdvisoryLockKeys(scope);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${k1}::int, ${k2}::int)`;
}

/**
 * Mencatat satu baris nota baru di dalam transaksi Prisma dengan:
 * - Cek akses dapur milik pengguna di server
 * - Pencegahan posting ganda via idempotencyKey
 * - Penguncian transaksi untuk nomor nota unik
 * - Konversi satuan pemasok ke satuan baku otomatis bila terdaftar di KonversiSatuanBahan
 * - Penandaan otomatis isTelat bila tgl_input - tgl_belanja > 2 hari (WIB)
 */
export async function createNotaAtomic(
  tx: Prisma.TransactionClient,
  input: AtomicCreateNotaInput
) {
  const dapurKode = input.dapurKode.trim().toUpperCase();
  const pemasokKode = input.pemasokKode.trim().toUpperCase();
  const periodeKode = input.periodeKode.trim().toUpperCase();
  const posBiayaKode = input.posBiayaKode.trim().toUpperCase();
  const bahanKode = input.bahanKode ? input.bahanKode.trim().toUpperCase() : null;

  // 1. Cek idempotencyKey dulu untuk mencegah posting ganda (klik ganda / retry jaringan)
  if (input.idempotencyKey) {
    const existing = await tx.nota.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: notaDetailInclude,
    });
    if (existing) {
      if (!canAccessDapurSppg(input.user, existing.dapur.sppgId)) {
        throw new NotaDomainError("Tidak berwenang mengakses nota dapur lain.", 403);
      }
      return { nota: existing, duplicate: true };
    }
  }

  // 2. Validasi seluruh referensi tabel induk
  const [dapur, periode, pemasok, posBiaya] = await Promise.all([
    tx.dapurInduk.findUnique({ where: { kode: dapurKode } }),
    tx.periode.findUnique({ where: { kode: periodeKode } }),
    tx.pemasok.findUnique({ where: { kode: pemasokKode } }),
    tx.posBiaya.findUnique({ where: { kode: posBiayaKode } }),
  ]);

  if (!dapur) throw new NotaDomainError(`Dapur ${dapurKode} tidak ditemukan di tabel induk.`, 400);
  if (!canAccessDapurSppg(input.user, dapur.sppgId)) {
    throw new NotaDomainError("Anda hanya diperbolehkan mencatat nota untuk dapur Anda sendiri.", 403);
  }
  if (!periode) throw new NotaDomainError(`Periode ${periodeKode} tidak ditemukan di tabel induk.`, 400);
  if (!pemasok) throw new NotaDomainError(`Pemasok ${pemasokKode} tidak ditemukan di tabel induk.`, 400);
  if (!posBiaya) throw new NotaDomainError(`Pos biaya ${posBiayaKode} tidak ditemukan di tabel induk.`, 400);

  // 3. Validasi bahan induk & konversi satuan pemasok -> satuan baku
  let bahan:
    | (Prisma.BahanIndukGetPayload<{ include: { konversiSatuan: true } }>)
    | null = null;
  if (bahanKode) {
    bahan = await tx.bahanInduk.findUnique({
      where: { kode: bahanKode },
      include: { konversiSatuan: { where: { isActive: true } } },
    });
    if (!bahan) {
      throw new NotaDomainError(`Kode bahan ${bahanKode} tidak ditemukan di tabel induk.`, 400);
    }
  } else if (posBiaya.kelompokPos === "BB") {
    throw new NotaDomainError("Kode bahan wajib dipilih untuk pos biaya Bahan Baku (BB).", 400);
  }

  let qtyBaku = input.qty;
  let satuanBaku = input.satuan.trim();
  let hargaSatuanBaku = input.hargaSatuan;
  let keteranganFinal = input.keterangan?.trim() || null;

  if (bahan) {
    const satuanInputLower = satuanBaku.toLowerCase();
    const satuanBakuLower = bahan.satuanBaku.trim().toLowerCase();
    if (satuanInputLower !== satuanBakuLower) {
      const konversi = bahan.konversiSatuan.find(
        (k) => k.satuanPemasok.trim().toLowerCase() === satuanInputLower
      );
      if (konversi) {
        const totalAsli = hitungTotalNota(input.qty, input.hargaSatuan);
        qtyBaku = konversiKeSatuanBaku(input.qty, konversi.faktorKeSatuanBaku);
        satuanBaku = bahan.satuanBaku;
        hargaSatuanBaku = qtyBaku > 0 ? Math.round(totalAsli / qtyBaku) : input.hargaSatuan;
        const catatanKonversi = `[Konversi otomatis: ${input.qty} ${input.satuan} -> ${qtyBaku} ${satuanBaku}]`;
        keteranganFinal = keteranganFinal ? `${keteranganFinal} ${catatanKonversi}` : catatanKonversi;
      }
    }
  }

  const total = hitungTotalNota(qtyBaku, hargaSatuanBaku);

  // 4. Kunci transaksi pada cakupan (dapur + tanggal + pemasok) agar nomor nota tidak pernah ganda
  const isKoperasi = pemasok.pihakBerelasi || pemasok.jenis === "KOPERASI";
  const yyyymmdd = formatTanggalKompak(input.tglBelanja);
  const lockScope = `nota:${dapurKode}:${yyyymmdd}:${pemasokKode}`;
  await acquireNotaAdvisoryLock(tx, lockScope);

  let noNotaFinal = input.noNota?.trim() || "";
  if (noNotaFinal) {
    if (!isKoperasi) {
      noNotaFinal = noNotaFinal.toUpperCase();
    }
    if (!validateNoNota(noNotaFinal, isKoperasi)) {
      throw new NotaDomainError(
        isKoperasi
          ? `Nomor faktur koperasi "${noNotaFinal}" tidak valid.`
          : `Format no_nota harus DAPUR-YYYYMMDD-SUP-###-## (contoh: ${dapurKode}-${yyyymmdd}-${pemasokKode}-01).`,
        400
      );
    }
    const sudahAda = await tx.nota.findUnique({
      where: { noNota: noNotaFinal },
      select: { id: true },
    });
    if (sudahAda) {
      throw new NotaDomainError(`Nomor nota ${noNotaFinal} sudah terdaftar. Tidak boleh ganda.`, 409);
    }
  } else {
    const prefix = `${dapurKode}-${yyyymmdd}-${pemasokKode}-`;
    const existingNos = await tx.nota.findMany({
      where: { noNota: { startsWith: prefix } },
      select: { noNota: true },
    });
    let maxSeq = 0;
    for (const row of existingNos) {
      const suffix = row.noNota.slice(prefix.length);
      const m = /^(\d+)/.exec(suffix);
      if (m) {
        const num = Number(m[1]);
        if (num > maxSeq) maxSeq = num;
      }
    }
    noNotaFinal = formatNoNotaStandar(dapurKode, input.tglBelanja, pemasokKode, maxSeq + 1);
  }

  // 5. Hitung tgl_input otomatis & status keterlambatan > 2 hari di server
  const tglBelanjaDate = new Date(`${input.tglBelanja}T00:00:00.000Z`);
  const tglInputNow = new Date();
  const { selisihHariInput, isTelat } = hitungKeterlambatanNota(tglBelanjaDate, tglInputNow);

  const created = await tx.nota.create({
    data: {
      noNota: noNotaFinal,
      tglBelanja: tglBelanjaDate,
      tglInput: tglInputNow,
      isTelat,
      selisihHariInput,
      periodeId: periode.id,
      dapurId: dapur.id,
      pemasokId: pemasok.id,
      bahanId: bahan?.id || null,
      posBiayaId: posBiaya.id,
      uraian: input.uraian.trim(),
      qty: qtyBaku,
      satuan: satuanBaku,
      hargaSatuan: hargaSatuanBaku,
      total,
      jenis: input.jenis,
      pencatatId: input.user.userId,
      pencatatPeran: input.user.role,
      status: input.status,
      keterangan: keteranganFinal,
      idempotencyKey: input.idempotencyKey || null,
      importBatchId: input.importBatchId || null,
    },
    include: notaDetailInclude,
  });

  return { nota: created, duplicate: false };
}

/**
 * Include standar untuk respons API Nota — sengaja TIDAK memuat NotaBukti.data (bytea)
 * agar daftar nota tetap ringan dan foto bukti hanya disajikan lewat endpoint privat.
 */
export const notaDetailInclude = {
  periode: { select: { id: true, kode: true, tanggalMulai: true, tanggalSelesai: true } },
  dapur: { select: { id: true, kode: true, namaResmi: true, sppgId: true } },
  pemasok: { select: { id: true, kode: true, nama: true, jenis: true, pihakBerelasi: true } },
  bahan: { select: { id: true, kode: true, kelompok: true, satuanBaku: true } },
  posBiaya: { select: { id: true, kode: true, nama: true, kelompokPos: true, lpdhSheet: true } },
  pencatat: { select: { id: true, name: true, role: true } },
  buktiList: {
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true },
    orderBy: { createdAt: "desc" as const },
  },
  koreksiList: {
    select: { id: true, noNota: true, total: true, alasanKoreksi: true, createdAt: true },
    orderBy: { createdAt: "asc" as const },
  },
} satisfies Prisma.NotaInclude;
