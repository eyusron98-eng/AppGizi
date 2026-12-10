import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageOrganizations, getSessionUser, scopeSppgFilter } from "@/lib/auth";

const createKitchenSchema = z.object({
  sppgId: z.string().min(1),
  code: z.string().min(3),
  name: z.string().min(3),
  address: z.string().min(3),
  picName: z.string().min(2),
  dailyCapacity: z.coerce.number().int().min(10).default(1000),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const requestedSppgId = searchParams.get("sppgId");
  const sppgId = scopeSppgFilter(user, requestedSppgId);

  const kitchens = await prisma.kitchen.findMany({
    where: {
      ...(sppgId ? { sppgId } : {}),
      ...(user.role === "OPERATOR_DAPUR" && user.kitchenId ? { id: user.kitchenId } : {}),
    },
    include: {
      sppg: { select: { id: true, code: true, name: true, region: true } },
    },
    orderBy: [{ sppg: { code: "asc" } }, { code: "asc" }],
  });

  return NextResponse.json({ kitchens });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageOrganizations(user.role)) {
    return NextResponse.json({ error: "Hanya Admin Pusat atau Kepala SPPG yang dapat menambah dapur" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createKitchenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data dapur tidak valid" }, { status: 400 });
    }

    if (user.role === "KEPALA_SPPG" && user.sppgId !== parsed.data.sppgId) {
      return NextResponse.json({ error: "Tidak dapat menambah dapur di SPPG lain" }, { status: 403 });
    }

    const kitchen = await prisma.kitchen.create({
      data: {
        ...parsed.data,
        code: parsed.data.code.toUpperCase().trim(),
      },
      include: { sppg: { select: { id: true, code: true, name: true } } },
    });

    return NextResponse.json({ kitchen }, { status: 201 });
  } catch (error: unknown) {
    const msg = error instanceof Error && error.message.includes("Unique")
      ? "Kode dapur sudah digunakan"
      : "Gagal menambahkan dapur";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
