import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { canAccessDapurSppg } from "@/lib/nota";
import { canApproveBeritaAcara } from "@/lib/berita-acara";

type RouteContext = { params: Promise<{ id: string }> };

/**
 * Menyetujui Berita Acara (DRAF -> DISETUJUI) secara atomik oleh Kepala SPPG / Admin Pusat.
 */
export async function POST(_request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canApproveBeritaAcara(user)) {
    return NextResponse.json(
      { error: "Hanya Kepala SPPG atau Admin Pusat yang boleh menyetujui Berita Acara." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const result = await prisma.$transaction(async (tx) => {
    const ba = await tx.beritaAcara.findUnique({
      where: { id },
      include: { dapur: { select: { sppgId: true } } },
    });
    if (!ba) return { kind: "not_found" as const };
    if (!canAccessDapurSppg(user, ba.dapur.sppgId)) return { kind: "forbidden" as const };

    const updated = await tx.beritaAcara.updateMany({
      where: { id, status: "DRAF" },
      data: {
        status: "DISETUJUI",
        disetujuiOlehId: user.userId,
        disetujuiAt: new Date(),
      },
    });
    if (updated.count === 0) return { kind: "conflict" as const };

    const item = await tx.beritaAcara.findUnique({
      where: { id },
      include: {
        dibuatOleh: { select: { name: true, role: true } },
        disetujuiOleh: { select: { name: true, role: true } },
      },
    });
    return { kind: "ok" as const, item };
  });

  if (result.kind === "not_found") {
    return NextResponse.json({ error: "Berita Acara tidak ditemukan." }, { status: 404 });
  }
  if (result.kind === "forbidden") {
    return NextResponse.json({ error: "Tidak berwenang menyetujui Berita Acara dapur lain." }, { status: 403 });
  }
  if (result.kind === "conflict") {
    return NextResponse.json({ error: "Berita Acara sudah disetujui sebelumnya." }, { status: 409 });
  }
  return NextResponse.json({ item: result.item });
}
