import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { FinActor, FinParams, FinResult } from "./context";
import { kunciRuangNomor, listDapurRows, logFinActivity, ruangDapur } from "./context";
import { ikatBerkasUnggahanSendiri } from "./berkas-ikat";
import {
  bacaRincian,
  idUnik,
  nilaiLPDH,
  nowTimestamp,
  rupiah,
} from "./constants";

export interface PeriodeDto {
  id: string;
  dapur: string;
  periode_no: number;
  tanggal_mulai: string;
  tanggal_akhir: string;
  penerima: number;
  saldoVA: number;
  saldoPettyAwal: number;
  status: string;
  /** Penanda versi untuk menolak suntingan dari formulir yang sudah basi. */
  updated_at?: string;
}

export interface TxDto {
  seq: number;
  id: string;
  dapur: string;
  tanggal: string;
  no_bukti: string;
  jenis: string;
  kategori: string;
  uraian: string;
  sumber: string;
  riil: number;
  unriil: number;
  bukti_url: string;
  created_at: string;
  created_by: string;
  periode_id: string;
  pengajuan_item_id: string;
}

export interface PengajuanItemDto {
  id: string;
  pengajuan_id: string;
  dapur: string;
  periode_id: string;
  urut: number;
  jenis: string;
  kategori: string;
  uraian: string;
  nominal: number;
  penerima_id: string;
  penerima_nama: string;
  bank: string;
  no_rek: string;
  susulan: boolean;
  status: string;
  catatan: string;
  putaran: number;
  decided_at: string;
  decided_by: string;
  transaksi_id: string;
  created_at: string;
  rincian: ReturnType<typeof bacaRincian>;
  nota_url: string;
  nota_no: string;
  rencana_riil: number;
  biaya_admin: number;
  penerima_baru?: boolean;
  rek_berubah?: { dari: string; ke: string };
  decided_by_nama?: string;
}

export function mapPeriode(r: {
  id: string;
  dapurId: string;
  periodeNo: number;
  tanggalMulai: string;
  tanggalAkhir: string;
  penerima: number;
  saldoVaAwal: number;
  saldoPettyAwal: number;
  status: string;
  updatedAt?: string;
}): PeriodeDto {
  return {
    id: r.id,
    dapur: r.dapurId,
    periode_no: r.periodeNo,
    tanggal_mulai: r.tanggalMulai,
    tanggal_akhir: r.tanggalAkhir,
    penerima: r.penerima,
    saldoVA: r.saldoVaAwal,
    saldoPettyAwal: r.saldoPettyAwal,
    status: String(r.status || "AKTIF").toUpperCase(),
    ...(r.updatedAt !== undefined ? { updated_at: r.updatedAt } : {}),
  };
}

export function mapTx(t: {
  seq: number;
  id: string;
  dapurId: string;
  tanggal: string;
  noBukti: string;
  jenis: string;
  kategori: string;
  uraian: string;
  sumber: string;
  riil: number;
  unriil: number;
  buktiUrl: string;
  createdAt: string;
  createdBy: string;
  periodeId: string;
  pengajuanItemId: string;
}): TxDto {
  return {
    seq: t.seq,
    id: t.id,
    dapur: t.dapurId,
    tanggal: t.tanggal,
    no_bukti: t.noBukti || "",
    jenis: t.jenis,
    kategori: t.kategori,
    uraian: t.uraian,
    sumber: t.sumber,
    riil: t.riil,
    unriil: t.unriil,
    bukti_url: t.buktiUrl || "",
    created_at: t.createdAt || "",
    created_by: t.createdBy || "",
    periode_id: t.periodeId || "",
    pengajuan_item_id: t.pengajuanItemId || "",
  };
}

export function mapPengajuanItem(i: {
  id: string;
  pengajuanId: string;
  dapurId: string;
  periodeId: string;
  urut: number;
  jenis: string;
  kategori: string;
  uraian: string;
  nominal: number;
  penerimaId: string;
  penerimaNama: string;
  bank: string;
  noRek: string;
  susulan: boolean;
  status: string;
  catatan: string;
  putaran: number;
  decidedAt: string;
  decidedBy: string;
  transaksiId: string;
  createdAt: string;
  rincianBahan: string;
  notaUrl: string;
  notaNo: string;
  rencanaRiil: number;
  biayaAdmin: number;
}): PengajuanItemDto {
  return {
    id: i.id,
    pengajuan_id: i.pengajuanId,
    dapur: i.dapurId,
    periode_id: i.periodeId,
    urut: i.urut,
    jenis: i.jenis,
    kategori: i.kategori,
    uraian: i.uraian,
    nominal: i.nominal,
    penerima_id: i.penerimaId,
    penerima_nama: i.penerimaNama,
    bank: i.bank || "",
    no_rek: i.noRek || "",
    susulan: i.susulan,
    status: i.status,
    catatan: i.catatan || "",
    putaran: i.putaran || 1,
    decided_at: i.decidedAt || "",
    decided_by: i.decidedBy || "",
    transaksi_id: i.transaksiId || "",
    created_at: i.createdAt || "",
    rincian: bacaRincian(i.rincianBahan),
    nota_url: i.notaUrl || "",
    nota_no: i.notaNo || "",
    rencana_riil: i.rencanaRiil > 0 ? i.rencanaRiil : i.nominal,
    biaya_admin: i.biayaAdmin || 0,
  };
}

export async function readAllPeriodeDb(dapurId?: string | null): Promise<PeriodeDto[]> {
  const rows = await prisma.finPeriode.findMany({
    where: dapurId ? { dapurId } : undefined,
    orderBy: [{ tanggalMulai: "desc" }],
  });
  return rows.map(mapPeriode);
}

export async function findPeriodeCoveringDateDb(
  dapurId: string,
  tanggal: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<PeriodeDto | null> {
  const row = await db.finPeriode.findFirst({
    where: {
      dapurId,
      status: "AKTIF",
      tanggalMulai: { lte: tanggal },
      tanggalAkhir: { gte: tanggal },
    },
  });
  return row ? mapPeriode(row) : null;
}

/** db: berikan klien transaksi bila saldo dibaca di bawah kunci dapur (review kedua, periode.ts:574). */
export async function computeVADb(
  dapurId: string,
  periode: PeriodeDto,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  const [vaTopups, pettyTopups, txRows, disetujuiItems] = await Promise.all([
    db.finVATopup.findMany({ where: { dapurId, periodeId: periode.id } }),
    db.finPettyTopup.findMany({ where: { dapurId, periodeId: periode.id } }),
    db.finTransaksi.findMany({
      where: { dapurId, periodeId: periode.id, sumber: "VA" },
      select: { riil: true, unriil: true },
    }),
    db.finPengajuanItem.findMany({
      where: { dapurId, periodeId: periode.id, status: "DISETUJUI" },
      select: { nominal: true, biayaAdmin: true },
    }),
  ]);

  const saldoVATotal = periode.saldoVA + vaTopups.reduce((s, t) => s + t.jumlah, 0);
  const pengeluaranVA = txRows.reduce((s, t) => s + nilaiLPDH(t), 0);
  const totalPetty = pettyTopups.reduce((s, t) => s + t.jumlah, 0);
  const sisaVA = saldoVATotal - pengeluaranVA - totalPetty;
  const komitmen = disetujuiItems.reduce((s, i) => s + i.nominal + (i.biayaAdmin || 0), 0);

  return {
    periode_id: periode.id,
    sisaVA,
    komitmen,
    tersedia: sisaVA - komitmen,
  };
}

// Peran yang terikat ke satu dapur tidak boleh memilih dapur lain lewat parameter.
function dapurTerikat(me: FinActor): boolean {
  return me.role === "akuntan" || me.role === "pic" || me.role === "aslap";
}
function dapurBaca(me: FinActor, p: FinParams): string {
  if (dapurTerikat(me)) return me.dapur || "";
  return String(p.dapur || me.dapur || "");
}

// ── Periode Actions ───────────────────────────────────────────

export async function getPeriodeList(me: FinActor, p: FinParams): Promise<FinResult> {
  let targetDapur: string[] = [];
  // Aslap juga terikat ke dapurnya (review ketiga, periode.ts:266).
  if (me.role === "akuntan" || me.role === "pic" || me.role === "aslap") {
    targetDapur = me.dapur ? [me.dapur] : [];
  } else {
    const scope = String(p.scope || "ALL");
    targetDapur =
      scope && scope !== "ALL" ? [scope] : (await listDapurRows()).map((d) => d.id);
  }
  const rows = await prisma.finPeriode.findMany({
    where: { dapurId: { in: targetDapur } },
    orderBy: [{ tanggalMulai: "desc" }],
  });
  return { ok: true, data: rows.map(mapPeriode) };
}

export async function getActivePeriode(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = dapurBaca(me, p);
  if (!dapurId) return { ok: false, error: "dapur wajib" };
  const row = await prisma.finPeriode.findFirst({
    where: { dapurId, status: "AKTIF" },
  });
  if (!row) return { ok: true, data: null };

  const active = mapPeriode(row);
  const [pettyTopups, vaTopups, txRows] = await Promise.all([
    prisma.finPettyTopup.findMany({ where: { dapurId, periodeId: active.id } }),
    prisma.finVATopup.findMany({ where: { dapurId, periodeId: active.id } }),
    prisma.finTransaksi.findMany({
      where: { dapurId, periodeId: active.id },
      select: { sumber: true, riil: true, unriil: true },
    }),
  ]);

  const totalPettyTopup = pettyTopups.reduce((s, t) => s + t.jumlah, 0);
  const totalVATopup = vaTopups.reduce((s, t) => s + t.jumlah, 0);
  const saldoPettyTotal = active.saldoPettyAwal + totalPettyTopup;
  const pengeluaranVA = txRows
    .filter((t) => t.sumber === "VA")
    .reduce((s, t) => s + nilaiLPDH(t), 0);
  const pengeluaranPetty = txRows
    .filter((t) => t.sumber === "Petty Cash")
    .reduce((s, t) => s + t.riil, 0);

  const saldoVATotal = active.saldoVA + totalVATopup;
  const sisaVA = saldoVATotal - pengeluaranVA - totalPettyTopup;
  const sisaPetty = saldoPettyTotal - pengeluaranPetty;

  return {
    ok: true,
    data: {
      ...active,
      totalPettyTopup,
      totalVATopup,
      pettyTopupCount: pettyTopups.length,
      vaTopupCount: vaTopups.length,
      saldoPettyTotal,
      pengeluaranVA,
      pengeluaranPetty,
      saldoVATotal,
      sisaVA,
      sisaPetty,
      sisaTotal: sisaVA + sisaPetty,
    },
  };
}

/** Benar bila teks berbentuk YYYY-MM-DD dan tanggal itu ada di kalender (2026-02-30 ditolak). */
export function tanggalKalender(t: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
  const d = new Date(`${t}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === t;
}

export async function addPeriode(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const dapurId = me.dapur;
  const tanggalMulai = String(p.tanggal_mulai || "").substring(0, 10);
  const tanggalAkhir = String(p.tanggal_akhir || "").substring(0, 10);
  if (!dapurId || !tanggalMulai || !tanggalAkhir) {
    return { ok: false, error: "Field wajib kosong" };
  }
  if (!tanggalKalender(tanggalMulai) || !tanggalKalender(tanggalAkhir)) {
    return { ok: false, error: "Tanggal periode tidak valid (format YYYY-MM-DD)" };
  }
  if (tanggalMulai >= tanggalAkhir) {
    return { ok: false, error: "Tanggal mulai harus sebelum tanggal akhir" };
  }

  const saldoVA = Number(p.saldoVA) || 0;
  const saldoPetty = Number(p.saldoPettyAwal) || 0;
  if (!Number.isFinite(saldoVA) || saldoVA < 0 || !Number.isFinite(saldoPetty) || saldoPetty < 0) {
    return { ok: false, error: "Saldo awal tidak valid" };
  }

  const id = idUnik("PR");
  let nextNo = 0;
  // Dibaca ulang dan ditulis di bawah kunci dapur: dua permintaan bersamaan tidak
  // bisa sama-sama membuka periode AKTIF dengan nomor yang sama (temuan 28).
  const gagal = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(dapurId));
    const existing = (await db.finPeriode.findMany({ where: { dapurId } })).map(mapPeriode);
    if (existing.some((r) => r.status === "AKTIF")) {
      return "Masih ada periode AKTIF. Tutup periode sebelumnya dulu.";
    }
    for (const r of existing) {
      if (!(tanggalAkhir < r.tanggal_mulai || tanggalMulai > r.tanggal_akhir)) {
        return `Rentang tanggal overlap dengan Periode ${r.periode_no}`;
      }
    }
    nextNo = existing.reduce((m, r) => Math.max(m, r.periode_no), 0) + 1;
    await db.finPeriode.create({
    data: {
      id,
      dapurId,
      periodeNo: nextNo,
      tanggalMulai,
      tanggalAkhir,
      penerima: Math.round(Number(p.penerima) || 0),
      saldoVaAwal: saldoVA,
      saldoPettyAwal: saldoPetty,
      status: "AKTIF",
      createdAt: nowTimestamp(),
      createdBy: me.id,
    },
    });
    return "";
  });
  if (gagal) return { ok: false, error: gagal };
  await logFinActivity(me.id, "addPeriode", id);
  return { ok: true, data: { id, periode_no: nextNo } };
}

export async function updatePeriode(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const id = String(p.id || "");
  if (!id) return { ok: false, error: "id wajib" };

  const cur = await prisma.finPeriode.findUnique({ where: { id } });
  if (!cur) return { ok: false, error: "Periode tidak ditemukan" };
  if (!me.dapur || cur.dapurId !== me.dapur) return { ok: false, error: "Bukan periode dapur Anda" };
  if (cur.status.toUpperCase() !== "AKTIF") return { ok: false, error: "Periode sudah ditutup" };

  for (const k of ["tanggal_mulai", "tanggal_akhir"] as const) {
    if (p[k] && !tanggalKalender(String(p[k]).substring(0, 10))) {
      return { ok: false, error: "Tanggal periode tidak valid (format YYYY-MM-DD)" };
    }
  }
  const saldoDiminta =
    p.saldoVA !== undefined && p.saldoVA !== "" ? Number(p.saldoVA) : null;
  if (saldoDiminta !== null && (!Number.isFinite(saldoDiminta) || saldoDiminta < 0)) {
    return { ok: false, error: "Saldo awal VA tidak valid" };
  }
  // Penyunting wajib mengirim versi dan isi periode yang ia buka (review kelima,
  // KeuanganWorkspace.jsx:688), supaya simpanan usang tidak menimpa perubahan orang lain.
  if (p.dimuat === undefined || p.awal === undefined) {
    return { ok: false, error: "Formulir periode usang. Muat ulang halaman, lalu ulangi." };
  }
  const dimuat = String(p.dimuat);
  let awal: Record<string, unknown> | null = null;
  try {
    awal = JSON.parse(String(p.awal));
  } catch {
    awal = null;
  }
  if (!awal || typeof awal !== "object") return { ok: false, error: "Formulir periode usang. Muat ulang halaman, lalu ulangi." };

  // Semua pemeriksaan memakai baris yang dibaca di bawah kunci dapur, supaya top-up,
  // transaksi, atau suntingan lain yang masuk bersamaan tidak lolos (review ketiga,
  // periode.ts:425 dan 467). Kolom yang tidak dikirim memakai nilai baris terkunci itu.
  let saldoLama = cur.saldoVaAwal;
  let saldoBaru = cur.saldoVaAwal;
  const gagalSimpan = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(cur.dapurId));
    const kini = await db.finPeriode.findUnique({ where: { id } });
    if (!kini || kini.status.toUpperCase() !== "AKTIF") return "Periode sudah ditutup";
    const isiKini = {
      tanggal_mulai: kini.tanggalMulai,
      tanggal_akhir: kini.tanggalAkhir,
      penerima: Number(kini.penerima) || 0,
      saldoVA: Number(kini.saldoVaAwal) || 0,
      saldoPettyAwal: Number(kini.saldoPettyAwal) || 0,
    };
    const isiBeda = (Object.keys(isiKini) as (keyof typeof isiKini)[]).some(
      (k) => String(awal![k] ?? "") !== String(isiKini[k]),
    );
    if (dimuat !== (kini.updatedAt || "") || isiBeda) {
      return "Periode ini baru saja diubah orang lain. Tutup formulir, muat ulang, lalu ulangi.";
    }

    const tMulai = p.tanggal_mulai ? String(p.tanggal_mulai).substring(0, 10) : kini.tanggalMulai;
    const tAkhir = p.tanggal_akhir ? String(p.tanggal_akhir).substring(0, 10) : kini.tanggalAkhir;
    // Kedua batas hasil akhir harus tanggal kalender yang sah, termasuk batas yang tidak
    // dikirim (misalnya 2026-02-30 dari impor Sheet), supaya rentang tidak sah tidak
    // tersimpan ulang; batas pengganti yang sah tetap bisa memperbaikinya (review kelima, periode.ts:437).
    if (!tanggalKalender(tMulai) || !tanggalKalender(tAkhir)) {
      return "Tanggal periode tersimpan tidak valid. Isi ulang tanggal mulai dan tanggal akhir.";
    }
    if (tMulai >= tAkhir) return "Tanggal mulai harus sebelum tanggal akhir";
    if (tMulai !== kini.tanggalMulai || tAkhir !== kini.tanggalAkhir) {
      // Rentang baru tidak boleh menimpa periode lain dapur ini (temuan 24)...
      const lain = await db.finPeriode.findMany({
        where: { dapurId: kini.dapurId, NOT: { id } },
      });
      const tabrak = lain.find((r) => !(tAkhir < r.tanggalMulai || tMulai > r.tanggalAkhir));
      if (tabrak) return `Rentang tanggal overlap dengan Periode ${tabrak.periodeNo}`;
      // ...dan tidak boleh mengeluarkan catatan yang sudah ada di periode ini (temuan 33).
      const diLuar = { periodeId: id, OR: [{ tanggal: { lt: tMulai } }, { tanggal: { gt: tAkhir } }] };
      const [nTx, nVa, nPetty, nPg] = await Promise.all([
        db.finTransaksi.count({ where: diLuar }),
        db.finVATopup.count({ where: diLuar }),
        db.finPettyTopup.count({ where: diLuar }),
        db.finPengajuan.count({ where: diLuar }),
      ]);
      const n = nTx + nVa + nPetty + nPg;
      if (n > 0) {
        return `Ada ${n} catatan (transaksi/top-up/pengajuan) bertanggal di luar rentang baru. Rentang periode harus tetap mencakupnya.`;
      }
    }

    saldoLama = kini.saldoVaAwal;
    saldoBaru = saldoDiminta !== null ? saldoDiminta : kini.saldoVaAwal;
    if (saldoBaru !== saldoLama) {
      if (!String(p.alasan || "").trim()) return "Alasan perubahan saldo awal VA wajib diisi";
      const va = await computeVADb(kini.dapurId, mapPeriode(kini), db);
      const tersediaBaru = va.tersedia + (saldoBaru - saldoLama);
      if (tersediaBaru < 0) {
        return `Saldo awal terlalu kecil: VA tersedia akan minus ${rupiah(-tersediaBaru)} (sudah terpakai/disetujui ${rupiah(saldoLama - va.tersedia)}).`;
      }
    }
    await db.finPeriode.update({
      where: { id },
      data: {
        tanggalMulai: tMulai,
        tanggalAkhir: tAkhir,
        penerima:
          p.penerima !== undefined
            ? Math.round(Number(p.penerima) || 0)
            : kini.penerima,
        saldoVaAwal: saldoBaru,
        saldoPettyAwal:
          p.saldoPettyAwal !== undefined
            ? Number(p.saldoPettyAwal) || 0
            : kini.saldoPettyAwal,
        updatedAt: nowTimestamp(),
        updatedBy: me.id,
      },
    });
    return "";
  });
  if (gagalSimpan) return { ok: false, error: gagalSimpan };

  await logFinActivity(me.id, "updatePeriode", id);
  if (saldoBaru !== saldoLama) {
    await logFinActivity(
      me.id,
      "ubahSaldoAwalVA",
      `${id}: ${rupiah(saldoLama)} -> ${rupiah(saldoBaru)} | ${String(p.alasan).trim()}`
    );
  }
  return { ok: true };
}

export async function closePeriode(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const id = String(p.id || "");
  if (!id) return { ok: false, error: "id wajib" };
  const cur = await prisma.finPeriode.findUnique({ where: { id } });
  if (!cur) return { ok: false, error: "Periode tidak ditemukan" };
  if (!me.dapur || cur.dapurId !== me.dapur) return { ok: false, error: "Bukan periode dapur Anda" };
  if (cur.status.toUpperCase() !== "AKTIF") return { ok: false, error: "Periode sudah ditutup" };

  // Tutup hanya bila masih AKTIF dan milik dapur ini (cek ulang saat menulis), di bawah
  // kunci dapur yang juga diambil semua penulis periode (top-up, pengajuan, realisasi),
  // supaya tidak ada tulisan yang masuk setelah periode ditutup.
  const dapurId = me.dapur;
  const res = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(dapurId));
    return db.finPeriode.updateMany({
      where: { id, dapurId, status: cur.status },
      data: { status: "DITUTUP", updatedAt: nowTimestamp(), updatedBy: me.id },
    });
  });
  if (res.count !== 1) return { ok: false, error: "Periode berubah saat diproses. Muat ulang lalu coba lagi." };
  await logFinActivity(me.id, "closePeriode", id);
  return { ok: true };
}

export async function deletePeriode(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const id = String(p.id || "");
  if (!id) return { ok: false, error: "id wajib" };

  const cur = await prisma.finPeriode.findUnique({ where: { id } });
  if (!cur) return { ok: false, error: "Periode tidak ditemukan" };

  // Pengajuan menyimpan id transaksi hasil realisasi. Menghapus transaksinya saja akan
  // meninggalkan baris TEREALISASI yang menunjuk ke transaksi yang sudah tidak ada (temuan 26).
  const [nPg, nItem] = await Promise.all([
    prisma.finPengajuan.count({ where: { periodeId: id } }),
    prisma.finPengajuanItem.count({ where: { periodeId: id } }),
  ]);
  if (nPg + nItem > 0) {
    return {
      ok: false,
      error: `Periode ini punya ${nPg} pengajuan (${nItem} baris). Periode yang sudah dipakai pengajuan tidak bisa dihapus.`,
    };
  }

  // Hitung ulang pengajuan di bawah kunci dapur yang juga diambil saat membuat pengajuan,
  // supaya pengajuan baru tidak tertinggal tanpa periode (review kedua, periode.ts:496).
  const hasil = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(cur.dapurId));
    const n =
      (await db.finPengajuan.count({ where: { periodeId: id } })) +
      (await db.finPengajuanItem.count({ where: { periodeId: id } }));
    if (n > 0) return null;
    const t = await db.finTransaksi.deleteMany({ where: { periodeId: id } });
    const v = await db.finVATopup.deleteMany({ where: { periodeId: id } });
    const pt = await db.finPettyTopup.deleteMany({ where: { periodeId: id } });
    await db.finPeriode.delete({ where: { id } });
    return [t, v, pt] as const;
  });
  if (!hasil) {
    return {
      ok: false,
      error: "Periode ini baru saja dipakai pengajuan dan tidak bisa dihapus.",
    };
  }
  const [txDel, vaDel, pettyDel] = hasil;

  await logFinActivity(
    me.id,
    "deletePeriode",
    `${id} (tx:${txDel.count} va:${vaDel.count} petty:${pettyDel.count})`
  );
  return {
    ok: true,
    data: {
      periode_no: cur.periodeNo,
      txDeleted: txDel.count,
      vaDeleted: vaDel.count,
      pettyDeleted: pettyDel.count,
    },
  };
}

// ── Topup Actions ─────────────────────────────────────────────

export async function getPettyTopups(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = dapurBaca(me, p);
  if (!dapurId) return { ok: false, error: "dapur wajib" };
  const periodeId = p.periode_id ? String(p.periode_id) : undefined;
  const rows = await prisma.finPettyTopup.findMany({
    where: { dapurId, ...(periodeId ? { periodeId } : {}) },
    orderBy: [{ tanggal: "desc" }],
  });
  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      dapur: r.dapurId,
      periode_id: r.periodeId,
      tanggal: r.tanggal,
      jumlah: r.jumlah,
      keterangan: r.keterangan,
      created_at: r.createdAt,
      created_by: r.createdBy,
    })),
  };
}

export async function addPettyTopup(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const dapurId = me.dapur;
  const tanggal = String(p.tanggal || "").substring(0, 10);
  const jumlah = Number(p.jumlah);
  if (!dapurId || !tanggal || !p.jumlah) return { ok: false, error: "Field wajib kosong" };
  if (!Number.isFinite(jumlah) || jumlah <= 0) {
    return { ok: false, error: "Jumlah top-up harus angka lebih dari 0" };
  }

  const id = idUnik("PT");
  let periodeId = "";
  // Cek saldo dan simpan di bawah kunci dapur, supaya dua top-up bersamaan tidak
  // sama-sama lolos dari saldo yang sama (temuan 34). Saldo dihitung setelah
  // dikurangi pengajuan yang sudah disetujui tapi belum dibayar (temuan 29).
  const gagal = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(dapurId));
    // Periode aktif dibaca di bawah kunci yang sama dengan tutup periode, supaya top-up
    // tidak masuk ke periode yang baru saja ditutup (review kedua, periode.ts:565).
    const periode = await findPeriodeCoveringDateDb(dapurId, tanggal, db);
    if (!periode) return "Tanggal di luar periode aktif";
    periodeId = periode.id;
    const va = await computeVADb(dapurId, periode, db);
    if (jumlah > va.tersedia) {
      return va.tersedia < va.sisaVA
        ? `Saldo VA tidak cukup. Sisa VA ${rupiah(va.sisaVA)}, tetapi ${rupiah(va.sisaVA - va.tersedia)} sudah terikat pengajuan yang disetujui. Yang bisa dipindah: ${rupiah(Math.max(0, va.tersedia))}.`
        : `Saldo VA tidak cukup. Sisa VA: ${rupiah(va.sisaVA)}`;
    }
    await db.finPettyTopup.create({
    data: {
      id,
      dapurId,
      periodeId: periode.id,
      tanggal,
      jumlah,
      keterangan: String(p.keterangan || ""),
      createdAt: nowTimestamp(),
      createdBy: me.id,
    },
    });
    return "";
  });
  if (gagal) return { ok: false, error: gagal };
  await logFinActivity(me.id, "addPettyTopup", id);
  return { ok: true, data: { id, periode_id: periodeId } };
}

export async function getVATopups(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = dapurBaca(me, p);
  if (!dapurId) return { ok: false, error: "dapur wajib" };
  const periodeId = p.periode_id ? String(p.periode_id) : undefined;
  const rows = await prisma.finVATopup.findMany({
    where: { dapurId, ...(periodeId ? { periodeId } : {}) },
    orderBy: [{ tanggal: "desc" }],
  });
  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      dapur: r.dapurId,
      periode_id: r.periodeId,
      tanggal: r.tanggal,
      jumlah: r.jumlah,
      keterangan: r.keterangan,
      created_at: r.createdAt,
      created_by: r.createdBy,
      no_sp2d: r.noSp2d,
      no_kuitansi: r.noKuitansi,
      bukti_url: r.buktiUrl,
    })),
  };
}

export async function addVATopup(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const dapurId = me.dapur;
  const tanggal = String(p.tanggal || "").substring(0, 10);
  const jumlah = Number(p.jumlah);
  if (!dapurId || !tanggal || !p.jumlah) return { ok: false, error: "Field wajib kosong" };
  if (!Number.isFinite(jumlah) || jumlah <= 0) {
    return { ok: false, error: "Jumlah top-up harus angka lebih dari 0" };
  }

  const bukti = String(p.bukti_url || "").trim();
  if (bukti && !/^https:\/\//.test(bukti)) {
    return { ok: false, error: "Link bukti terima harus diawali https://" };
  }

  const id = idUnik("VT");
  const periode = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangDapur(dapurId));
    const per = await findPeriodeCoveringDateDb(dapurId, tanggal, db);
    if (!per) return null;
    await db.finVATopup.create({
      data: {
        id,
        dapurId,
        periodeId: per.id,
        tanggal,
        jumlah,
        keterangan: String(p.keterangan || ""),
        createdAt: nowTimestamp(),
        createdBy: me.id,
        noSp2d: String(p.no_sp2d || "").trim(),
        noKuitansi: String(p.no_kuitansi || "").trim(),
        buktiUrl: bukti,
      },
    });
    if (bukti) await ikatBerkasUnggahanSendiri(db, me, bukti, dapurId);
    return per;
  });
  if (!periode) return { ok: false, error: "Tanggal di luar periode aktif" };
  await logFinActivity(me.id, "addVATopup", id);
  return { ok: true, data: { id, periode_id: periode.id } };
}

// ── Dapur / SPPG CRUD Actions ─────────────────────────────────

export async function getDapur(): Promise<FinResult> {
  const rows = await listDapurRows();
  return {
    ok: true,
    data: rows.map((d) => ({
      id: d.id,
      nama: d.nama,
      alamat: d.alamat,
      kode: d.kode,
      telepon: d.telepon,
      email: d.email,
    })),
  };
}

export async function addDapur(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const nama = String(p.nama || "").trim();
  if (!nama) return { ok: false, error: "Nama dapur wajib" };

  // ID dapur keuangan tidak pernah dipakai ulang: catatan keuangan dan log dapur yang
  // dihapus masih memakai ID lamanya (review kedua, periode.ts:691). Nomor tertinggi
  // diambil dari dapur yang ada, semua tabel keuangan, dan log "addDapur", di bawah kunci.
  const id = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, "fin:dapur-id");
    const nomor = (s: string | null | undefined) => {
      const m = String(s || "").match(/^D(\d+)$/);
      return m ? parseInt(m[1], 10) : 0;
    };
    const [sppgs, terpakai, log] = await Promise.all([
      db.sppg.findMany({ select: { finDapurId: true } }),
      // Semua tabel keuangan yang menyimpan ID dapur, termasuk identitas LPDH dan rekening.
      db.$queryRaw<{ id: string }[]>`
        SELECT DISTINCT "dapurId" AS id FROM "FinPeriode"
        UNION SELECT DISTINCT "dapurId" FROM "FinTransaksi"
        UNION SELECT DISTINCT "dapurId" FROM "FinPengajuan"
        UNION SELECT DISTINCT "dapurId" FROM "FinPengajuanItem"
        UNION SELECT DISTINCT "dapurId" FROM "FinVATopup"
        UNION SELECT DISTINCT "dapurId" FROM "FinPettyTopup"
        UNION SELECT DISTINCT "dapurId" FROM "FinIdentitasLPDH"
        UNION SELECT DISTINCT "dapurId" FROM "FinDataPenerima"
        UNION SELECT DISTINCT "dapurId" FROM "FinLPDHHarian"
        UNION SELECT DISTINCT "dapurId" FROM "FinLPDHSaldo"
        UNION SELECT DISTINCT "dapurId" FROM "FinRelawanBayar"
        UNION SELECT DISTINCT "dapurId" FROM "FinInsentifBayar"
        UNION SELECT DISTINCT "dapurId" FROM "FinRencanaOps"
        UNION SELECT DISTINCT "dapurId" FROM "FinKwitansiHarian"
        UNION SELECT DISTINCT "dapurId" FROM "FinKwitansiFile"
        UNION SELECT DISTINCT "dapurId" FROM "FinBerkas"
        UNION SELECT DISTINCT "dapurId" FROM "FinPerubahanTx"`,
      db.finAuditLog.findMany({ where: { action: "addDapur" }, select: { reference: true } }),
    ]);
    let maxNum = 0;
    for (const x of sppgs) maxNum = Math.max(maxNum, nomor(x.finDapurId));
    for (const x of terpakai) maxNum = Math.max(maxNum, nomor(x.id));
    for (const x of log) maxNum = Math.max(maxNum, nomor(x.reference));
    const idBaru = "D" + String(maxNum + 1).padStart(3, "0");
    const kodeBaru = String(p.kode || "").toUpperCase().trim() || idBaru;
    await db.sppg.create({
      data: {
        code: `SPPG-${kodeBaru}-${idBaru}`,
        finDapurId: idBaru,
        finKode: kodeBaru,
        name: nama,
        region: "Jawa Barat",
        address: String(p.alamat || "").trim() || "-",
        phone: String(p.telepon || "").trim() || null,
        email: String(p.email || "").trim() || null,
        headName: `PIC ${nama}`,
        nutritionistName: `Ahli Gizi ${nama}`,
        letterheadNote: `Satuan Pelayanan Pemenuhan Gizi — ${nama}`,
      },
    });
    // Pemesanan ID ditulis di transaksi yang sama dengan pembuatan dapur, jadi tidak bisa
    // hilang seperti log biasa yang boleh gagal (review ketiga, periode.ts:767).
    await db.finAuditLog.create({
      data: { timestamp: nowTimestamp(), userId: me.id, action: "addDapur", reference: idBaru },
    });
    return idBaru;
  });
  return { ok: true, data: { id } };
}

export async function updateDapur(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const id = String(p.id || "");
  const nama = String(p.nama || "").trim();
  if (!id || !nama) return { ok: false, error: "id & nama wajib" };

  const cur = await prisma.sppg.findUnique({ where: { finDapurId: id } });
  if (!cur) return { ok: false, error: "Dapur tidak ditemukan" };

  await prisma.sppg.update({
    where: { id: cur.id },
    data: {
      name: nama,
      ...(p.alamat !== undefined ? { address: String(p.alamat) } : {}),
      ...(p.kode !== undefined ? { finKode: String(p.kode || "").toUpperCase().trim() } : {}),
      ...(p.telepon !== undefined ? { phone: String(p.telepon || "").trim() || null } : {}),
      ...(p.email !== undefined ? { email: String(p.email || "").trim() || null } : {}),
    },
  });
  await logFinActivity(me.id, "updateDapur", id);
  return { ok: true };
}

export async function updateIdentitasDapur(me: FinActor, p: FinParams): Promise<FinResult> {
  let dapurId = "";
  if (me.role === "akuntan") dapurId = me.dapur;
  else if (me.role === "admin") dapurId = String(p.id || "");
  else return { ok: false, error: "Hanya akuntan atau admin" };

  const nama = String(p.nama || "").trim();
  if (!nama) return { ok: false, error: "Nama dapur wajib diisi" };
  if (nama.length > 60) return { ok: false, error: "Nama dapur maksimal 60 karakter" };
  const alamat = String(p.alamat || "").trim();
  if (alamat.length > 200) return { ok: false, error: "Alamat maksimal 200 karakter" };
  const telepon = String(p.telepon || "").trim();
  if (telepon && !/^[0-9+()\-\s]{6,20}$/.test(telepon)) {
    return { ok: false, error: "Nomor telepon tidak valid" };
  }
  const email = String(p.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Email tidak valid" };
  }

  const cur = await prisma.sppg.findUnique({ where: { finDapurId: dapurId } });
  if (!cur) return { ok: false, error: "Dapur tidak ditemukan" };

  await prisma.sppg.update({
    where: { id: cur.id },
    data: { name: nama, address: alamat, phone: telepon || null, email: email || null },
  });
  await logFinActivity(me.id, "updateIdentitasDapur", `${dapurId}: ${cur.name} -> ${nama}`);
  return { ok: true };
}

export async function deleteDapur(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const id = String(p.id || "");
  if (!id) return { ok: false, error: "id wajib" };

  const cur = await prisma.sppg.findUnique({ where: { finDapurId: id } });
  if (!cur) return { ok: false, error: "Dapur tidak ditemukan" };

  const [userCount, txCount, ...keuLain] = await Promise.all([
    prisma.user.count({ where: { sppgId: cur.id } }),
    prisma.finTransaksi.count({ where: { dapurId: id } }),
    prisma.finPeriode.count({ where: { dapurId: id } }),
    prisma.finVATopup.count({ where: { dapurId: id } }),
    prisma.finPettyTopup.count({ where: { dapurId: id } }),
    prisma.finPengajuan.count({ where: { dapurId: id } }),
    prisma.finKwitansiHarian.count({ where: { dapurId: id } }),
  ]);
  if (userCount > 0) return { ok: false, error: "Masih ada user di dapur ini. Pindahkan dulu." };
  if (txCount > 0) return { ok: false, error: "Masih ada transaksi di dapur ini. Tidak bisa hapus." };
  // Id dapur bisa dipakai ulang oleh addDapur; jangan tinggalkan periode, top-up,
  // pengajuan, atau kwitansi yang nanti terbaca sebagai milik dapur baru (temuan 30).
  if (keuLain.some((n) => n > 0)) {
    return {
      ok: false,
      error: "Dapur ini masih punya periode, top-up, pengajuan, atau kwitansi. Tidak bisa hapus.",
    };
  }

  await prisma.sppg.delete({ where: { id: cur.id } });
  await logFinActivity(me.id, "deleteDapur", id);
  return { ok: true };
}
