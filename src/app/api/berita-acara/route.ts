import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { canAccessDapurSppg } from "@/lib/nota";
import { acquireNotaAdvisoryLock } from "@/lib/nota-server";
import {
  buildBeritaAcaraFromNotas,
  canApproveBeritaAcara,
  canGenerateBeritaAcara,
} from "@/lib/berita-acara";

const createBaSchema = z.object({
  dapurKode: z.string().trim().min(2).toUpperCase(),
  periodeKode: z.string().trim().min(4),
  catatan: z.string().trim().max(400).optional().nullable(),
});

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
      permissions: {
        canGenerate: canGenerateBeritaAcara(user),
        canApprove: canApproveBeritaAcara(user),
      },
      dapurList,
      periodeList,
      live: null,
      riwayat: [],
    });
  }

  const [notaList, riwayat] = await Promise.all([
    prisma.nota.findMany({
      where: { dapurId: activeDapur.id, periodeId: activePeriode.id },
      include: {
        pemasok: { select: { kode: true, nama: true, pihakBerelasi: true } },
        posBiaya: { select: { kode: true, nama: true, kelompokPos: true, lpdhSheet: true } },
      },
      orderBy: [{ tglBelanja: "asc" }, { noNota: "asc" }],
    }),
    prisma.beritaAcara.findMany({
      where: { dapurId: activeDapur.id, periodeId: activePeriode.id },
      include: {
        dibuatOleh: { select: { name: true, role: true } },
        disetujuiOleh: { select: { name: true, role: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const live = buildBeritaAcaraFromNotas(activeDapur.kode, activePeriode.kode, notaList);

  return NextResponse.json({
    permissions: {
      canGenerate: canGenerateBeritaAcara(user),
      canApprove: canApproveBeritaAcara(user),
    },
    dapurList,
    periodeList,
    activeDapur,
    activePeriode,
    live,
    riwayat,
  });
}

/**
 * Menerbitkan dokumen Berita Acara dari tabel Nota per dapur & periode.
 * Menolak bila belum ada nota atau masih ada nota berstatus DRAF.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canGenerateBeritaAcara(user)) {
    return NextResponse.json(
      { error: "Hanya Akuntan SPPG, Kepala SPPG, atau Admin Pusat yang boleh menerbitkan Berita Acara." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createBaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Parameter Berita Acara tidak valid." },
      { status: 400 }
    );
  }

  const { dapurKode, periodeKode, catatan } = parsed.data;
  const [dapur, periode] = await Promise.all([
    prisma.dapurInduk.findUnique({ where: { kode: dapurKode } }),
    prisma.periode.findUnique({ where: { kode: periodeKode } }),
  ]);

  if (!dapur) return NextResponse.json({ error: `Dapur ${dapurKode} tidak ditemukan.` }, { status: 400 });
  if (!canAccessDapurSppg(user, dapur.sppgId)) {
    return NextResponse.json({ error: "Tidak berwenang menerbitkan Berita Acara dapur lain." }, { status: 403 });
  }
  if (!periode) return NextResponse.json({ error: `Periode ${periodeKode} tidak ditemukan.` }, { status: 400 });

  const result = await prisma.$transaction(async (tx) => {
    await acquireNotaAdvisoryLock(tx, `ba:${dapur.id}:${periode.id}`);

    const notaList = await tx.nota.findMany({
      where: { dapurId: dapur.id, periodeId: periode.id },
      include: {
        pemasok: { select: { kode: true, nama: true, pihakBerelasi: true } },
        posBiaya: { select: { kode: true, nama: true, kelompokPos: true, lpdhSheet: true } },
      },
      orderBy: [{ tglBelanja: "asc" }, { noNota: "asc" }],
    });

    if (notaList.length === 0) {
      return { error: "Belum ada nota pada dapur dan periode ini.", status: 400 as const };
    }

    const summary = buildBeritaAcaraFromNotas(dapur.kode, periode.kode, notaList);
    if (summary.jumlahDraf > 0) {
      return {
        error: `Masih ada ${summary.jumlahDraf} nota berstatus DRAF. Finalisasi seluruh nota terlebih dahulu sebelum menerbitkan Berita Acara.`,
        status: 400 as const,
      };
    }

    const existingCount = await tx.beritaAcara.count({
      where: { dapurId: dapur.id, periodeId: periode.id },
    });
    const nomor = `BA/${dapur.kode}/${periode.kode}/${String(existingCount + 1).padStart(2, "0")}`;

    const item = await tx.beritaAcara.create({
      data: {
        nomor,
        dapurId: dapur.id,
        periodeId: periode.id,
        status: "DRAF",
        jumlahNota: summary.jumlahNota,
        totalNominal: summary.totalNominal,
        kodeVerifikasi: summary.kodeVerifikasi,
        snapshotJson: summary as unknown as object,
        catatan: catatan || null,
        dibuatOlehId: user.userId,
      },
      include: {
        dibuatOleh: { select: { name: true, role: true } },
      },
    });
    return { item };
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ item: result.item }, { status: 201 });
}
