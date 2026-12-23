import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { canAccessDapurSppg, canCreateNota, hitungTotalNota } from "@/lib/nota";
import { konfirmasiTerimaSchema } from "@/lib/koperasi-bridge";
import { notaDetailInclude } from "@/lib/nota-server";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Dapur mengonfirmasi jumlah barang yang benar-benar diterima pada nota DRAF
 * (terutama kiriman dari Koperasi ISS), lalu status otomatis menjadi FINAL.
 */
export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canCreateNota(user)) {
    return NextResponse.json(
      { error: "Peran Anda tidak diizinkan mengonfirmasi penerimaan barang." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = konfirmasiTerimaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data konfirmasi terima tidak valid." },
      { status: 400 }
    );
  }

  const { qtyDiterima, catatanPenerimaan } = parsed.data;

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.nota.findUnique({
      where: { id },
      include: { dapur: { select: { sppgId: true } } },
    });
    if (!existing) return { kind: "not_found" as const };
    if (!canAccessDapurSppg(user, existing.dapur.sppgId)) {
      return { kind: "forbidden" as const };
    }

    const totalBaru = hitungTotalNota(qtyDiterima, existing.hargaSatuan);
    const adaSelisihQty = Math.abs(qtyDiterima - existing.qty) > 0.0001;
    const catatanSelisih = adaSelisihQty
      ? `[Konfirmasi terima oleh ${user.name}: qty faktur ${existing.qty} -> diterima ${qtyDiterima} ${existing.satuan}]`
      : `[Dikonfirmasi terima oleh ${user.name}: sesuai ${qtyDiterima} ${existing.satuan}]`;
    const catatanTambahan = catatanPenerimaan?.trim() ? ` ${catatanPenerimaan.trim()}` : "";
    const nextKeterangan = [existing.keterangan, `${catatanSelisih}${catatanTambahan}`]
      .filter(Boolean)
      .join(" | ");

    // Klaim bersyarat atomik: hanya nota DRAF yang dapat dikonfirmasi menjadi FINAL
    const updated = await tx.nota.updateMany({
      where: { id, status: "DRAF" },
      data: {
        qty: qtyDiterima,
        total: totalBaru,
        status: "FINAL",
        keterangan: nextKeterangan,
      },
    });
    if (updated.count === 0) return { kind: "conflict" as const };

    const nota = await tx.nota.findUnique({
      where: { id },
      include: notaDetailInclude,
    });
    return { kind: "ok" as const, nota };
  });

  if (result.kind === "not_found") {
    return NextResponse.json({ error: "Nota tidak ditemukan." }, { status: 404 });
  }
  if (result.kind === "forbidden") {
    return NextResponse.json(
      { error: "Tidak berwenang mengonfirmasi nota milik dapur lain." },
      { status: 403 }
    );
  }
  if (result.kind === "conflict") {
    return NextResponse.json(
      { error: "Nota ini sudah berstatus FINAL atau KOREKSI." },
      { status: 409 }
    );
  }

  return NextResponse.json({ nota: result.nota });
}
