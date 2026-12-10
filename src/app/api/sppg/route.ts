import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageOrganizations, getSessionUser, scopeSppgFilter } from "@/lib/auth";

const createSppgSchema = z.object({
  code: z.string().min(3, "Kode SPPG minimal 3 karakter"),
  name: z.string().min(3, "Nama SPPG minimal 3 karakter"),
  region: z.string().min(2),
  address: z.string().min(5),
  phone: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  headName: z.string().min(2, "Nama Kepala SPPG wajib diisi"),
  nutritionistName: z.string().min(2, "Nama Ahli Gizi wajib diisi"),
  letterheadNote: z.string().optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sppgId = scopeSppgFilter(user);

  const sppgs = await prisma.sppg.findMany({
    where: sppgId ? { id: sppgId } : undefined,
    include: {
      kitchens: {
        where: user.role === "OPERATOR_DAPUR" && user.kitchenId ? { id: user.kitchenId } : undefined,
        orderBy: { code: "asc" },
      },
      _count: {
        select: { users: true, menuCycles: true, periodReports: true },
      },
    },
    orderBy: { code: "asc" },
  });

  return NextResponse.json({ sppgs });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Hanya Admin Pusat yang dapat menambah SPPG baru" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createSppgSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Input tidak valid" }, { status: 400 });
    }

    const sppg = await prisma.sppg.create({
      data: {
        ...parsed.data,
        code: parsed.data.code.toUpperCase().trim(),
        email: parsed.data.email || null,
      },
      include: { kitchens: true },
    });

    return NextResponse.json({ sppg }, { status: 201 });
  } catch (error: unknown) {
    const msg = error instanceof Error && error.message.includes("Unique")
      ? "Kode SPPG sudah terdaftar"
      : "Gagal menambahkan SPPG";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageOrganizations(user.role)) {
    return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { id, name, region, address, phone, email, headName, nutritionistName, letterheadNote } = body;
    if (!id) return NextResponse.json({ error: "ID SPPG wajib diisi" }, { status: 400 });
    if (user.role === "KEPALA_SPPG" && user.sppgId !== id) {
      return NextResponse.json({ error: "Tidak dapat mengubah SPPG lain" }, { status: 403 });
    }

    const updated = await prisma.sppg.update({
      where: { id },
      data: { name, region, address, phone, email: email || null, headName, nutritionistName, letterheadNote },
    });
    return NextResponse.json({ sppg: updated });
  } catch {
    return NextResponse.json({ error: "Gagal memperbarui profil SPPG" }, { status: 400 });
  }
}
