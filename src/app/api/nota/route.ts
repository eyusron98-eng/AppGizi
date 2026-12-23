import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import {
  canCreateKoreksiNota,
  canCreateNota,
  canImportCsvNota,
  createNotaSchema,
} from "@/lib/nota";
import { createNotaAtomic, notaDetailInclude, NotaDomainError } from "@/lib/nota-server";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const dapurKode = searchParams.get("dapurKode")?.trim().toUpperCase() || "";
  const periodeKode = searchParams.get("periodeKode")?.trim().toUpperCase() || "";
  const status = searchParams.get("status")?.trim().toUpperCase() || "";
  const posBiayaKode = searchParams.get("posBiayaKode")?.trim().toUpperCase() || "";
  const telatOnly = searchParams.get("telatOnly") === "true";
  const q = searchParams.get("q")?.trim() || "";

  // Penyaringan wajib di sisi server berdasarkan SPPG/dapur milik pengguna
  const scopedSppgId = scopeSppgFilter(user);

  const dapurWhere: Prisma.DapurIndukWhereInput = scopedSppgId ? { sppgId: scopedSppgId } : {};

  const where: Prisma.NotaWhereInput = {
    ...(scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : {}),
    ...(dapurKode ? { dapur: { ...(scopedSppgId ? { sppgId: scopedSppgId } : {}), kode: dapurKode } } : {}),
    ...(periodeKode ? { periode: { kode: periodeKode } } : {}),
    ...(status === "DRAF" || status === "FINAL" || status === "KOREKSI" ? { status } : {}),
    ...(posBiayaKode ? { posBiaya: { kode: posBiayaKode } } : {}),
    ...(telatOnly ? { isTelat: true } : {}),
    ...(q
      ? {
          OR: [
            { noNota: { contains: q, mode: "insensitive" } },
            { uraian: { contains: q, mode: "insensitive" } },
            { pemasok: { nama: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [notaList, dapurList, periodeList, pemasokAll, bahanList, posBiayaList] = await Promise.all([
    prisma.nota.findMany({
      where,
      include: notaDetailInclude,
      orderBy: [{ tglBelanja: "desc" }, { createdAt: "desc" }],
      take: 300,
    }),
    prisma.dapurInduk.findMany({
      where: dapurWhere,
      select: { id: true, kode: true, namaResmi: true, status: true, sppgId: true },
      orderBy: { kode: "asc" },
    }),
    prisma.periode.findMany({
      where: { isActive: true },
      select: { id: true, kode: true, tanggalMulai: true, tanggalSelesai: true, hariLayanan: true },
      orderBy: { kode: "desc" },
    }),
    prisma.pemasok.findMany({
      where: { isActive: true },
      select: {
        id: true,
        kode: true,
        nama: true,
        jenis: true,
        pihakBerelasi: true,
        dapurDilayani: true,
      },
      orderBy: { kode: "asc" },
    }),
    prisma.bahanInduk.findMany({
      where: { isActive: true },
      include: { konversiSatuan: { where: { isActive: true }, orderBy: { satuanPemasok: "asc" } } },
      orderBy: { kode: "asc" },
    }),
    prisma.posBiaya.findMany({
      where: { isActive: true },
      select: { id: true, kode: true, nama: true, kelompokPos: true, lpdhSheet: true },
      orderBy: [{ lpdhSheet: "asc" }, { lpdhBaris: "asc" }, { kode: "asc" }],
    }),
  ]);

  const allowedDapurKodes = new Set(dapurList.map((d) => d.kode));
  const pemasokList = scopedSppgId
    ? pemasokAll.filter(
        (p) => p.dapurDilayani.length === 0 || p.dapurDilayani.some((kd) => allowedDapurKodes.has(kd))
      )
    : pemasokAll;

  let totalNominal = 0;
  let jumlahTelat = 0;
  let jumlahDraf = 0;
  let jumlahFinal = 0;
  let jumlahKoreksi = 0;
  for (const n of notaList) {
    totalNominal += n.total;
    if (n.isTelat) jumlahTelat++;
    if (n.status === "DRAF") jumlahDraf++;
    else if (n.status === "FINAL") jumlahFinal++;
    else if (n.status === "KOREKSI") jumlahKoreksi++;
  }

  return NextResponse.json({
    permissions: {
      canCreate: canCreateNota(user),
      canKoreksi: canCreateKoreksiNota(user),
      canImport: canImportCsvNota(user),
    },
    summary: {
      totalNota: notaList.length,
      totalNominal,
      jumlahTelat,
      jumlahDraf,
      jumlahFinal,
      jumlahKoreksi,
    },
    notaList,
    options: {
      dapurList,
      periodeList,
      pemasokList,
      bahanList,
      posBiayaList,
    },
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canCreateNota(user)) {
    return NextResponse.json(
      { error: "Peran Anda tidak diizinkan mencatat nota belanja." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = createNotaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data nota tidak valid" },
      { status: 400 }
    );
  }

  try {
    const result = await prisma.$transaction((tx) =>
      createNotaAtomic(tx, {
        user,
        ...parsed.data,
      })
    );
    return NextResponse.json(
      { nota: result.nota, duplicate: result.duplicate },
      { status: result.duplicate ? 200 : 201 }
    );
  } catch (error) {
    if (error instanceof NotaDomainError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    if (error instanceof Error && error.message.includes("Unique")) {
      return NextResponse.json(
        { error: "Nomor nota atau kunci permintaan sudah terdaftar (duplikat ditolak)." },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: "Gagal menyimpan nota belanja." }, { status: 500 });
  }
}
