import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  getSessionUser,
  hashPassword,
  verifySessionToken,
  setSessionCookie,
  verifyPassword,
  type SessionUser,
} from "@/lib/auth";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100, "Nama terlalu panjang"),
  currentPassword: z.string().optional().default(""),
  newPassword: z.string().optional().default(""),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    // Akun nonaktif/terhapus: buang cookie supaya tidak diperpanjang.
    await clearSessionCookie();
    return NextResponse.json({ user: null }, { status: 401 });
  }
  // Peran atau dapur berubah sejak login: terbitkan ulang cookie dengan data terkini.
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  const claims = token ? await verifySessionToken(token) : null;
  if (claims && JSON.stringify(claims) !== JSON.stringify(user)) {
    await setSessionCookie(user);
  }
  return NextResponse.json({ user });
}

export async function PATCH(request: Request) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data profil tidak valid" },
        { status: 400 }
      );
    }

    const { name, currentPassword, newPassword } = parsed.data;
    const dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      include: {
        sppg: { select: { id: true, name: true, finDapurId: true } },
        kitchen: { select: { id: true, name: true } },
      },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });
    }

    const updateData: { name: string; passwordHash?: string } = { name };

    if (newPassword && newPassword.trim().length > 0) {
      if (newPassword.length < 6) {
        return NextResponse.json(
          { error: "Kata sandi baru minimal 6 karakter" },
          { status: 400 }
        );
      }
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Masukkan kata sandi saat ini untuk mengganti kata sandi" },
          { status: 400 }
        );
      }
      const validCurrent = await verifyPassword(currentPassword, dbUser.passwordHash);
      if (!validCurrent) {
        return NextResponse.json(
          { error: "Kata sandi saat ini tidak sesuai" },
          { status: 400 }
        );
      }
      updateData.passwordHash = await hashPassword(newPassword);
    }

    const updated = await prisma.user.update({
      where: { id: dbUser.id },
      data: updateData,
    });

    const refreshedSession: SessionUser = {
      userId: updated.id,
      legacyUserId: updated.legacyUserId ?? null,
      username: updated.username ?? null,
      name: updated.name,
      email: updated.email,
      role: updated.role,
      sppgId: dbUser.sppg?.id || null,
      sppgName: dbUser.sppg?.name || null,
      finDapurId: dbUser.sppg?.finDapurId ?? null,
      kitchenId: dbUser.kitchen?.id || null,
      kitchenName: dbUser.kitchen?.name || null,
    };

    await setSessionCookie(refreshedSession);

    return NextResponse.json({
      user: refreshedSession,
      passwordChanged: Boolean(updateData.passwordHash),
    });
  } catch (error) {
    console.error("Update profile error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui profil akun" },
      { status: 500 }
    );
  }
}
