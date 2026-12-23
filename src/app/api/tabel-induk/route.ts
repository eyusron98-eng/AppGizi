import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { canEditTabelInduk } from "@/lib/tabel-induk";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const scopedSppgId = scopeSppgFilter(user);

  // Penyaringan dapur & titik layanan wajib di server berdasarkan SPPG milik pengguna
  const dapurWhere = scopedSppgId ? { sppgId: scopedSppgId } : undefined;
  const titikWhere = scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : undefined;

  const [entitas, dapur, periode, titikLayanan, pemasok, bahan, posBiaya, sppgs] =
    await Promise.all([
      prisma.entitas.findMany({ orderBy: { kode: "asc" } }),
      prisma.dapurInduk.findMany({
        where: dapurWhere,
        include: {
          entitas: { select: { id: true, kode: true, nama: true } },
          sppg: { select: { id: true, code: true, name: true } },
        },
        orderBy: { kode: "asc" },
      }),
      prisma.periode.findMany({ orderBy: { kode: "desc" } }),
      prisma.titikLayanan.findMany({
        where: titikWhere,
        include: {
          dapur: { select: { id: true, kode: true, namaResmi: true } },
        },
        orderBy: [{ dapur: { kode: "asc" } }, { kodeTitik: "asc" }],
      }),
      prisma.pemasok.findMany({ orderBy: { kode: "asc" } }),
      prisma.bahanInduk.findMany({
        include: {
          konversiSatuan: { where: { isActive: true }, orderBy: { satuanPemasok: "asc" } },
        },
        orderBy: { kode: "asc" },
      }),
      prisma.posBiaya.findMany({
        orderBy: [{ lpdhSheet: "asc" }, { lpdhBaris: "asc" }, { kode: "asc" }],
      }),
      canEditTabelInduk(user)
        ? prisma.sppg.findMany({
            select: { id: true, code: true, name: true },
            orderBy: { code: "asc" },
          })
        : Promise.resolve([]),
    ]);

  // Untuk pengguna dapur non-pusat, saring pemasok ke yang melayani dapur pengguna (atau global)
  const dapurKodes = new Set(dapur.map((d) => d.kode));
  const filteredPemasok = scopedSppgId
    ? pemasok.filter(
        (p) =>
          p.dapurDilayani.length === 0 ||
          p.dapurDilayani.some((kd) => dapurKodes.has(kd))
      )
    : pemasok;

  return NextResponse.json({
    canEdit: canEditTabelInduk(user),
    userRole: user.role,
    entitas,
    dapur,
    periode,
    titikLayanan,
    pemasok: filteredPemasok,
    bahan,
    posBiaya,
    sppgs,
  });
}
