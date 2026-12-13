import { NextResponse } from "next/server";
import { canAccessKeuangan, getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { resolveFinActor } from "@/lib/keuangan/context";
import { bolehBukaBerkas, rangkumRujukanBerkas } from "@/lib/keuangan/berkas-akses";
import { downloadDriveFile, driveFileIdDari } from "@/lib/keuangan/drive";

/**
 * Sajikan berkas keuangan (bukti, nota, kuitansi, arsip kwitansi) hanya untuk peran dan
 * dapur yang berhak. Berkas baru tidak lagi dibagikan "siapa saja yang punya link"
 * (review kedua, pengajuan.ts:283; triase temuan 49).
 */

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

  // Cari SEMUA catatan yang merujuk berkas ini untuk mengetahui dapurnya. Pencarian
  // "contains" hanya penyaring awal; kecocokan ditentukan oleh ID Drive yang persis sama.
  // Semua kecocokan persis dikumpulkan (bukan hanya yang pertama), dan bila hasil sebuah
  // tabel mencapai batas, daftar rujukan dianggap tidak lengkap sehingga berkas lama tanpa
  // catatan asal tidak dibuka untuk akun satu dapur (review kelima, route.ts:29).
  const BATAS = 200;
  const [txRows, vaRows, notaRows, kwRows, asal, insentifRows] = await Promise.all([
    prisma.finTransaksi
      .findMany({ where: { buktiUrl: { contains: id } }, select: { dapurId: true, buktiUrl: true }, take: BATAS })
      .then((r) => r.map((x) => ({ dapurId: x.dapurId, url: x.buktiUrl }))),
    prisma.finVATopup
      .findMany({ where: { buktiUrl: { contains: id } }, select: { dapurId: true, buktiUrl: true }, take: BATAS })
      .then((r) => r.map((x) => ({ dapurId: x.dapurId, url: x.buktiUrl }))),
    prisma.finPengajuanItem
      .findMany({ where: { notaUrl: { contains: id } }, select: { dapurId: true, notaUrl: true }, take: BATAS })
      .then((r) => r.map((x) => ({ dapurId: x.dapurId, url: x.notaUrl }))),
    prisma.finKwitansiFile.findMany({
      where: { OR: [{ fileId: id }, { url: { contains: id } }] },
      select: { dapurId: true, fileId: true, url: true },
      take: BATAS,
    }),
    // Asal berkas yang dicatat server saat unggah. Catatan log aktivitas tidak lagi dipakai
    // sebagai bukti unggah, karena impor Sheet ikut menyalin log (review keempat).
    prisma.finBerkas.findUnique({ where: { fileId: id } }),
    // Kuitansi insentif bertanda tangan yang diunggah PIC (review ketiga, lpdh.ts:688).
    prisma.finInsentifBayar
      .findMany({ where: { dataJson: { contains: id } }, select: { dapurId: true, dataJson: true }, take: BATAS })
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
  const { dapurRujukan, dapurArsipKwitansi, lengkap } = rangkumRujukanBerkas({
    id,
    batas: BATAS,
    idDari: driveFileIdDari,
    sumber: [txRows, vaRows, notaRows, insentifRows],
    arsip: kwRows,
  });

  const boleh = bolehBukaBerkas({
    peran: me.role,
    userId: me.id,
    dapur: me.dapur,
    asal: asal ? { userId: asal.userId, dapurId: asal.dapurId } : null,
    dapurArsipKwitansi,
    dapurRujukan,
    rujukanLengkap: lengkap,
  });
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
