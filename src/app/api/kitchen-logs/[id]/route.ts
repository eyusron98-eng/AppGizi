import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canVerifyKitchenLogs, getSessionUser } from "@/lib/auth";

const patchSchema = z.object({
  status: z.enum(["DRAFT", "SUBMITTED", "VERIFIED", "REJECTED"]).optional(),
  verificationNotes: z.string().optional(),
  portionsActual: z.coerce.number().int().min(1).optional(),
  notes: z.string().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const existing = await prisma.kitchenDailyLog.findUnique({
    where: { id },
    include: { kitchen: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Catatan dapur tidak ditemukan" }, { status: 404 });
  }
  if (user.sppgId && user.role !== "ADMIN_PUSAT" && existing.kitchen.sppgId !== user.sppgId) {
    return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Payload tidak valid" }, { status: 400 });
    }

    const d = parsed.data;
    if ((d.status === "VERIFIED" || d.status === "REJECTED") && !canVerifyKitchenLogs(user.role)) {
      return NextResponse.json(
        { error: "Hanya Ahli Gizi, Kepala SPPG, atau Admin Pusat yang dapat memverifikasi catatan" },
        { status: 403 }
      );
    }

    const updated = await prisma.kitchenDailyLog.update({
      where: { id },
      data: {
        ...(d.status ? { status: d.status } : {}),
        ...(d.verificationNotes !== undefined ? { verificationNotes: d.verificationNotes } : {}),
        ...(d.portionsActual !== undefined ? { portionsActual: d.portionsActual } : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
        ...(d.status === "VERIFIED" || d.status === "REJECTED"
          ? { verifiedById: user.userId, verifiedAt: new Date() }
          : {}),
      },
      include: {
        kitchen: { include: { sppg: true } },
        targetGroup: true,
        verifiedBy: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ log: updated });
  } catch {
    return NextResponse.json({ error: "Gagal memperbarui catatan" }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const existing = await prisma.kitchenDailyLog.findUnique({
    where: { id },
    include: { kitchen: true },
  });
  if (!existing) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  if (existing.status === "VERIFIED" && user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Catatan yang sudah terverifikasi tidak dapat dihapus" }, { status: 403 });
  }

  await prisma.kitchenDailyLog.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
