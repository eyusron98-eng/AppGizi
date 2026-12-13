import { NextResponse } from "next/server";
import { canAccessKeuangan, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveFinActor } from "@/lib/keuangan/context";
import { downloadDriveFile } from "@/lib/keuangan/drive";

/**
 * Sajikan berkas keuangan (bukti, nota, kuitansi, arsip kwitansi) hanya untuk peran dan
 * dapur yang berhak. Berkas baru tidak lagi dibagikan "siapa saja yang punya link"
 * (review kedua, pengajuan.ts:283; triase temuan 49).
 */
const SEMUA_DAPUR = new Set(["admin", "yayasan", "asisten"]);

export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(id)) {
    return NextResponse.json({ ok: false, error: "Berkas tidak valid" }, { status: 400 });
  }
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ ok: false, error: "Sesi tidak valid" }, { status: 401 });
  if (!canAccessKeuangan(session.role)) {
    return NextResponse.json({ ok: false, error: "Akses ditolak" }, { status: 403 });
  }
  const me = resolveFinActor(session, {});
  if (!me) return NextResponse.json({ ok: false, error: "Akses ditolak" }, { status: 403 });

  // Cari catatan yang merujuk berkas ini untuk mengetahui dapurnya.
  const [tx, va, nota, kw, unggahSendiri] = await Promise.all([
    prisma.finTransaksi.findFirst({ where: { buktiUrl: { contains: id } }, select: { dapurId: true } }),
    prisma.finVATopup.findFirst({ where: { buktiUrl: { contains: id } }, select: { dapurId: true } }),
    prisma.finPengajuanItem.findFirst({ where: { notaUrl: { contains: id } }, select: { dapurId: true } }),
    prisma.finKwitansiFile.findFirst({
      where: { OR: [{ fileId: id }, { url: { contains: id } }] },
      select: { dapurId: true },
    }),
    // Bukti yang baru diunggah tapi belum tersimpan di transaksi: boleh dilihat pengunggahnya.
    prisma.finAuditLog.findFirst({
      where: { userId: me.id, action: "uploadBukti", reference: { contains: `(${id})` } },
      select: { id: true },
    }),
  ]);

  const dapurRujukan = [tx, va, nota].filter(Boolean).map((r) => r!.dapurId);
  let boleh = false;
  if (SEMUA_DAPUR.has(me.role)) {
    boleh = Boolean(dapurRujukan.length || kw || unggahSendiri);
  } else if (me.role === "akuntan" || me.role === "pic") {
    boleh = Boolean(
      unggahSendiri || (me.dapur && (dapurRujukan.includes(me.dapur) || kw?.dapurId === me.dapur))
    );
  } else if (me.role === "aslap") {
    // Arsip kwitansi berisi nominal per orang: tidak untuk aslap.
    boleh = Boolean(unggahSendiri);
  }
  if (!boleh) return NextResponse.json({ ok: false, error: "Berkas tidak ditemukan" }, { status: 404 });

  const thumb = new URL(request.url).searchParams.get("thumb") === "1";
  const file = await downloadDriveFile(id, thumb);
  if (!file) return NextResponse.json({ ok: false, error: "Berkas tidak bisa diambil" }, { status: 502 });

  return new NextResponse(new Uint8Array(file.buf), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": `inline; filename="${file.name.replace(/[^A-Za-z0-9._-]+/g, "_")}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
      // Kuitansi HTML memuat teks isian pengguna: jalankan tanpa skrip.
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'",
    },
  });
}
