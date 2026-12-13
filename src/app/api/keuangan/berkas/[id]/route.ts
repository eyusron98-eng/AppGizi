import { NextResponse } from "next/server";
import { canAccessKeuangan, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveFinActor } from "@/lib/keuangan/context";
import { downloadDriveFile, driveFileIdDari } from "@/lib/keuangan/drive";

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

  // Cari catatan yang merujuk berkas ini untuk mengetahui dapurnya. Pencarian "contains"
  // hanya penyaring awal; kecocokan ditentukan oleh ID Drive yang persis sama (review ketiga).
  const persis = <T extends { url: string }>(rows: T[]) => rows.find((r) => driveFileIdDari(r.url) === id);
  const [txRows, vaRows, notaRows, kwRows, unggahSendiri, insentifRows] = await Promise.all([
    prisma.finTransaksi
      .findMany({ where: { buktiUrl: { contains: id } }, select: { dapurId: true, buktiUrl: true }, take: 20 })
      .then((r) => r.map((x) => ({ dapurId: x.dapurId, url: x.buktiUrl }))),
    prisma.finVATopup
      .findMany({ where: { buktiUrl: { contains: id } }, select: { dapurId: true, buktiUrl: true }, take: 20 })
      .then((r) => r.map((x) => ({ dapurId: x.dapurId, url: x.buktiUrl }))),
    prisma.finPengajuanItem
      .findMany({ where: { notaUrl: { contains: id } }, select: { dapurId: true, notaUrl: true }, take: 20 })
      .then((r) => r.map((x) => ({ dapurId: x.dapurId, url: x.notaUrl }))),
    prisma.finKwitansiFile.findMany({
      where: { OR: [{ fileId: id }, { url: { contains: id } }] },
      select: { dapurId: true, fileId: true, url: true },
      take: 20,
    }),
    // Bukti yang baru diunggah tapi belum tersimpan di transaksi: boleh dilihat pengunggahnya.
    // ID asli selalu di akhir catatan, jadi nama berkas buatan pengguna tidak bisa menirunya.
    prisma.finAuditLog.findFirst({
      where: { userId: me.id, action: "uploadBukti", reference: { endsWith: `(${id})` } },
      select: { id: true },
    }),
    // Kuitansi insentif bertanda tangan yang diunggah PIC (review ketiga, lpdh.ts:688).
    prisma.finInsentifBayar
      .findMany({ where: { dataJson: { contains: id } }, select: { dapurId: true, dataJson: true }, take: 20 })
      .then((r) =>
        r.map((x) => {
          let d: Record<string, unknown> = {};
          try {
            d = JSON.parse(x.dataJson || "{}");
          } catch {}
          return { dapurId: x.dapurId, url: String(d.ttd_file_id || d.ttd_url || "") };
        }),
      ),
  ]);
  const tx = persis(txRows);
  const va = persis(vaRows);
  const nota = persis(notaRows);
  const insentif = persis(insentifRows);
  const kw = kwRows.find((r) => r.fileId === id || driveFileIdDari(r.url) === id);

  const dapurRujukan = [tx, va, nota, insentif].filter(Boolean).map((r) => r!.dapurId);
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
      // Jangan simpan di cache peramban: URL sama bisa dibuka akun lain di peramban yang sama.
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // Kuitansi HTML memuat teks isian pengguna: jalankan tanpa skrip.
      "Content-Security-Policy": "sandbox; default-src 'none'; img-src data: 'self'; style-src 'unsafe-inline'",
    },
  });
}
