import { NextResponse } from "next/server";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { canAccessDapurSppg } from "@/lib/nota";
import { buildLpdhFromNotas, generateLpdhWorkbookBuffer } from "@/lib/lpdh";

/**
 * Mengunduh berkas Excel resmi PPK 14-sheet (`LPDH_SPPG.xlsx`) yang terisi otomatis
 * dari tabel Nota dan TitikLayanan pada dapur & periode terpilih (tanpa ketik ulang).
 */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const dapurKode = searchParams.get("dapurKode")?.trim().toUpperCase() || "";
  const periodeKode = searchParams.get("periodeKode")?.trim().toUpperCase() || "";

  if (!dapurKode || !periodeKode) {
    return NextResponse.json(
      { error: "Parameter dapurKode dan periodeKode wajib diisi." },
      { status: 400 }
    );
  }

  const [dapur, periode] = await Promise.all([
    prisma.dapurInduk.findUnique({ where: { kode: dapurKode } }),
    prisma.periode.findUnique({ where: { kode: periodeKode } }),
  ]);

  if (!dapur) return NextResponse.json({ error: `Dapur ${dapurKode} tidak ditemukan.` }, { status: 404 });
  if (!canAccessDapurSppg(user, dapur.sppgId)) {
    return NextResponse.json({ error: "Tidak berwenang mengunduh LPDH dapur lain." }, { status: 403 });
  }
  if (!periode) {
    return NextResponse.json({ error: `Periode ${periodeKode} tidak ditemukan.` }, { status: 404 });
  }

  const [titikList, notaList, savedRecord] = await Promise.all([
    prisma.titikLayanan.findMany({ where: { dapurId: dapur.id, isActive: true }, select: { pmSps: true } }),
    prisma.nota.findMany({
      where: { dapurId: dapur.id, periodeId: periode.id },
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
    prisma.lpdhPeriode.findUnique({
      where: { dapurId_periodeId: { dapurId: dapur.id, periodeId: periode.id } },
      select: { nomor: true },
    }),
  ]);

  const totalPmSps = titikList.reduce((acc, t) => acc + t.pmSps, 0);
  const report = buildLpdhFromNotas({
    dapurKode: dapur.kode,
    dapurNama: dapur.namaResmi,
    kodeBgn: dapur.kodeBgn,
    periodeKode: periode.kode,
    tanggalMulai: periode.tanggalMulai,
    tanggalSelesai: periode.tanggalSelesai,
    hariLayanan: periode.hariLayanan,
    totalPmSps,
    notaList: notaList.map((n) => ({ ...n, buktiCount: n._count.buktiList })),
  });

  const templatePath = path.join(process.cwd(), "public/templates/LPDH_SPPG.xlsx");
  const nomor = savedRecord?.nomor || `LPDH/${dapur.kode}/${periode.kode}`;
  const buffer = await generateLpdhWorkbookBuffer(templatePath, report, nomor);
  const filename = `LPDH_${dapur.kode}_${periode.kode}.xlsx`;

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
