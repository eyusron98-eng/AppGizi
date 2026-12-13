import { prisma } from "@/lib/prisma";

/**
 * Batas percobaan login gagal (review kedua, login/route.ts:37).
 * Disimpan di database, bukan memori, karena tiap fungsi Vercel punya memori sendiri.
 * Angka bisa diubah lewat env tanpa mengubah kode.
 */
const WINDOW_MS = Number(process.env.LOGIN_WINDOW_MINUTES || 15) * 60_000;
const LOCK_MS = Number(process.env.LOGIN_LOCK_MINUTES || 15) * 60_000;
const MAX_PER_ACCOUNT = Number(process.env.LOGIN_MAX_FAILS_ACCOUNT || 5);
const MAX_PER_IP = Number(process.env.LOGIN_MAX_FAILS_IP || 30);

export function clientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for") || "";
  const first = fwd.split(",")[0]?.trim();
  return first || request.headers.get("x-real-ip") || "tanpa-ip";
}

function keys(identifier: string, ip: string) {
  return { akun: `u:${identifier}`, ip: `ip:${ip}` };
}

/** Sisa detik penguncian bila akun atau IP sedang dikunci; 0 bila boleh mencoba. */
export async function lockedSeconds(identifier: string, ip: string): Promise<number> {
  const k = keys(identifier, ip);
  const rows = await prisma.loginThrottle.findMany({ where: { key: { in: [k.akun, k.ip] } } });
  const now = Date.now();
  let wait = 0;
  for (const r of rows) {
    if (r.lockedUntil && r.lockedUntil.getTime() > now) {
      wait = Math.max(wait, Math.ceil((r.lockedUntil.getTime() - now) / 1000));
    }
  }
  return wait;
}

async function bump(key: string, max: number): Promise<void> {
  const now = new Date();
  const windowFloor = new Date(now.getTime() - WINDOW_MS);
  // Jendela kedaluwarsa: mulai hitungan baru. Dilakukan dengan satu UPDATE bersyarat
  // supaya dua permintaan serentak tidak saling menimpa hitungan.
  await prisma.$executeRaw`
    INSERT INTO "LoginThrottle" ("key", "failures", "windowStart", "updatedAt")
    VALUES (${key}, 1, ${now}, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "failures" = CASE WHEN "LoginThrottle"."windowStart" < ${windowFloor} THEN 1 ELSE "LoginThrottle"."failures" + 1 END,
      "windowStart" = CASE WHEN "LoginThrottle"."windowStart" < ${windowFloor} THEN ${now} ELSE "LoginThrottle"."windowStart" END,
      "updatedAt" = ${now}`;
  await prisma.loginThrottle.updateMany({
    where: { key, failures: { gte: max } },
    data: { lockedUntil: new Date(now.getTime() + LOCK_MS), failures: 0, windowStart: now },
  });
}

export async function recordFailure(identifier: string, ip: string): Promise<void> {
  const k = keys(identifier, ip);
  await bump(k.akun, MAX_PER_ACCOUNT);
  await bump(k.ip, MAX_PER_IP);
}

/** Login berhasil: hapus hitungan akun. Hitungan IP dibiarkan supaya tebakan ke banyak akun tetap terbatas. */
export async function recordSuccess(identifier: string, ip: string): Promise<void> {
  const k = keys(identifier, ip);
  await prisma.loginThrottle.deleteMany({ where: { key: k.akun } });
}
