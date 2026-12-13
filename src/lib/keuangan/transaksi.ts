import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fromFinRole, hashPassword, toFinRole, verifyPassword } from "@/lib/auth";
import type { FinActor, FinParams, FinResult } from "./context";
import {
  getUserDisplayMaps,
  kunciRuangNomor,
  listDapurRows,
  logFinActivity,
  NoBuktiBentrok,
  pastikanNoBuktiBebas,
  siapkanNoBuktiDb,
  tulisBukuKas,
  kunciBarisBukuKas,
  BukuKasBerubah,
} from "./context";
import {
  BIAYA_ADMIN_MAX,
  BIAYA_ADMIN_PREFIX,
  PW_MIN,
  SUB_BHP,
  TX_FIELDS_ALL,
  bacaJson,
  butuhRencanaRealisasi,
  idUnik,
  isFeeLink,
  isLinkedTx,
  kategoriSah,
  nilaiLPDH,
  normNB,
  nowTimestamp,
  rupiah,
} from "./constants";
import { mapPeriode, mapTx, readAllPeriodeDb, type TxDto } from "./periode";
import { ikatBerkasUnggahanSendiri } from "./berkas-ikat";

function txSnapshot(t: TxDto) {
  return {
    tanggal: t.tanggal,
    no_bukti: String(t.no_bukti || ""),
    jenis: t.jenis,
    kategori: t.kategori,
    uraian: t.uraian,
    sumber: t.sumber,
    riil: t.riil,
    unriil: t.unriil,
    bukti_url: t.bukti_url || "",
  };
}

/**
 * Status kepala dihitung dari baris-barisnya. Panggil di dalam transaksi yang
 * sama dengan perubahan baris: kepala dikunci dulu, jadi dua perubahan baris
 * bersamaan tidak saling menimpa status kepala dengan hasil yang usang.
 */
export async function refreshHeaderStatusDb(
  pengajuanId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
) {
  await db.$queryRaw`SELECT "id" FROM "FinPengajuan" WHERE "id" = ${pengajuanId} FOR UPDATE`;
  const items = await db.finPengajuanItem.findMany({
    where: { pengajuanId },
    select: { status: true },
  });
  const st = items.map((i) => i.status);
  let headerStatus = "SELESAI";
  if (st.includes("MENUNGGU_ADMIN")) headerStatus = "MENUNGGU_ADMIN";
  else if (st.includes("DIAJUKAN")) headerStatus = "MENUNGGU";
  else if (st.includes("REVISI")) headerStatus = "REVISI";

  await db.finPengajuan.updateMany({
    where: { id: pengajuanId },
    data: { status: headerStatus },
  });
}

// ── Transaksi Actions ─────────────────────────────────────────

export async function getTransaksi(me: FinActor, p: FinParams): Promise<FinResult> {
  let targetDapur: string[] = [];
  // Aslap juga terikat ke dapurnya (review ketiga, periode.ts:266).
  if (me.role === "akuntan" || me.role === "pic" || me.role === "aslap") {
    targetDapur = me.dapur ? [me.dapur] : [];
  } else {
    const scope = String(p.scope || "ALL");
    targetDapur =
      scope && scope !== "ALL" ? [scope] : (await listDapurRows()).map((d) => d.id);
  }
  const periodeId = p.periode_id ? String(p.periode_id) : undefined;
  const rows = await prisma.finTransaksi.findMany({
    where: {
      dapurId: { in: targetDapur },
      ...(periodeId ? { periodeId } : {}),
    },
    orderBy: [{ tanggal: "desc" }, { seq: "desc" }],
  });
  return { ok: true, data: rows.map(mapTx) };
}

export async function addTransaksi(): Promise<FinResult> {
  return {
    ok: false,
    error: "Fitur Input Darurat telah dihapus. Semua pengeluaran wajib melalui menu Pengajuan.",
  };
}

export async function updateTransaksi(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const id = String(p.id || "");
  if (!id) return { ok: false, error: "id wajib" };

  const tx = await prisma.finTransaksi.findUnique({ where: { id } });
  if (!tx) return { ok: false, error: "Transaksi tidak ditemukan" };
  if (tx.dapurId !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };

  const per = await prisma.finPeriode.findUnique({ where: { id: tx.periodeId } });
  if (!per || per.status.toUpperCase() !== "AKTIF") {
    return { ok: false, error: "Periode sudah ditutup, tidak bisa edit" };
  }
  // Transaksi tetap terikat ke periodenya, jadi tanggal barunya harus di dalam periode itu (temuan 19).
  if (p.tanggal !== undefined) {
    const tglBaru = String(p.tanggal).substring(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tglBaru)) return { ok: false, error: "Tanggal tidak valid" };
    if (tglBaru < per.tanggalMulai || tglBaru > per.tanggalAkhir) {
      return {
        ok: false,
        error: `Tanggal harus di dalam Periode ${per.periodeNo} (${per.tanggalMulai} s/d ${per.tanggalAkhir})`,
      };
    }
  }
  for (const k of ["riil", "unriil"] as const) {
    if (p[k] !== undefined && p[k] !== "" && !Number.isFinite(Number(p[k]))) {
      return { ok: false, error: "Nominal harus berupa angka" };
    }
  }

  let noBuktiFinal = tx.noBukti;
  // Suntingan tanpa nomor baru tidak boleh menulis ulang nomor hasil bacaan awal,
  // supaya tidak menimpa perubahan nomor yang masuk bersamaan.
  const gantiNoBukti =
    p.no_bukti !== undefined && normNB(p.no_bukti) !== normNB(tx.noBukti);
  if (gantiNoBukti) {
    const nb = await siapkanNoBuktiDb(
      p.no_bukti,
      tx.dapurId,
      String(p.tanggal || tx.tanggal),
      tx.id
    );
    if (nb.error) return { ok: false, error: nb.error };
    noBuktiFinal = nb.value || "";
  }

  const linkId = tx.pengajuanItemId || "";
  if (linkId && !linkId.startsWith("DARURAT")) {
    // Hanya kolom yang dikirim yang ditulis; sisanya tetap dari baris terkunci, supaya
    // pembacaan awal yang usang tidak menimpa perubahan lain (review kelima, transaksi.ts:180).
    const ubahRealisasi: Prisma.FinTransaksiUpdateInput = {};
    if (tx.jenis === "Operasional" && p.riil !== undefined && Number(p.riil) > 0) {
      if (isFeeLink(linkId)) {
        if (Number(p.riil) > BIAYA_ADMIN_MAX) {
          return { ok: false, error: `Biaya admin maksimal ${rupiah(BIAYA_ADMIN_MAX)}` };
        }
        ubahRealisasi.riil = Number(p.riil);
        ubahRealisasi.unriil = Number(p.riil);
      } else if (butuhRencanaRealisasi(tx.jenis, tx.kategori)) {
        ubahRealisasi.riil = Number(p.riil);
      }
    }
    if (p.kategori !== undefined && p.kategori !== "" && String(p.kategori) !== tx.kategori) {
      if (tx.kategori !== "Barang Habis Pakai" || !SUB_BHP.includes(String(p.kategori))) {
        return {
          ok: false,
          error: `Kategori realisasi terkunci (hanya Barang Habis Pakai yang bisa dipecah ke ${SUB_BHP.join(" / ")})`,
        };
      }
      ubahRealisasi.kategori = String(p.kategori);
    }
    if (p.tanggal !== undefined) ubahRealisasi.tanggal = String(p.tanggal).substring(0, 10);
    if (gantiNoBukti) ubahRealisasi.noBukti = noBuktiFinal; // review kedua, transaksi.ts:170
    if (p.bukti_url !== undefined && p.bukti_url !== "") ubahRealisasi.buktiUrl = String(p.bukti_url);

    const gagalRealisasi = await tulisBukuKas(async (db) => {
      // Periode bisa ditutup atau baris dihapus sejak pembacaan awal (review ketiga, transaksi.ts:175).
      const { tx: kini, periode: perKini } = await kunciBarisBukuKas(db, tx);
      // Aturan di atas dihitung dari jenis, kategori, dan tautan pembacaan awal.
      if (kini.jenis !== tx.jenis || kini.kategori !== tx.kategori || kini.pengajuanItemId !== tx.pengajuanItemId) {
        throw new BukuKasBerubah("Transaksi ini baru saja diubah. Muat ulang, lalu ulangi.");
      }
      cekTanggalDalamPeriode(String(ubahRealisasi.tanggal ?? kini.tanggal), perKini);
      if (gantiNoBukti) {
        await pastikanNoBuktiBebas(db, [{ id, noBukti: noBuktiFinal }]);
      }
      if (Object.keys(ubahRealisasi).length) {
        await db.finTransaksi.update({ where: { id }, data: ubahRealisasi });
      }
      if (ubahRealisasi.buktiUrl) await ikatBerkasUnggahanSendiri(db, me, ubahRealisasi.buktiUrl, kini.dapurId);
    });
    if (gagalRealisasi) return gagalRealisasi;
    await logFinActivity(me.id, "updateTransaksi(realisasi)", id);
    return { ok: true };
  }

  const ubah: Prisma.FinTransaksiUpdateInput = {};
  if (p.tanggal !== undefined) ubah.tanggal = String(p.tanggal).substring(0, 10);
  if (gantiNoBukti) ubah.noBukti = noBuktiFinal; // review kedua, transaksi.ts:170
  if (p.jenis !== undefined) ubah.jenis = String(p.jenis);
  if (p.kategori !== undefined) ubah.kategori = String(p.kategori);
  if (p.uraian !== undefined) ubah.uraian = String(p.uraian);
  if (p.sumber !== undefined) ubah.sumber = String(p.sumber);
  if (p.riil !== undefined) ubah.riil = Number(p.riil) || 0;
  if (p.unriil !== undefined) ubah.unriil = Number(p.unriil) || Number(p.riil) || 0;
  if (p.bukti_url !== undefined && p.bukti_url !== "") ubah.buktiUrl = String(p.bukti_url);

  const gagalUbah = await tulisBukuKas(async (db) => {
    // Periode bisa ditutup atau baris dihapus sejak pembacaan awal (review ketiga, transaksi.ts:175).
    // Kolom yang tidak dikirim tidak ditulis ulang dari pembacaan awal, dan tanggal akhir
    // (kiriman atau baris terkunci) diperiksa terhadap periode (review kelima, transaksi.ts:180).
    const { tx: kini, periode: perKini } = await kunciBarisBukuKas(db, tx);
    if (kini.pengajuanItemId !== tx.pengajuanItemId) {
      throw new BukuKasBerubah("Transaksi ini baru saja diubah. Muat ulang, lalu ulangi.");
    }
    cekTanggalDalamPeriode(String(ubah.tanggal ?? kini.tanggal), perKini);
    if (gantiNoBukti) {
      await pastikanNoBuktiBebas(db, [{ id, noBukti: noBuktiFinal }]);
    }
    if (ubah.buktiUrl) await ikatBerkasUnggahanSendiri(db, me, ubah.buktiUrl, kini.dapurId);
    if (Object.keys(ubah).length) {
      await db.finTransaksi.update({ where: { id }, data: ubah });
    }
  });
  if (gagalUbah) return gagalUbah;
  await logFinActivity(me.id, "updateTransaksi", id);
  return { ok: true };
}

function cekTanggalDalamPeriode(tanggal: string, per: { tanggalMulai: string; tanggalAkhir: string }): void {
  const t = tanggal.substring(0, 10);
  if (t < per.tanggalMulai || t > per.tanggalAkhir) {
    throw new BukuKasBerubah("Tanggal transaksi di luar rentang periode yang berlaku. Muat ulang, lalu ulangi.");
  }
}

export async function deleteTransaksi(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const id = String(p.id || "");
  if (!id) return { ok: false, error: "id wajib" };

  const tx = await prisma.finTransaksi.findUnique({ where: { id } });
  if (!tx) return { ok: false, error: "Transaksi tidak ditemukan" };
  if (tx.dapurId !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };

  const per = await prisma.finPeriode.findUnique({ where: { id: tx.periodeId } });
  if (!per || per.status.toUpperCase() !== "AKTIF") {
    return { ok: false, error: "Periode sudah ditutup, tidak bisa hapus" };
  }

  const linkId = tx.pengajuanItemId || "";
  const isLinkedUtama = !!(linkId && !linkId.startsWith("DARURAT") && !isFeeLink(linkId));

  const gagalHapus = await tulisBukuKas(async (db) => {
    // Dikunci per dapur seperti addBiayaAdmin, supaya biaya admin tidak tertinggal
    // tanpa induk dan periode yang baru ditutup tidak ikut berubah (review ketiga).
    await kunciBarisBukuKas(db, tx);
    await db.finTransaksi.delete({ where: { id } });
    if (isLinkedUtama) {
      await db.finTransaksi.deleteMany({
        where: { pengajuanItemId: BIAYA_ADMIN_PREFIX + linkId },
      });
      const it = await db.finPengajuanItem.findUnique({ where: { id: linkId } });
      if (it && it.status === "TEREALISASI") {
        await db.finPengajuanItem.update({
          where: { id: linkId },
          data: {
            status: "DIBATALKAN",
            catatan: `Transaksi dihapus${it.catatan ? " | " + it.catatan : ""}`,
            transaksiId: "",
            updatedAt: nowTimestamp(),
            rev: { increment: 1 },
          },
        });
      }
      if (it) await refreshHeaderStatusDb(it.pengajuanId, db);
    }
  });
  if (gagalHapus) return gagalHapus;

  await logFinActivity(me.id, "deleteTransaksi", id);
  return { ok: true };
}

// ── Dashboard (Indexed SQL — < 50ms) ──────────────────────────

export async function getDashboard(me: FinActor, p: FinParams): Promise<FinResult> {
  const scope = String(p.scope || "ALL");
  let targetDapur: string[] = [];
  // Aslap juga terikat ke dapurnya (review ketiga, periode.ts:266).
  if (me.role === "akuntan" || me.role === "pic" || me.role === "aslap") {
    if (!me.dapur) return { ok: false, error: "User tidak terhubung ke dapur" };
    targetDapur = [me.dapur];
  } else {
    targetDapur =
      scope === "ALL" ? (await listDapurRows()).map((d) => d.id) : [scope];
  }

  const allPeriodeRows = await prisma.finPeriode.findMany({
    where: { dapurId: { in: targetDapur } },
    orderBy: [{ tanggalMulai: "desc" }],
  });
  const allPeriode = allPeriodeRows.map(mapPeriode);

  const reqPeriodeId = p.periode_id ? String(p.periode_id) : "";
  const activePeriode = reqPeriodeId
    ? allPeriode.filter((r) => r.id === reqPeriodeId)
    : allPeriode.filter((r) => r.status === "AKTIF");

  const periodeIds = activePeriode.map((r) => r.id);

  // Include prev periode ID if single dapur for saldoSync calculation
  let prevP: (typeof allPeriode)[0] | null = null;
  let aktifP: (typeof allPeriode)[0] | null = null;
  if (targetDapur.length === 1) {
    aktifP = allPeriode.find((r) => r.status === "AKTIF") || null;
    prevP =
      allPeriode
        .filter((r) => r.status !== "AKTIF" && (!aktifP || r.periode_no < aktifP.periode_no))
        .sort((a, b) => b.periode_no - a.periode_no)[0] || null;
  }

  const neededPeriodeIds = [...new Set([...periodeIds, ...(prevP ? [prevP.id] : [])])];

  const [allVA, allPetty, allTxRows, itemRows] = await Promise.all([
    neededPeriodeIds.length
      ? prisma.finVATopup.findMany({
          where: { dapurId: { in: targetDapur }, periodeId: { in: neededPeriodeIds } },
        })
      : [],
    neededPeriodeIds.length
      ? prisma.finPettyTopup.findMany({
          where: { dapurId: { in: targetDapur }, periodeId: { in: neededPeriodeIds } },
        })
      : [],
    neededPeriodeIds.length
      ? prisma.finTransaksi.findMany({
          where: { dapurId: { in: targetDapur }, periodeId: { in: neededPeriodeIds } },
        })
      : [],
    periodeIds.length
      ? prisma.finPengajuanItem.findMany({
          where: {
            dapurId: { in: targetDapur },
            periodeId: { in: periodeIds },
            status: { in: ["DISETUJUI", "DIAJUKAN", "MENUNGGU_ADMIN"] },
          },
          select: { status: true, nominal: true, biayaAdmin: true },
        })
      : [],
  ]);

  let totalPenerima = 0;
  let saldoVAAwal = 0;
  let saldoPettyAwal = 0;
  for (const r of activePeriode) {
    totalPenerima += r.penerima;
    saldoVAAwal += r.saldoVA;
    saldoPettyAwal += r.saldoPettyAwal;
  }

  let totalVATopup = 0;
  let totalPettyTopup = 0;
  const topupListVA = allVA
    .filter((t) => periodeIds.includes(t.periodeId))
    .map((t) => {
      totalVATopup += t.jumlah;
      return {
        id: t.id,
        dapur: t.dapurId,
        periode_id: t.periodeId,
        tanggal: t.tanggal,
        jumlah: t.jumlah,
        keterangan: t.keterangan,
        created_at: t.createdAt,
        created_by: t.createdBy,
        no_sp2d: t.noSp2d,
        no_kuitansi: t.noKuitansi,
        bukti_url: t.buktiUrl,
      };
    });
  const topupListPetty = allPetty
    .filter((t) => periodeIds.includes(t.periodeId))
    .map((t) => {
      totalPettyTopup += t.jumlah;
      return {
        id: t.id,
        dapur: t.dapurId,
        periode_id: t.periodeId,
        tanggal: t.tanggal,
        jumlah: t.jumlah,
        keterangan: t.keterangan,
        created_at: t.createdAt,
        created_by: t.createdBy,
      };
    });

  const saldoVATotal = saldoVAAwal + totalVATopup;
  const saldoPettyTotal = saldoPettyAwal + totalPettyTopup;
  const transaksi = allTxRows.filter((r) => periodeIds.includes(r.periodeId));

  let totalRiil = 0;
  let totalUnriil = 0;
  let pengeluaranVA = 0;
  let pengeluaranPetty = 0;
  let daruratCount = 0;
  const byJenisRiil: Record<string, number> = {};
  const byJenisUnriil: Record<string, number> = {};
  const kategoriByJenis: Record<string, Record<string, { name: string; riil: number; unriil: number }>> = {};
  const byDay: Record<string, number> = {};

  for (const r of transaksi) {
    totalRiil += r.riil;
    totalUnriil += r.unriil;
    if (r.sumber === "VA") pengeluaranVA += nilaiLPDH(r);
    else if (r.sumber === "Petty Cash") pengeluaranPetty += r.riil;

    byJenisRiil[r.jenis] = (byJenisRiil[r.jenis] || 0) + r.riil;
    byJenisUnriil[r.jenis] = (byJenisUnriil[r.jenis] || 0) + r.unriil;

    if (!kategoriByJenis[r.jenis]) kategoriByJenis[r.jenis] = {};
    if (!kategoriByJenis[r.jenis][r.kategori]) {
      kategoriByJenis[r.jenis][r.kategori] = { name: r.kategori, riil: 0, unriil: 0 };
    }
    kategoriByJenis[r.jenis][r.kategori].riil += r.riil;
    kategoriByJenis[r.jenis][r.kategori].unriil += r.unriil;

    byDay[r.tanggal] = (byDay[r.tanggal] || 0) + r.riil;
    if (r.pengajuanItemId.startsWith("DARURAT")) daruratCount++;
  }

  const kategoriByJenisArr: Record<string, { name: string; riil: number; unriil: number }[]> = {};
  for (const j of Object.keys(kategoriByJenis)) {
    kategoriByJenisArr[j] = Object.values(kategoriByJenis[j]).sort((a, b) => b.riil - a.riil);
  }

  const sisaVA = saldoVATotal - pengeluaranVA - totalPettyTopup;
  const sisaPetty = saldoPettyTotal - pengeluaranPetty;
  const totalDana = saldoVATotal + saldoPettyAwal;
  const sisaTotal = sisaVA + sisaPetty;
  const serap = totalDana > 0 ? (totalRiil / totalDana) * 100 : 0;
  const selisihAnggaran = totalUnriil - totalRiil;

  let komitmen = 0;
  let komitmenCount = 0;
  let menungguCount = 0;
  let menungguNominal = 0;
  for (const it of itemRows) {
    if (it.status === "DISETUJUI") {
      komitmen += it.nominal + (it.biayaAdmin || 0);
      komitmenCount++;
    }
    if (
      it.status === "DIAJUKAN" ||
      (me.role !== "pic" && me.role !== "yayasan" && it.status === "MENUNGGU_ADMIN")
    ) {
      menungguNominal += it.nominal + (it.biayaAdmin || 0);
      menungguCount++;
    }
  }

  let periodeInfo: Record<string, unknown> | null = null;
  if (activePeriode.length === 1) {
    const r = activePeriode[0];
    periodeInfo = {
      id: r.id,
      periode_no: r.periode_no,
      tanggal_mulai: r.tanggal_mulai,
      tanggal_akhir: r.tanggal_akhir,
      status: r.status,
    };
  } else if (activePeriode.length > 1) {
    periodeInfo = { multi: true, count: activePeriode.length };
  }

  let saldoSync: Record<string, unknown> | null = null;
  if (prevP) {
    let keluarVA = 0;
    let keluarLpdh = 0;
    let keluarPetty = 0;
    let topupVA = 0;
    let topupPetty = 0;
    for (const t of allVA) if (t.periodeId === prevP.id) topupVA += t.jumlah;
    for (const t of allPetty) if (t.periodeId === prevP.id) topupPetty += t.jumlah;
    for (const t of allTxRows) {
      if (t.periodeId !== prevP.id) continue;
      if (t.sumber === "VA") {
        keluarVA += t.riil;
        keluarLpdh += nilaiLPDH(t);
      } else if (t.sumber === "Petty Cash") {
        keluarPetty += t.riil;
      }
    }
    const masukVA = prevP.saldoVA + topupVA - topupPetty;
    const akhir = {
      va: masukVA - keluarVA,
      vaLpdh: masukVA - keluarLpdh,
      petty: prevP.saldoPettyAwal + topupPetty - keluarPetty,
    };
    const awal = aktifP ? { va: aktifP.saldoVA, petty: aktifP.saldoPettyAwal } : null;
    const beda = Math.abs(akhir.va - akhir.vaLpdh) >= 1;
    const acuanVA =
      awal && beda && Math.abs(awal.va - akhir.vaLpdh) < Math.abs(awal.va - akhir.va)
        ? akhir.vaLpdh
        : akhir.va;
    saldoSync = {
      aktif: aktifP,
      prev: prevP,
      akhir,
      awal,
      beda,
      selisihVA: awal ? awal.va - acuanVA : 0,
      selisihPetty: awal ? awal.petty - akhir.petty : 0,
    };
  }

  return {
    ok: true,
    data: {
      periode: periodeInfo,
      periodeList: allPeriode,
      saldoSync,
      hasActivePeriode: activePeriode.length > 0,
      kpi: {
        penerima: totalPenerima,
        saldoVAAwal,
        totalVATopup,
        saldoVATotal,
        sisaVA,
        pengeluaranVA,
        saldoPettyAwal,
        totalPettyTopup,
        saldoPettyTotal,
        sisaPetty,
        pengeluaranPetty,
        totalDana,
        sisaTotal,
        totalRiil,
        totalUnriil,
        selisihAnggaran,
        komitmen,
        komitmenCount,
        vaTersedia: sisaVA - komitmen,
        menungguCount,
        menungguNominal,
        daruratCount,
        serap: Math.round(serap * 10) / 10,
      },
      byJenisRiil: Object.keys(byJenisRiil).map((k) => ({ name: k, value: byJenisRiil[k] })),
      byJenisUnriil: Object.keys(byJenisUnriil).map((k) => ({ name: k, value: byJenisUnriil[k] })),
      kategoriByJenis: kategoriByJenisArr,
      byDay: Object.keys(byDay)
        .sort()
        .map((k) => ({ tanggal: k, value: byDay[k] })),
      topupListVA,
      topupListPetty,
    },
  };
}

// ── Perubahan Transaksi Periode Lalu ──────────────────────────

export async function requestTxChange(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const aksi = String(p.aksi || "").toUpperCase();
  if (aksi !== "EDIT" && aksi !== "HAPUS") return { ok: false, error: "Aksi tidak valid" };
  const alasan = String(p.alasan || "").trim();
  if (!alasan) return { ok: false, error: "Alasan perubahan wajib diisi" };

  const txRow = await prisma.finTransaksi.findUnique({ where: { id: String(p.transaksi_id || "") } });
  if (!txRow) return { ok: false, error: "Transaksi tidak ditemukan" };
  const tx = mapTx(txRow);
  if (tx.dapur !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };

  const perRow = await prisma.finPeriode.findUnique({ where: { id: tx.periode_id } });
  if (!perRow) return { ok: false, error: "Periode transaksi tidak ditemukan" };
  const per = mapPeriode(perRow);
  if (per.status === "AKTIF") {
    return { ok: false, error: "Periode masih aktif — edit langsung dari Riwayat tanpa persetujuan" };
  }

  const existingPending = await prisma.finPerubahanTx.findFirst({
    where: { transaksiId: tx.id, status: "MENUNGGU" },
  });
  if (existingPending) {
    return {
      ok: false,
      error: "Transaksi ini sudah punya pengajuan perubahan yang menunggu admin",
    };
  }

  const lama = txSnapshot(tx);
  const baru: Record<string, string | number> = {};
  if (aksi === "EDIT") {
    const linked = isLinkedTx(tx);
    const allowed: readonly string[] = linked
      ? tx.jenis === "Operasional"
        ? ["tanggal", "no_bukti", "bukti_url", "riil"].concat(
            lama.kategori === "Barang Habis Pakai" ? ["kategori"] : []
          )
        : ["tanggal", "no_bukti", "bukti_url"]
      : TX_FIELDS_ALL;

    for (const k of allowed) {
      if (p[k] === undefined || p[k] === null || p[k] === "") continue;
      const v = k === "riil" || k === "unriil" ? Number(p[k]) : String(p[k]).trim();
      if (v !== lama[k as keyof typeof lama]) baru[k] = v;
    }
    if (!Object.keys(baru).length) return { ok: false, error: "Tidak ada perubahan" };
    if (baru.no_bukti !== undefined && normNB(baru.no_bukti) === normNB(lama.no_bukti)) {
      delete baru.no_bukti;
    }
    if (!Object.keys(baru).length) return { ok: false, error: "Tidak ada perubahan" };

    const merged = { ...lama, ...baru };
    if (baru.no_bukti !== undefined) {
      const nb = await siapkanNoBuktiDb(baru.no_bukti, tx.dapur, String(merged.tanggal), tx.id);
      if (nb.error) return { ok: false, error: nb.error };
    }
    if (String(merged.tanggal) < per.tanggal_mulai || String(merged.tanggal) > per.tanggal_akhir) {
      return { ok: false, error: `Tanggal harus di dalam Periode ${per.periode_no}` };
    }
    if (!kategoriSah(String(merged.jenis), String(merged.kategori), lama.kategori)) {
      return { ok: false, error: "Jenis/kategori tidak valid" };
    }
    if (linked && baru.kategori !== undefined && !SUB_BHP.includes(String(baru.kategori))) {
      return { ok: false, error: `Sub-kategori harus ${SUB_BHP.join(" / ")}` };
    }
    // "Infinity" lolos dari > 0 tetapi tersimpan sebagai null di JSON (temuan 18).
    const riilOk = Number.isFinite(Number(merged.riil)) && Number(merged.riil) > 0;
    const unriilOk = Number.isFinite(Number(merged.unriil)) && Number(merged.unriil) > 0;
    if (!riilOk || !unriilOk) {
      return { ok: false, error: "Nominal harus angka lebih dari 0" };
    }
    if (!linked && merged.jenis === "Bahan Baku" && merged.unriil !== merged.riil) {
      baru.unriil = merged.riil;
    }
    if (isFeeLink(tx.pengajuan_item_id) && baru.riil !== undefined) {
      if (Number(baru.riil) > BIAYA_ADMIN_MAX) {
        return { ok: false, error: `Biaya admin maksimal ${rupiah(BIAYA_ADMIN_MAX)}` };
      }
      baru.unriil = baru.riil;
    }
  }

  const id = idUnik("CH");
  await prisma.finPerubahanTx.create({
    data: {
      id,
      transaksiId: tx.id,
      dapurId: tx.dapur,
      periodeId: tx.periode_id,
      aksi,
      dataLama: JSON.stringify(lama),
      dataBaru: JSON.stringify(baru),
      alasan,
      status: "MENUNGGU",
      requestedAt: nowTimestamp(),
      requestedBy: me.id,
    },
  });
  await logFinActivity(me.id, "requestTxChange", `${id} ${aksi} ${tx.id}`);
  return { ok: true, data: { id } };
}

export async function getTxChanges(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin" && me.role !== "akuntan") {
    return { ok: false, error: "Tidak berwenang" };
  }
  const where: Record<string, unknown> = {};
  if (me.role === "akuntan") where.dapurId = me.dapur;
  if (p.filter === "menunggu") where.status = "MENUNGGU";
  if (p.periode_id) where.periodeId = String(p.periode_id);

  const [rows, { names }, periodes] = await Promise.all([
    prisma.finPerubahanTx.findMany({ where, orderBy: { requestedAt: "desc" } }),
    getUserDisplayMaps(),
    readAllPeriodeDb(),
  ]);
  const perMap = Object.fromEntries(periodes.map((r) => [r.id, r]));

  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      transaksi_id: r.transaksiId,
      dapur: r.dapurId,
      periode_id: r.periodeId,
      aksi: r.aksi,
      data_lama: bacaJson<Record<string, unknown>>(r.dataLama) || {},
      data_baru: bacaJson<Record<string, unknown>>(r.dataBaru) || {},
      alasan: r.alasan,
      status: r.status,
      requested_at: r.requestedAt,
      requested_by: r.requestedBy,
      decided_at: r.decidedAt,
      decided_by: r.decidedBy,
      catatan: r.catatan,
      requested_by_nama: names[r.requestedBy] || r.requestedBy,
      decided_by_nama: names[r.decidedBy] || r.decidedBy,
      periode_no: perMap[r.periodeId]?.periode_no ?? "",
      periode_status: perMap[r.periodeId]?.status ?? "DIHAPUS",
    })),
  };
}

class SudahDiputuskan extends Error {}
class TxBerubah extends Error {}

async function jalankanKlaim(
  fn: (db: Prisma.TransactionClient) => Promise<void>,
): Promise<FinResult | null> {
  try {
    await prisma.$transaction(fn);
    return null;
  } catch (e) {
    if (e instanceof SudahDiputuskan)
      return { ok: false, error: "Sudah diputuskan sebelumnya" };
    if (e instanceof NoBuktiBentrok) return { ok: false, error: e.message };
    if (e instanceof TxBerubah) {
      return {
        ok: false,
        error:
          "Transaksi berubah saat diputuskan. Tolak pengajuan ini dan minta akuntan mengajukan ulang.",
      };
    }
    throw e;
  }
}

export async function decideTxChange(
  me: FinActor,
  p: FinParams,
): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const status = String(p.status || "").toUpperCase();
  if (status !== "DISETUJUI" && status !== "DITOLAK") {
    return { ok: false, error: "Keputusan tidak valid" };
  }
  const catatan = String(p.catatan || "").trim();
  if (status === "DITOLAK" && !catatan) {
    return { ok: false, error: "Alasan penolakan wajib diisi" };
  }

  const req = await prisma.finPerubahanTx.findUnique({ where: { id: String(p.id || "") } });
  if (!req) return { ok: false, error: "Pengajuan perubahan tidak ditemukan" };
  if (req.status !== "MENUNGGU") return { ok: false, error: "Sudah diputuskan sebelumnya" };

  // Klaim pengajuan perubahan di dalam transaksi yang sama dengan perubahan buku kas,
  // jadi dua admin yang menekan bersamaan tidak menerapkan perubahan dua kali (temuan 22).
  const klaimPerubahan = async (db: Prisma.TransactionClient) => {
    const r = await db.finPerubahanTx.updateMany({
      where: { id: req.id, status: "MENUNGGU" },
      data: { status, decidedAt: nowTimestamp(), decidedBy: me.id, catatan },
    });
    if (r.count !== 1) throw new SudahDiputuskan();
  };

  if (status === "DISETUJUI") {
    const txRow = await prisma.finTransaksi.findUnique({ where: { id: req.transaksiId } });
    if (!txRow) return { ok: false, error: "Transaksi sudah tidak ada. Tolak pengajuan ini." };
    const tx = mapTx(txRow);
    const dataLama = bacaJson<Record<string, unknown>>(req.dataLama) || {};
    const dataBaru = bacaJson<Record<string, unknown>>(req.dataBaru) || {};
    const nowSnap = txSnapshot(tx) as Record<string, unknown>;
    const berubah = Object.keys(dataLama).filter(
      (k) => String(dataLama[k]) !== String(nowSnap[k])
    );
    if (berubah.length) {
      return {
        ok: false,
        error: `Transaksi sudah berubah sejak diajukan (${berubah.join(", ")}). Tolak dan minta akuntan mengajukan ulang.`,
      };
    }

    // Klaim snapshot buku kas yang ditinjau admin: kunci baris transaksi (FOR UPDATE),
    // lalu bandingkan dengan dataLama. Berlaku untuk ubah dan hapus (review kedua,
    // transaksi.ts:790). Tanpa kunci, suntingan lain bisa masuk di antara cek dan tulis.
    const klaimSnapshot = async (db: Prisma.TransactionClient) => {
      await db.$queryRaw`SELECT "id" FROM "FinTransaksi" WHERE "id" = ${tx.id} FOR UPDATE`;
      const masih = await db.finTransaksi.findUnique({ where: { id: tx.id } });
      const snapMasih = masih
        ? (txSnapshot(mapTx(masih)) as Record<string, unknown>)
        : null;
      if (
        !snapMasih ||
        Object.keys(dataLama).some(
          (k) => String(dataLama[k]) !== String(snapMasih[k]),
        )
      ) {
        throw new TxBerubah();
      }
    };

    if (req.aksi === "EDIT") {
      let noBuktiBaru: string | undefined;
      if (dataBaru.no_bukti !== undefined) {
        const nb = await siapkanNoBuktiDb(
          dataBaru.no_bukti,
          tx.dapur,
          String(dataBaru.tanggal || tx.tanggal),
          tx.id
        );
        if (nb.error) {
          return {
            ok: false,
            error: `${nb.error} Tolak pengajuan ini dan minta akuntan mengajukan ulang.`,
          };
        }
        // Simpan nomor hasil validasi (bisa nomor otomatis), bukan teks mentah (temuan 67).
        noBuktiBaru = nb.value || "";
      }
      const gagal = await jalankanKlaim(async (db) => {
        await klaimPerubahan(db);
        await klaimSnapshot(db);
        if (noBuktiBaru !== undefined) {
          await pastikanNoBuktiBebas(db, [{ id: tx.id, noBukti: noBuktiBaru }]);
        }
        await db.finTransaksi.update({
          where: { id: tx.id },
          data: {
            ...(dataBaru.tanggal !== undefined
              ? { tanggal: String(dataBaru.tanggal) }
              : {}),
            ...(noBuktiBaru !== undefined ? { noBukti: noBuktiBaru } : {}),
            ...(dataBaru.jenis !== undefined
              ? { jenis: String(dataBaru.jenis) }
              : {}),
            ...(dataBaru.kategori !== undefined
              ? { kategori: String(dataBaru.kategori) }
              : {}),
            ...(dataBaru.uraian !== undefined
              ? { uraian: String(dataBaru.uraian) }
              : {}),
            ...(dataBaru.sumber !== undefined
              ? { sumber: String(dataBaru.sumber) }
              : {}),
            ...(dataBaru.riil !== undefined
              ? { riil: Number(dataBaru.riil) }
              : {}),
            ...(dataBaru.unriil !== undefined
              ? { unriil: Number(dataBaru.unriil) }
              : {}),
            ...(dataBaru.bukti_url !== undefined
              ? { buktiUrl: String(dataBaru.bukti_url) }
              : {}),
          },
        });
      });
      if (gagal) return gagal;
    } else {
      const gagal = await jalankanKlaim(async (db) => {
        await klaimPerubahan(db);
        await klaimSnapshot(db);
        const hapus = await db.finTransaksi.deleteMany({
          where: { id: tx.id },
        });
        if (hapus.count !== 1) throw new TxBerubah();
        if (isLinkedTx(tx) && !isFeeLink(tx.pengajuan_item_id)) {
          await db.finTransaksi.deleteMany({
            where: { pengajuanItemId: BIAYA_ADMIN_PREFIX + tx.pengajuan_item_id },
          });
          await db.finPengajuanItem.updateMany({
            where: { id: tx.pengajuan_item_id },
            data: {
              status: "DIBATALKAN",
              catatan: `Transaksi dihapus lewat perubahan periode lalu (${req.id})`,
              transaksiId: "",
              updatedAt: nowTimestamp(),
              rev: { increment: 1 },
            },
          });
          const itHapus = await db.finPengajuanItem.findUnique({
            where: { id: tx.pengajuan_item_id },
            select: { pengajuanId: true },
          });
          if (itHapus) await refreshHeaderStatusDb(itHapus.pengajuanId, db);
        }
      });
      if (gagal) return gagal;
    }
  } else {
    const gagal = await jalankanKlaim(klaimPerubahan);
    if (gagal) return gagal;
  }

  await logFinActivity(me.id, "decideTxChange", `${req.id} ${status}`);
  return {
    ok: true,
    data: {
      status,
      peringatan:
        status === "DISETUJUI"
          ? "Saldo akhir periode ini berubah. Periksa apakah saldo awal periode berikutnya perlu dikoreksi di Setup."
          : "",
    },
  };
}

// ── Profile & Users (Unified with AppGizi User table) ─────────

export async function getMyProfile(me: FinActor): Promise<FinResult> {
  const user = await prisma.user.findUnique({
    where: { id: me.prismaUserId },
    include: { sppg: { select: { finDapurId: true } } },
  });
  if (!user) return { ok: false, error: "User tidak ditemukan" };
  return {
    ok: true,
    data: {
      id: user.legacyUserId || user.id,
      username: user.username || user.email,
      nama: user.name,
      role: toFinRole(user.role) || user.role.toLowerCase(),
      dapur: user.sppg?.finDapurId || "",
    },
  };
}

export async function updateMyProfile(me: FinActor, p: FinParams): Promise<FinResult> {
  const user = await prisma.user.findUnique({ where: { id: me.prismaUserId } });
  if (!user) return { ok: false, error: "User tidak ditemukan" };

  const updates: Record<string, unknown> = {};
  if (p.password_baru) {
    const okOld = await verifyPassword(String(p.password_lama || ""), user.passwordHash);
    if (!okOld) return { ok: false, error: "Password lama salah" };
    const pwBaru = String(p.password_baru);
    if (pwBaru.length < PW_MIN) {
      return { ok: false, error: `Password baru minimal ${PW_MIN} karakter` };
    }
    updates.passwordHash = await hashPassword(pwBaru);
  }
  if (p.nama && String(p.nama).trim() !== user.name) {
    updates.name = String(p.nama).trim();
  }
  if (p.username && String(p.username).toLowerCase().trim() !== (user.username || "")) {
    const newUname = String(p.username).toLowerCase().trim();
    const dup = await prisma.user.findFirst({
      where: { username: newUname, NOT: { id: user.id } },
    });
    if (dup) return { ok: false, error: "Username sudah dipakai" };
    updates.username = newUname;
  }

  if (Object.keys(updates).length) {
    await prisma.user.update({ where: { id: user.id }, data: updates });
  }
  await logFinActivity(me.id, "updateMyProfile", me.id);
  return { ok: true };
}

export async function getUsers(me: FinActor): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const users = await prisma.user.findMany({
    where: {
      role: {
        in: ["ADMIN_PUSAT", "PIC_DAPUR", "YAYASAN", "AKUNTAN", "ASLAP", "ASISTEN_ADMIN"],
      },
    },
    include: { sppg: { select: { finDapurId: true } } },
    orderBy: [{ createdAt: "asc" }],
  });
  return {
    ok: true,
    data: users.map((u) => ({
      id: u.legacyUserId || u.id,
      username: u.username || u.email,
      nama: u.name,
      role: toFinRole(u.role) || u.role.toLowerCase(),
      dapur: u.sppg?.finDapurId || "",
      aktif: u.isActive ? "YA" : "TIDAK",
    })),
  };
}

export async function addUser(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const uname = String(p.username || "").toLowerCase().trim();
  const pw = String(p.password || "");
  const nama = String(p.nama || "").trim();
  if (!uname || !pw || !nama) return { ok: false, error: "Lengkapi data" };
  if (pw.length < PW_MIN) return { ok: false, error: `Password minimal ${PW_MIN} karakter` };

  const dup = await prisma.user.findFirst({
    where: { OR: [{ username: uname }, { email: uname }] },
  });
  if (dup) return { ok: false, error: "Username sudah dipakai" };

  const dapurId = String(p.dapur || "");
  const sppg = dapurId
    ? await prisma.sppg.findUnique({ where: { finDapurId: dapurId } })
    : null;

  const legacyUserId = idUnik("U");
  const email = uname.includes("@")
    ? uname
    : `${legacyUserId.toLowerCase().replace(/[^a-z0-9_-]/g, "")}@keuangan.mbg.local`;

  await prisma.user.create({
    data: {
      legacyUserId,
      username: uname,
      name: nama,
      email,
      passwordHash: await hashPassword(pw),
      role: fromFinRole(String(p.target_role || "akuntan")),
      sppgId: sppg?.id ?? null,
      isActive: true,
    },
  });
  await logFinActivity(me.id, "addUser", legacyUserId);
  return { ok: true, data: { id: legacyUserId } };
}

const RUANG_ADMIN = "fin:admin-aktif";
class AdminTerakhir extends Error {}
class CabutDiriSendiri extends Error {}
class TargetHilang extends Error {}

export async function updateUser(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const targetId = String(p.id || "");
  if (!targetId) return { ok: false, error: "id wajib" };

  const target = await prisma.user.findFirst({
    where: { OR: [{ legacyUserId: targetId }, { id: targetId }] },
  });
  if (!target) return { ok: false, error: "User tidak ditemukan" };

  const data: Record<string, unknown> = {};
  if (p.username) {
    const uname = String(p.username).toLowerCase().trim();
    const dup = await prisma.user.findFirst({
      where: { username: uname, NOT: { id: target.id } },
    });
    if (dup) return { ok: false, error: "Username sudah dipakai" };
    data.username = uname;
  }
  if (p.password) {
    const pw = String(p.password);
    if (pw.length < PW_MIN) return { ok: false, error: `Password minimal ${PW_MIN} karakter` };
    data.passwordHash = await hashPassword(pw);
  }
  if (p.nama) data.name = String(p.nama).trim();
  if (p.target_role) data.role = fromFinRole(String(p.target_role));
  if (p.dapur !== undefined) {
    const dapurId = String(p.dapur || "");
    const sppg = dapurId
      ? await prisma.sppg.findUnique({ where: { finDapurId: dapurId } })
      : null;
    data.sppgId = sppg?.id ?? null;
  }
  if (p.aktif) data.isActive = String(p.aktif).toUpperCase() !== "TIDAK";

  // Temuan 23 + review kedua (transaksi.ts:1029): setiap perubahan peran atau status
  // aktif mengambil kunci admin dulu, lalu membaca ulang target di bawah kunci. Penilaian
  // "apakah ini mencabut admin aktif" memakai baris terkini, bukan bacaan sebelum kunci.
  const ubahHakAdmin = data.role !== undefined || data.isActive !== undefined;
  try {
    await prisma.$transaction(async (tx) => {
      if (ubahHakAdmin) {
        await kunciRuangNomor(tx, RUANG_ADMIN);
        const kini = await tx.user.findUnique({ where: { id: target.id } });
        if (!kini) throw new TargetHilang();
        const tetapAdminAktif =
          (data.role === undefined ? kini.role : data.role) === "ADMIN_PUSAT" &&
          (data.isActive === undefined ? kini.isActive : data.isActive) ===
            true;
        const kehilanganAdmin =
          kini.role === "ADMIN_PUSAT" && kini.isActive && !tetapAdminAktif;
        if (kehilanganAdmin) {
          if (kini.id === me.prismaUserId || kini.legacyUserId === me.id)
            throw new CabutDiriSendiri();
          const adminLain = await tx.user.count({
            where: {
              role: "ADMIN_PUSAT",
              isActive: true,
              NOT: { id: kini.id },
            },
          });
          if (adminLain < 1) throw new AdminTerakhir();
        }
      }
      await tx.user.update({ where: { id: target.id }, data });
    });
  } catch (e) {
    if (e instanceof AdminTerakhir) {
      return { ok: false, error: "Tidak bisa menonaktifkan atau menurunkan admin aktif terakhir" };
    }
    if (e instanceof CabutDiriSendiri) {
      return {
        ok: false,
        error: "Tidak bisa menonaktifkan atau menurunkan peran akun sendiri",
      };
    }
    if (e instanceof TargetHilang)
      return { ok: false, error: "User tidak ditemukan" };
    throw e;
  }
  await logFinActivity(me.id, "updateUser", targetId);
  return { ok: true };
}

export async function deleteUser(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin" };
  const targetId = String(p.id || "");
  if (!targetId) return { ok: false, error: "id wajib" };
  if (targetId === me.id || targetId === me.prismaUserId) {
    return { ok: false, error: "Tidak bisa hapus diri sendiri" };
  }

  const target = await prisma.user.findFirst({
    where: { OR: [{ legacyUserId: targetId }, { id: targetId }] },
  });
  if (!target) return { ok: false, error: "User tidak ditemukan" };

  // Temuan 23 + review kedua: selalu ambil kunci admin dan baca ulang target di bawah
  // kunci, karena target bisa dipromosikan atau diaktifkan setelah bacaan pertama.
  try {
    await prisma.$transaction(async (tx) => {
      await kunciRuangNomor(tx, RUANG_ADMIN);
      const kini = await tx.user.findUnique({ where: { id: target.id } });
      if (!kini) throw new TargetHilang();
      if (kini.role === "ADMIN_PUSAT" && kini.isActive) {
        const adminLain = await tx.user.count({
          where: { role: "ADMIN_PUSAT", isActive: true, NOT: { id: kini.id } },
        });
        if (adminLain < 1) throw new AdminTerakhir();
      }
      await tx.user.delete({ where: { id: kini.id } });
    });
  } catch (e) {
    if (e instanceof AdminTerakhir)
      return { ok: false, error: "Tidak bisa hapus admin terakhir" };
    if (e instanceof TargetHilang)
      return { ok: false, error: "User tidak ditemukan" };
    throw e;
  }
  await logFinActivity(me.id, "deleteUser", targetId);
  return { ok: true };
}
