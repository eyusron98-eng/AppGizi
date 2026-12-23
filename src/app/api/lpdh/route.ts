import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { canAccessDapurSppg } from "@/lib/nota";
import { buildLpdhFromNotas, canManageLpdh } from "@/lib/lpdh";

const lpdhPostSchema = z.object({
  action: z.enum(["simpan_draf", "finalisasi"]),
  dapurKode: z.string().trim().min(2).toUpperCase(),
  periodeKode: z.string().trim().min(4),
  catatan: z.string().trim().max(400).optional().nullable(),
});

async function computeLiveLpdh(dapurId: string, periodeId: string) {
  const [dapur, periode, titikList, notaList] = await Promise.all([
    prisma.dapurInduk.findUniqueOrThrow({ where: { id: dapurId } }),
    prisma.periode.findUniqueOrThrow({ where: { id: periodeId } }),
    prisma.titikLayanan.findMany({
      where: { dapurId, isActive: true },
      select: { pmSps: true },
    }),
    prisma.nota.findMany({
      where: { dapurId, periodeId },
      include: {
        pemasok: { select: { kode: true, nama: true } },
        bahan: { select: { kode: true, kelompok: true } },
        posBiaya: {
          select: { kode: true, nama: true, kelompokPos: true, lpdhSheet: true, lpdhBaris: true },
        },
        _count: { select: { buktiList: true } },
      },
      orderBy: [{ tglBelanja: "asc" }, { noNota: "asc" }],
    }),
  ]);

  const totalPmSps = titikList.reduce((acc, t) => acc + t.pmSps, 0);
  return buildLpdhFromNotas({
    dapurKode: dapur.kode,
    dapurNama: dapur.namaResmi,
    kodeBgn: dapur.kodeBgn,
    periodeKode: periode.kode,
    tanggalMulai: periode.tanggalMulai,
    tanggalSelesai: periode.tanggalSelesai,
    hariLayanan: periode.hariLayanan,
    totalPmSps,
    notaList: notaList.map((n) => ({
      ...n,
      buktiCount: n._count.buktiList,
    })),
  });
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const scopedSppgId = scopeSppgFilter(user);
  const { searchParams } = new URL(request.url);
  const reqDapur = searchParams.get("dapurKode")?.trim().toUpperCase() || "";
  const reqPeriode = searchParams.get("periodeKode")?.trim().toUpperCase() || "";

  const [dapurList, periodeList] = await Promise.all([
    prisma.dapurInduk.findMany({
      where: scopedSppgId ? { sppgId: scopedSppgId } : undefined,
      select: { id: true, kode: true, namaResmi: true, kodeBgn: true, sppgId: true },
      orderBy: { kode: "asc" },
    }),
    prisma.periode.findMany({
      where: { isActive: true },
      select: { id: true, kode: true, tanggalMulai: true, tanggalSelesai: true, hariLayanan: true },
      orderBy: { kode: "desc" },
    }),
  ]);

  const activeDapur =
    (reqDapur ? dapurList.find((d) => d.kode === reqDapur) : dapurList[0]) || null;
  const activePeriode =
    (reqPeriode ? periodeList.find((p) => p.kode === reqPeriode) : periodeList[0]) || null;

  if (!activeDapur || !activePeriode) {
    return NextResponse.json({
      canManage: canManageLpdh(user),
      dapurList,
      periodeList,
      report: null,
      record: null,
    });
  }

  const [report, record] = await Promise.all([
    computeLiveLpdh(activeDapur.id, activePeriode.id),
    prisma.lpdhPeriode.findUnique({
      where: { dapurId_periodeId: { dapurId: activeDapur.id, periodeId: activePeriode.id } },
      include: {
        disusunOleh: { select: { name: true, role: true } },
        difinalisasiOleh: { select: { name: true, role: true } },
      },
    }),
  ]);

  return NextResponse.json({
    canManage: canManageLpdh(user),
    dapurList,
    periodeList,
    activeDapur,
    activePeriode,
    report,
    record,
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageLpdh(user)) {
    return NextResponse.json(
      { error: "Hanya Akuntan SPPG, Kepala SPPG, atau Admin Pusat yang boleh menyusun/memfinalisasi LPDH." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = lpdhPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Parameter LPDH tidak valid." },
      { status: 400 }
    );
  }

  const { action, dapurKode, periodeKode, catatan } = parsed.data;
  const [dapur, periode] = await Promise.all([
    prisma.dapurInduk.findUnique({ where: { kode: dapurKode } }),
    prisma.periode.findUnique({ where: { kode: periodeKode } }),
  ]);

  if (!dapur) return NextResponse.json({ error: `Dapur ${dapurKode} tidak ditemukan.` }, { status: 400 });
  if (!canAccessDapurSppg(user, dapur.sppgId)) {
    return NextResponse.json({ error: "Tidak berwenang menyusun LPDH dapur lain." }, { status: 403 });
  }
  if (!periode) return NextResponse.json({ error: `Periode ${periodeKode} tidak ditemukan.` }, { status: 400 });

  const report = await computeLiveLpdh(dapur.id, periode.id);
  if (report.jumlahNota === 0) {
    return NextResponse.json(
      { error: "Belum ada nota pada dapur dan periode ini untuk disusun menjadi LPDH." },
      { status: 400 }
    );
  }
  if (action === "finalisasi" && report.jumlahNotaDraf > 0) {
    return NextResponse.json(
      {
        error: `Masih ada ${report.jumlahNotaDraf} nota berstatus DRAF. Finalisasi seluruh nota sebelum memfinalisasi LPDH.`,
      },
      { status: 400 }
    );
  }

  const nomor = `LPDH/${dapur.kode}/${periode.kode}`;

  const existing = await prisma.lpdhPeriode.findUnique({
    where: { dapurId_periodeId: { dapurId: dapur.id, periodeId: periode.id } },
  });
  if (existing && existing.status === "FINAL") {
    return NextResponse.json(
      { error: "LPDH periode ini sudah berstatus FINAL dan terkunci." },
      { status: 409 }
    );
  }

  const record = await prisma.lpdhPeriode.upsert({
    where: { dapurId_periodeId: { dapurId: dapur.id, periodeId: periode.id } },
    update: {
      status: action === "finalisasi" ? "FINAL" : "DRAF",
      totalPmSps: report.totalPmSps,
      totalBahanBaku: report.totalBahanBaku,
      totalOperasional: report.totalOperasional,
      totalRelawan: report.totalRelawan,
      totalInsentif: report.totalInsentif,
      totalBelanja: report.totalBelanja,
      jumlahNota: report.jumlahNota,
      jumlahNotaTelat: report.jumlahNotaTelat,
      kodeVerifikasi: report.kodeVerifikasi,
      catatan: catatan ?? existing?.catatan ?? null,
      ...(action === "finalisasi"
        ? { difinalisasiOlehId: user.userId, difinalisasiAt: new Date() }
        : {}),
    },
    create: {
      nomor,
      dapurId: dapur.id,
      periodeId: periode.id,
      status: action === "finalisasi" ? "FINAL" : "DRAF",
      totalPmSps: report.totalPmSps,
      totalBahanBaku: report.totalBahanBaku,
      totalOperasional: report.totalOperasional,
      totalRelawan: report.totalRelawan,
      totalInsentif: report.totalInsentif,
      totalBelanja: report.totalBelanja,
      jumlahNota: report.jumlahNota,
      jumlahNotaTelat: report.jumlahNotaTelat,
      kodeVerifikasi: report.kodeVerifikasi,
      catatan: catatan || null,
      disusunOlehId: user.userId,
      ...(action === "finalisasi"
        ? { difinalisasiOlehId: user.userId, difinalisasiAt: new Date() }
        : {}),
    },
    include: {
      disusunOleh: { select: { name: true, role: true } },
      difinalisasiOleh: { select: { name: true, role: true } },
    },
  });

  return NextResponse.json({ record, report });
}
