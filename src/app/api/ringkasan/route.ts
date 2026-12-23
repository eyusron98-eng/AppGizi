import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import {
  computeRingkasanDapur,
  formatRingkasanWhatsApp,
  type RingkasanIndikatorDapur,
} from "@/lib/ringkasan";

function isoDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Menghasilkan Ringkasan Mingguan per Dapur secara otomatis dari data database:
 * - Pengawas Yayasan (AUDITOR tanpa sppgId) & ADMIN_PUSAT melihat semua dapur.
 * - Pengguna dapur hanya melihat dapurnya sendiri (disaring di server via scopeSppgFilter).
 */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const scopedSppgId = scopeSppgFilter(user);
  const { searchParams } = new URL(request.url);
  const reqPeriode = searchParams.get("periodeKode")?.trim().toUpperCase() || "";
  const mingguParam = searchParams.get("minggu")?.trim() || "semua"; // "semua" | "1" | "2"

  const [dapurList, periodeList] = await Promise.all([
    prisma.dapurInduk.findMany({
      where: scopedSppgId ? { sppgId: scopedSppgId } : undefined,
      include: {
        titikLayanan: { where: { isActive: true }, select: { pmSps: true } },
      },
      orderBy: { kode: "asc" },
    }),
    prisma.periode.findMany({
      where: { isActive: true },
      orderBy: { kode: "desc" },
    }),
  ]);

  const activePeriode =
    (reqPeriode ? periodeList.find((p) => p.kode === reqPeriode) : periodeList[0]) || null;

  if (!activePeriode) {
    return NextResponse.json({
      periodeList,
      activePeriode: null,
      minggu: mingguParam,
      items: [],
      whatsapp: { text: "", waUrl: "" },
    });
  }

  // Cari periode sebelumnya untuk mendeteksi tren naik belanja tambahan antar-periode
  const activeIdx = periodeList.findIndex((p) => p.id === activePeriode.id);
  const prevPeriode = activeIdx >= 0 && activeIdx + 1 < periodeList.length ? periodeList[activeIdx + 1] : null;

  // Tentukan rentang tanggal (Minggu 1 = hari 1..7, Minggu 2 = hari 8..akhir, atau seluruh periode 2 minggu)
  const startMs = activePeriode.tanggalMulai.getTime();
  const endMs = activePeriode.tanggalSelesai.getTime();
  const midMs = startMs + 6 * 24 * 60 * 60 * 1000;

  let rangeStart = activePeriode.tanggalMulai;
  let rangeEnd = activePeriode.tanggalSelesai;
  let hariLayananEfektif = activePeriode.hariLayanan;
  let rentangLabel = `${isoDateOnly(activePeriode.tanggalMulai)} s.d. ${isoDateOnly(activePeriode.tanggalSelesai)}`;

  if (mingguParam === "1") {
    rangeEnd = new Date(Math.min(endMs, midMs));
    hariLayananEfektif = Math.max(1, Math.ceil(activePeriode.hariLayanan / 2));
    rentangLabel = `Minggu 1 (${isoDateOnly(rangeStart)} s.d. ${isoDateOnly(rangeEnd)})`;
  } else if (mingguParam === "2") {
    rangeStart = new Date(Math.min(endMs, midMs + 24 * 60 * 60 * 1000));
    hariLayananEfektif = Math.max(1, Math.floor(activePeriode.hariLayanan / 2));
    rentangLabel = `Minggu 2 (${isoDateOnly(rangeStart)} s.d. ${isoDateOnly(rangeEnd)})`;
  }

  const dapurIds = dapurList.map((d) => d.id);
  const sppgIds = dapurList.map((d) => d.sppgId).filter((id): id is string => Boolean(id));

  const [notasCurrent, notasPrev, lpdhList, dailyLogs] = await Promise.all([
    prisma.nota.findMany({
      where: {
        dapurId: { in: dapurIds },
        periodeId: activePeriode.id,
        tglBelanja: { gte: rangeStart, lte: rangeEnd },
      },
      include: {
        posBiaya: { select: { kelompokPos: true, lpdhSheet: true } },
      },
    }),
    prevPeriode
      ? prisma.nota.findMany({
          where: {
            dapurId: { in: dapurIds },
            periodeId: prevPeriode.id,
          },
          include: {
            posBiaya: { select: { kelompokPos: true, lpdhSheet: true } },
          },
        })
      : Promise.resolve([]),
    prisma.lpdhPeriode.findMany({
      where: { dapurId: { in: dapurIds }, periodeId: activePeriode.id },
      select: { dapurId: true, status: true },
    }),
    sppgIds.length
      ? prisma.kitchenDailyLog.findMany({
          where: {
            kitchen: { sppgId: { in: sppgIds } },
            logDate: { gte: rangeStart, lte: rangeEnd },
          },
          select: {
            logDate: true,
            portionsActual: true,
            portionsPlanned: true,
            kitchen: { select: { sppgId: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const lpdhByDapur = new Map(lpdhList.map((l) => [l.dapurId, l.status]));
  const todayWibIso = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const items: RingkasanIndikatorDapur[] = dapurList.map((dapur) => {
    const pmSps = dapur.titikLayanan.reduce((acc, t) => acc + t.pmSps, 0);

    // Hitung total PM diantar per hari dari KitchenDailyLog (dikelompokkan per tanggal)
    const pmPerDate = new Map<string, number>();
    if (dapur.sppgId) {
      for (const log of dailyLogs) {
        if (log.kitchen.sppgId !== dapur.sppgId) continue;
        const tgl = isoDateOnly(log.logDate);
        const pm = log.portionsActual > 0 ? log.portionsActual : log.portionsPlanned;
        pmPerDate.set(tgl, (pmPerDate.get(tgl) || 0) + pm);
      }
    }

    const dNotas = notasCurrent.filter((n) => n.dapurId === dapur.id);
    let totalBelanja = 0;
    let totalBahanBaku = 0;
    let totalRelawan = 0;
    let totalBelanjaTambahan = 0;
    let jumlahNotaTelat = 0;

    for (const n of dNotas) {
      totalBelanja += n.total;
      if (n.posBiaya.kelompokPos === "BB" || n.posBiaya.lpdhSheet === "B_BahanBaku") {
        totalBahanBaku += n.total;
        if (n.jenis === "TAMBAHAN") totalBelanjaTambahan += n.total;
      }
      if (n.posBiaya.kelompokPos === "SDM-REL" || n.posBiaya.lpdhSheet === "C1_Relawan") {
        totalRelawan += n.total;
      }
      if (n.isTelat) jumlahNotaTelat++;
    }

    // Rasio belanja tambahan pada periode sebelumnya
    let porsiTambahanPeriodeLaluPct: number | null = null;
    if (prevPeriode) {
      const prevNotas = notasPrev.filter((n) => n.dapurId === dapur.id);
      let prevBb = 0;
      let prevTamb = 0;
      for (const n of prevNotas) {
        if (n.posBiaya.kelompokPos === "BB" || n.posBiaya.lpdhSheet === "B_BahanBaku") {
          prevBb += n.total;
          if (n.jenis === "TAMBAHAN") prevTamb += n.total;
        }
      }
      if (prevBb > 0) {
        porsiTambahanPeriodeLaluPct = Math.round((prevTamb / prevBb) * 10000) / 100;
      }
    }

    const statusLpdh = lpdhByDapur.get(dapur.id) || "BELUM";

    return computeRingkasanDapur({
      dapurKode: dapur.kode,
      dapurNama: dapur.namaResmi,
      statusDapur: dapur.status,
      pmSps,
      pmDiantarPerHari: Array.from(pmPerDate.values()),
      hariLayanan: hariLayananEfektif,
      totalBelanja,
      totalBahanBaku,
      totalRelawan,
      totalBelanjaTambahan,
      porsiTambahanPeriodeLaluPct,
      jumlahNota: dNotas.length,
      jumlahNotaTelat,
      statusLpdh,
      tanggalSelesaiPeriode: isoDateOnly(activePeriode.tanggalSelesai),
      tanggalEvaluasi: todayWibIso,
    });
  });

  const whatsapp = formatRingkasanWhatsApp({
    periodeKode: activePeriode.kode,
    rentangLabel,
    items,
  });

  return NextResponse.json({
    periodeList: periodeList.map((p) => ({
      id: p.id,
      kode: p.kode,
      tanggalMulai: isoDateOnly(p.tanggalMulai),
      tanggalSelesai: isoDateOnly(p.tanggalSelesai),
      hariLayanan: p.hariLayanan,
    })),
    activePeriode: {
      id: activePeriode.id,
      kode: activePeriode.kode,
      tanggalMulai: isoDateOnly(activePeriode.tanggalMulai),
      tanggalSelesai: isoDateOnly(activePeriode.tanggalSelesai),
      hariLayanan: activePeriode.hariLayanan,
    },
    minggu: mingguParam,
    rentangLabel,
    items,
    whatsapp,
  });
}
