import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getDefaultLandingPath, hashPassword, isHashedPassword, setSessionCookie, verifyPassword } from "@/lib/auth";
import { clientIp, lockedSeconds, recordFailure, recordSuccess } from "@/lib/login-throttle";

const GAGAL = "Email/username atau kata sandi salah";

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

    // Batas percobaan gagal per akun dan per IP, dicek sebelum mencari akun
    // (review kedua, login/route.ts:37). Pesan tetap umum supaya tidak membocorkan akun.
    const ip = clientIp(request);
    const wait = await lockedSeconds(rawId, ip);
    if (wait > 0) {
      return NextResponse.json(
        { error: `Terlalu banyak percobaan masuk. Coba lagi dalam ${Math.ceil(wait / 60)} menit.` },
        { status: 429, headers: { "Retry-After": String(wait) } }
      );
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
      await recordFailure(rawId, ip);
      return NextResponse.json({ error: GAGAL }, { status: 401 });
    }

    // Peralihan teks biasa hanya untuk akun yang dipindahkan dari aplikasi keuangan lama
    // (punya legacyUserId). Akun Gizi asli tetap menolak nilai yang belum di-hash, seperti
    // di main (review kelima, arsitektur).
    const teksBiasa = !isHashedPassword(user.passwordHash) && !!user.legacyUserId;
    const valid = await verifyPassword(parsed.data.password, user.passwordHash, { izinkanTeksBiasa: teksBiasa });
    if (!valid) {
      await recordFailure(rawId, ip);
      return NextResponse.json({ error: GAGAL }, { status: 401 });
    }
    if (teksBiasa) {
      // Sandi lama tersimpan sebagai teks biasa: hash sekarang juga, hanya bila nilainya belum
      // diubah orang lain sejak dibaca (review ketiga, auth.ts:74).
      await prisma.user.updateMany({
        where: { id: user.id, passwordHash: user.passwordHash },
        data: { passwordHash: await hashPassword(parsed.data.password) },
      });
    }
    await recordSuccess(rawId, ip);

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
