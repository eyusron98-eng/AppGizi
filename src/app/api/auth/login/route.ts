import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getDefaultLandingPath, setSessionCookie, verifyPassword } from "@/lib/auth";

const loginSchema = z.object({
  identifier: z.string().min(1, "Email atau username wajib diisi").optional(),
  email: z.string().min(1, "Email atau username wajib diisi").optional(),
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

    const rawId = (parsed.data.identifier || parsed.data.email || "").trim().toLowerCase();
    if (!rawId) {
      return NextResponse.json({ error: "Email atau username wajib diisi" }, { status: 400 });
    }

    // Cocokkan email persis lebih dulu, baru username. Dengan OR + findFirst,
    // username seseorang yang sama dengan email orang lain bisa membuat
    // login mengarah ke akun yang salah.
    const include = {
      sppg: { select: { id: true, name: true, finDapurId: true } },
      kitchen: { select: { id: true, name: true } },
    } as const;
    const user =
      (await prisma.user.findFirst({ where: { email: rawId }, include })) ??
      (await prisma.user.findFirst({ where: { username: rawId }, include }));

    if (!user || !user.isActive) {
      return NextResponse.json(
        { error: "Email/username atau kata sandi salah" },
        { status: 401 }
      );
    }

    const valid = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Email/username atau kata sandi salah" },
        { status: 401 }
      );
    }

    const sessionUser = {
      userId: user.id,
      legacyUserId: user.legacyUserId ?? null,
      username: user.username ?? null,
      name: user.name,
      email: user.email,
      role: user.role,
      sppgId: user.sppgId,
      sppgName: user.sppg?.name ?? null,
      finDapurId: user.sppg?.finDapurId ?? null,
      kitchenId: user.kitchenId,
      kitchenName: user.kitchen?.name ?? null,
    };

    await setSessionCookie(sessionUser);
    return NextResponse.json({
      user: sessionUser,
      landingPath: getDefaultLandingPath(user.role),
    });
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json({ error: "Gagal memproses login" }, { status: 500 });
  }
}
