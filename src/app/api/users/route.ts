import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageOrganizations, getSessionUser, hashPassword, scopeSppgFilter } from "@/lib/auth";

const createUserSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8, "Kata sandi awal minimal 8 karakter"),
  role: z.enum([
    "ADMIN_PUSAT",
    "KEPALA_SPPG",
    "AHLI_GIZI",
    "OPERATOR_DAPUR",
    "AKUNTAN_SPPG",
    "PETUGAS_BELANJA",
    "AUDITOR",
  ]),
  sppgId: z.string().nullable().optional(),
  kitchenId: z.string().nullable().optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const sppgId = scopeSppgFilter(user);

  const users = await prisma.user.findMany({
    where: sppgId ? { sppgId } : undefined,
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      isActive: true,
      mustChangePassword: true,
      sppgId: true,
      kitchenId: true,
      sppg: { select: { id: true, code: true, name: true } },
      kitchen: { select: { id: true, code: true, name: true } },
      createdAt: true,
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });

  return NextResponse.json({ users });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageOrganizations(user.role)) {
    return NextResponse.json({ error: "Hanya Admin Pusat yang dapat menambahkan pengguna baru" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createUserSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data pengguna tidak valid" }, { status: 400 });
    }

    const passwordHash = await hashPassword(parsed.data.password);
    const created = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase().trim(),
        passwordHash,
        mustChangePassword: true,
        role: parsed.data.role,
        sppgId: parsed.data.sppgId || null,
        kitchenId: parsed.data.kitchenId || null,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        sppg: { select: { id: true, name: true } },
        kitchen: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ user: created }, { status: 201 });
  } catch (error: unknown) {
    const msg = error instanceof Error && error.message.includes("Unique")
      ? "Email sudah terdaftar"
      : "Gagal menambahkan pengguna";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
