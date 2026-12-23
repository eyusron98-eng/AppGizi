import { NextResponse } from "next/server";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import {
  reconcileKoperasiBulanan,
  verifyKoperasiBridgeToken,
} from "@/lib/koperasi-bridge";
import { canCreateNota } from "@/lib/nota";

const rekonPostSchema = z.object({
  bulan: z.string().regex(/^\d{4}-\d{2}$/, "Format bulan harus YYYY-MM"),
  dapurKode: z.string().trim().toUpperCase().optional(),
  fakturKoperasi: z.array(
    z.object({
      noFaktur: z.string().trim().min(2),
      dapurKode: z.string().trim().min(2).toUpperCase(),
      tanggal: z.string().trim().default(""),
      totalHargaJual: z.number().finite().min(0),
    })
  ),
});

function monthBoundsUtc(bulan: string): { start: Date; end: Date } {
  const [y, m] = bulan.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));
  return { start, end };
}

/**
 * Mengambil ringkasan nota dapur dari Koperasi (pihak berelasi) per bulan untuk rekonsiliasi.
 * Dapat dipanggil oleh:
 * 1. Sistem Koperasi ISS memakai bearer token `KOPERASI_BRIDGE_TOKEN` (hanya melihat nota dari pemasok Koperasi), ATAU
 * 2. Pengguna AppGizi yang login (disaring sesuai dapur/SPPG di server).
 */
export async function GET(request: Request) {
  const isBridge = verifyKoperasiBridgeToken(request.headers.get("authorization"));
  const user = isBridge ? null : await getSessionUser();
  if (!isBridge && !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const nowWib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const bulan = searchParams.get("bulan")?.trim() || nowWib.toISOString().slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(bulan)) {
    return NextResponse.json({ error: "Format bulan harus YYYY-MM." }, { status: 400 });
  }
  const dapurKode = searchParams.get("dapurKode")?.trim().toUpperCase() || "";
  const { start, end } = monthBoundsUtc(bulan);

  const scopedSppgId = user ? scopeSppgFilter(user) : undefined;

  const where: Prisma.NotaWhereInput = {
    tglBelanja: { gte: start, lt: end },
    pemasok: { OR: [{ pihakBerelasi: true }, { jenis: "KOPERASI" }] },
    ...(scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : {}),
    ...(dapurKode
      ? { dapur: { ...(scopedSppgId ? { sppgId: scopedSppgId } : {}), kode: dapurKode } }
      : {}),
  };

  const [notaList, dapurList] = await Promise.all([
    prisma.nota.findMany({
      where,
      select: {
        id: true,
        noNota: true,
        tglBelanja: true,
        uraian: true,
        qty: true,
        satuan: true,
        hargaSatuan: true,
        total: true,
        status: true,
        keterangan: true,
        dapur: { select: { kode: true, namaResmi: true } },
        pemasok: { select: { kode: true, nama: true } },
        periode: { select: { kode: true } },
      },
      orderBy: [{ tglBelanja: "desc" }, { noNota: "asc" }],
    }),
    prisma.dapurInduk.findMany({
      where: scopedSppgId ? { sppgId: scopedSppgId } : undefined,
      select: { id: true, kode: true, namaResmi: true },
      orderBy: { kode: "asc" },
    }),
  ]);

  const totalFinal = notaList
    .filter((n) => n.status !== "DRAF")
    .reduce((acc, n) => acc + n.total, 0);
  const totalDraf = notaList
    .filter((n) => n.status === "DRAF")
    .reduce((acc, n) => acc + n.total, 0);

  return NextResponse.json({
    bulan,
    canConfirm: user ? canCreateNota(user) : false,
    dapurList,
    summary: {
      jumlahNota: notaList.length,
      jumlahMenungguKonfirmasi: notaList.filter((n) => n.status === "DRAF").length,
      totalNotaFinal: totalFinal,
      totalNotaDraf: totalDraf,
    },
    notaList: notaList.map((n) => ({
      ...n,
      tglBelanja: n.tglBelanja.toISOString().slice(0, 10),
    })),
  });
}

/**
 * Menjalankan rekonsiliasi bulanan: membandingkan daftar faktur Koperasi (harga jual)
 * terhadap nota dapur dari Koperasi di AppGizi dan mengembalikan daftar selisih.
 */
export async function POST(request: Request) {
  const isBridge = verifyKoperasiBridgeToken(request.headers.get("authorization"));
  const user = isBridge ? null : await getSessionUser();
  if (!isBridge && !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = rekonPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Parameter rekonsiliasi tidak valid." },
      { status: 400 }
    );
  }

  const { bulan, dapurKode, fakturKoperasi } = parsed.data;
  const { start, end } = monthBoundsUtc(bulan);
  const scopedSppgId = user ? scopeSppgFilter(user) : undefined;

  const allowedDapurs = await prisma.dapurInduk.findMany({
    where: scopedSppgId ? { sppgId: scopedSppgId } : undefined,
    select: { kode: true },
  });
  const allowedSet = new Set(allowedDapurs.map((d) => d.kode));

  const filteredFaktur = fakturKoperasi.filter((f) => {
    if (dapurKode && f.dapurKode !== dapurKode) return false;
    if (scopedSppgId && !allowedSet.has(f.dapurKode)) return false;
    return true;
  });

  const notaList = await prisma.nota.findMany({
    where: {
      tglBelanja: { gte: start, lt: end },
      pemasok: { OR: [{ pihakBerelasi: true }, { jenis: "KOPERASI" }] },
      ...(scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : {}),
      ...(dapurKode
        ? { dapur: { ...(scopedSppgId ? { sppgId: scopedSppgId } : {}), kode: dapurKode } }
        : {}),
    },
    select: {
      noNota: true,
      tglBelanja: true,
      total: true,
      status: true,
      dapur: { select: { kode: true } },
    },
  });

  const hasil = reconcileKoperasiBulanan(
    filteredFaktur,
    notaList.map((n) => ({
      noNota: n.noNota,
      dapurKode: n.dapur.kode,
      tglBelanja: n.tglBelanja.toISOString().slice(0, 10),
      total: n.total,
      status: n.status,
    }))
  );

  return NextResponse.json({ bulan, hasil });
}
