import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  canAccessDapurSppg,
  canCreateKoreksiNota,
  createKoreksiSchema,
  hitungKeterlambatanNota,
  hitungTotalNota,
} from "@/lib/nota";
import { acquireNotaAdvisoryLock, notaDetailInclude } from "@/lib/nota-server";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Aturan dasar kamus-data.md:
 * Tidak ada hapus untuk transaksi. Koreksi selalu berupa baris baru (status = KOREKSI)
 * yang menunjuk nota asal (koreksiDariId / koreksiDariNoNota) beserta alasannya.
 */
export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canCreateKoreksiNota(user)) {
    return NextResponse.json(
      { error: "Hanya Akuntan SPPG, Kepala SPPG, atau Admin Pusat yang boleh membuat koreksi nota." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!id) return NextResponse.json({ error: "ID nota asal wajib diisi." }, { status: 400 });

  const body = await request.json().catch(() => null);
  const parsed = createKoreksiSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data koreksi tidak valid." },
      { status: 400 }
    );
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      if (parsed.data.idempotencyKey) {
        const dup = await tx.nota.findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          include: notaDetailInclude,
        });
        if (dup) return { kind: "duplicate" as const, nota: dup };
      }

      const asal = await tx.nota.findUnique({
        where: { id },
        include: { dapur: { select: { id: true, kode: true, sppgId: true } } },
      });
      if (!asal) return { kind: "not_found" as const };
      if (!canAccessDapurSppg(user, asal.dapur.sppgId)) {
        return { kind: "forbidden" as const };
      }

      // Kunci nomor koreksi terhadap nota asal agar urutan K01, K02 tidak pernah bentrok
      await acquireNotaAdvisoryLock(tx, `koreksi:${asal.id}`);

      const jumlahKoreksiSebelumnya = await tx.nota.count({
        where: { koreksiDariId: asal.id },
      });
      const noNotaKoreksi = `${asal.noNota}-K${String(jumlahKoreksiSebelumnya + 1).padStart(2, "0")}`;

      const tglBelanjaDate = parsed.data.tglBelanja
        ? new Date(`${parsed.data.tglBelanja}T00:00:00.000Z`)
        : asal.tglBelanja;
      const tglInputNow = new Date();
      const { selisihHariInput, isTelat } = hitungKeterlambatanNota(tglBelanjaDate, tglInputNow);

      const total = hitungTotalNota(parsed.data.qty, parsed.data.hargaSatuan, {
        allowNegativeQty: true,
      });

      const koreksi = await tx.nota.create({
        data: {
          noNota: noNotaKoreksi,
          tglBelanja: tglBelanjaDate,
          tglInput: tglInputNow,
          isTelat,
          selisihHariInput,
          periodeId: asal.periodeId,
          dapurId: asal.dapurId,
          pemasokId: asal.pemasokId,
          bahanId: asal.bahanId,
          posBiayaId: asal.posBiayaId,
          uraian: parsed.data.uraian?.trim() || asal.uraian,
          qty: parsed.data.qty,
          satuan: parsed.data.satuan?.trim() || asal.satuan,
          hargaSatuan: parsed.data.hargaSatuan,
          total,
          jenis: asal.jenis,
          pencatatId: user.userId,
          pencatatPeran: user.role,
          status: "KOREKSI",
          koreksiDariId: asal.id,
          koreksiDariNoNota: asal.noNota,
          alasanKoreksi: parsed.data.alasanKoreksi.trim(),
          keterangan: parsed.data.keterangan?.trim() || null,
          idempotencyKey: parsed.data.idempotencyKey || null,
        },
        include: notaDetailInclude,
      });

      return { kind: "created" as const, nota: koreksi };
    });

    if (result.kind === "not_found") {
      return NextResponse.json({ error: "Nota asal tidak ditemukan." }, { status: 404 });
    }
    if (result.kind === "forbidden") {
      return NextResponse.json(
        { error: "Tidak berwenang mengoreksi nota milik dapur lain." },
        { status: 403 }
      );
    }
    if (result.kind === "duplicate") {
      return NextResponse.json({ nota: result.nota, duplicate: true }, { status: 200 });
    }
    return NextResponse.json({ nota: result.nota, duplicate: false }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Unique")) {
      return NextResponse.json({ error: "Nomor nota koreksi bentrok (duplikat ditolak)." }, { status: 409 });
    }
    return NextResponse.json({ error: "Gagal mencatat baris koreksi nota." }, { status: 500 });
  }
}
