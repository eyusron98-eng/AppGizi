import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  getSessionUser,
  hashPassword,
  setSessionCookie,
  verifyPassword,
  type SessionUser,
} from "@/lib/auth";
import { validateNewPassword } from "@/lib/password-policy";

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter").max(100, "Nama terlalu panjang").optional(),
  currentPassword: z.string().optional().default(""),
  newPassword: z.string().optional().default(""),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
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
        sppg: { select: { id: true, name: true } },
        kitchen: { select: { id: true, name: true } },
      },
    });
    if (!dbUser) {
      return NextResponse.json({ error: "Akun tidak ditemukan" }, { status: 404 });
    }

    const updateData: { name: string; passwordHash?: string; mustChangePassword?: boolean } = {
      name: name ?? dbUser.name,
    };

    if (dbUser.mustChangePassword && (!newPassword || newPassword.trim().length === 0)) {
      return NextResponse.json(
        { error: "Anda wajib mengganti kata sandi terlebih dahulu sebelum memperbarui profil." },
        { status: 400 }
      );
    }

    if (newPassword && newPassword.trim().length > 0) {
      if (!currentPassword) {
        return NextResponse.json(
          { error: "Masukkan kata sandi saat ini untuk mengganti kata sandi" },
          { status: 400 }
        );
      }
      const pwErr = validateNewPassword(newPassword, currentPassword);
      if (pwErr) {
        return NextResponse.json({ error: pwErr }, { status: 400 });
      }
      const validCurrent = await verifyPassword(currentPassword, dbUser.passwordHash);
      if (!validCurrent) {
        return NextResponse.json(
          { error: "Kata sandi saat ini tidak sesuai" },
          { status: 400 }
        );
      }
      updateData.passwordHash = await hashPassword(newPassword);
      updateData.mustChangePassword = false;
    }

    const updated = await prisma.user.update({
      where: { id: dbUser.id },
      data: updateData,
    });

    const refreshedSession: SessionUser = {
      userId: updated.id,
      name: updated.name,
      email: updated.email,
      role: updated.role,
      sppgId: dbUser.sppg?.id || null,
      sppgName: dbUser.sppg?.name || null,
      kitchenId: dbUser.kitchen?.id || null,
      kitchenName: dbUser.kitchen?.name || null,
      mustChangePassword: updated.mustChangePassword,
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
