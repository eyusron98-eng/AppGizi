import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { canAccessDapurSppg, canFinalizeNota } from "@/lib/nota";
import { notaDetailInclude } from "@/lib/nota-server";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Memfinalisasi nota DRAF -> FINAL secara atomik (klaim bersyarat di dalam transaksi)
 * agar klik ganda / permintaan bersamaan tidak menghasilkan status ganda.
 */
export async function POST(_request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canFinalizeNota(user)) {
    return NextResponse.json(
      { error: "Peran Anda tidak diizinkan memfinalisasi nota." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  if (!id) return NextResponse.json({ error: "ID nota wajib diisi." }, { status: 400 });

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.nota.findUnique({
      where: { id },
      include: { dapur: { select: { sppgId: true } } },
    });
    if (!existing) return { kind: "not_found" as const };
    if (!canAccessDapurSppg(user, existing.dapur.sppgId)) {
      return { kind: "forbidden" as const };
    }

    // Klaim bersyarat: hanya berubah jika status masih DRAF
    const updated = await tx.nota.updateMany({
      where: { id, status: "DRAF" },
      data: { status: "FINAL" },
    });

    if (updated.count === 0) {
      return { kind: "conflict" as const };
    }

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
    return NextResponse.json({ error: "Tidak berwenang memfinalisasi nota dapur lain." }, { status: 403 });
  }
  if (result.kind === "conflict") {
    return NextResponse.json(
      { error: "Nota sudah berstatus FINAL atau KOREKSI dan tidak dapat difinalisasi ulang." },
      { status: 409 }
    );
  }

  return NextResponse.json({ nota: result.nota });
}
