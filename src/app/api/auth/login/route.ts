import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { setSessionCookie, verifyPassword } from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().email("Format email tidak valid"),
  password: z.string().min(4, "Kata sandi minimal 4 karakter"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data login tidak valid" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase().trim() },
      include: {
        sppg: { select: { id: true, name: true } },
        kitchen: { select: { id: true, name: true } },
      },
    });

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "Email atau kata sandi salah" },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Email atau kata sandi salah" },
        { status: 401 }
      );
    }

    const sessionUser = {
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      sppgId: user.sppgId,
      sppgName: user.sppg?.name ?? null,
      kitchenId: user.kitchenId,
      kitchenName: user.kitchen?.name ?? null,
      mustChangePassword: user.mustChangePassword,
    };

    await setSessionCookie(sessionUser);
    return NextResponse.json({ user: sessionUser });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Gagal memproses login" }, { status: 500 });
  }
}
