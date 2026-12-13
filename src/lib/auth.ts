import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import type { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const SESSION_COOKIE_NAME = "appgizi_session";

export interface SessionUser {
  userId: string;
  legacyUserId: string | null;
  username: string | null;
  name: string;
  email: string;
  role: UserRole;
  sppgId: string | null;
  sppgName: string | null;
  finDapurId: string | null;
  kitchenId: string | null;
  kitchenName: string | null;
}

function getSecretKey(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    // Repo ini publik: kunci cadangan yang tertulis di kode bisa dipakai siapa saja
    // untuk memalsukan sesi. Di produksi, gagal tertutup.
    if (process.env.NODE_ENV === "production") {
      throw new Error("JWT_SECRET belum diatur (minimal 32 karakter).");
    }
    return new TextEncoder().encode(secret || "appgizi-dev-only-secret-not-for-production");
  }
  return new TextEncoder().encode(secret);
}

// Kompatibel dengan hash password Apps Script Keuangan MBG (h1$<salt>$<sha256_300x_websafe>)
const LEGACY_PW_PREFIX = "h1$";
const LEGACY_PW_ROUNDS = 300;

export function verifyLegacyFinPassword(plain: string, stored: string): boolean {
  if (!stored) return false;
  if (stored.startsWith(LEGACY_PW_PREFIX)) {
    const parts = stored.split("$");
    if (parts.length !== 3) return false;
    const [, salt, expected] = parts;
    const saltBuf = Buffer.from(salt, "utf8");
    const pwBuf = Buffer.from(String(plain), "utf8");
    let digest = crypto.createHash("sha256").update(Buffer.concat([saltBuf, pwBuf])).digest();
    for (let i = 1; i < LEGACY_PW_ROUNDS; i++) {
      digest = crypto.createHash("sha256").update(Buffer.concat([digest, saltBuf])).digest();
    }
    const actual = digest.toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
    const aBuf = Buffer.from(actual, "utf8");
    const eBuf = Buffer.from(expected, "utf8");
    if (aBuf.length !== eBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, eBuf);
  }
  return false;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

/** True bila nilai tersimpan sudah berupa hash (bcrypt atau h1$ dari aplikasi keuangan lama). */
export function isHashedPassword(hash: string): boolean {
  return /^\$2[aby]\$/.test(hash || "") || String(hash || "").startsWith(LEGACY_PW_PREFIX);
}

/**
 * Cek sandi. Nilai tersimpan yang bukan hash (sisa impor lama) hanya diterima untuk
 * login peralihan: pemanggil wajib langsung meng-hash ulang lewat `needsRehash`
 * (review ketiga, auth.ts:74). Selain di login, nilai teks biasa ditolak.
 */
export async function verifyPassword(
  plain: string,
  hash: string,
  opts: { izinkanTeksBiasa?: boolean } = {}
): Promise<boolean> {
  if (!hash) return false;
  if (/^\$2[aby]\$/.test(hash)) {
    return bcrypt.compare(plain, hash);
  }
  if (hash.startsWith(LEGACY_PW_PREFIX)) {
    return verifyLegacyFinPassword(plain, hash);
  }
  if (!opts.izinkanTeksBiasa) return false;
  const aBuf = Buffer.from(String(plain), "utf8");
  const bBuf = Buffer.from(String(hash), "utf8");
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.userId || !payload.role) return null;
    return {
      userId: String(payload.userId),
      legacyUserId: payload.legacyUserId ? String(payload.legacyUserId) : null,
      username: payload.username ? String(payload.username) : null,
      name: String(payload.name || ""),
      email: String(payload.email || ""),
      role: payload.role as UserRole,
      sppgId: payload.sppgId ? String(payload.sppgId) : null,
      sppgName: payload.sppgName ? String(payload.sppgName) : null,
      finDapurId: payload.finDapurId ? String(payload.finDapurId) : null,
      kitchenId: payload.kitchenId ? String(payload.kitchenId) : null,
      kitchenName: payload.kitchenName ? String(payload.kitchenName) : null,
    };
  } catch {
    return null;
  }
}

/**
 * Muat ulang akun dari database untuk sesi yang tandatangannya sah.
 * Cookie hanya bukti login; peran, dapur dan status aktif diambil dari data terkini,
 * supaya akun yang dinonaktifkan, diganti peran, atau dipindah dapur langsung
 * kehilangan hak lamanya (review kedua, proxy.ts:63 dan temuan arsitektur sesi).
 */
export async function loadCurrentSessionUser(token: SessionUser): Promise<SessionUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: token.userId },
    include: {
      sppg: { select: { id: true, name: true, finDapurId: true } },
      kitchen: { select: { id: true, name: true } },
    },
  });
  if (!user || !user.isActive) return null;
  // Proxy memutuskan akses modul dari peran di cookie. Bila peran akun sudah diubah sejak
  // masuk, sesi lama tidak berlaku lagi supaya peran lama tidak terus membuka modul yang
  // sudah dicabut (review keenam, arsitektur: PIC dipindah ke peran khusus Keuangan).
  if (token.role !== user.role) return null;
  return {
    userId: user.id,
    legacyUserId: user.legacyUserId ?? null,
    username: user.username ?? null,
    name: user.name,
    email: user.email,
    role: user.role,
    sppgId: user.sppgId ?? null,
    sppgName: user.sppg?.name ?? null,
    finDapurId: user.sppg?.finDapurId ?? null,
    kitchenId: user.kitchenId ?? null,
    kitchenName: user.kitchen?.name ?? null,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  const claims = await verifySessionToken(token);
  if (!claims) return null;
  return loadCurrentSessionUser(claims);
}

export async function setSessionCookie(user: SessionUser): Promise<void> {
  const token = await signSessionToken(user);
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

// ============================================================
//  UNIFIED RBAC — 1 LINK, 1 ORANG 1 ROLE, AKSES MODUL TERPISAH
// ============================================================

export type LegacyFinRole = "admin" | "yayasan" | "pic" | "akuntan" | "aslap" | "asisten";

export function canAccessGizi(role: UserRole | string): boolean {
  return (
    role === "ADMIN_PUSAT" ||
    role === "PIC_DAPUR" ||
    role === "AHLI_GIZI" ||
    role === "OPERATOR_DAPUR" ||
    role === "AUDITOR"
  );
}

export function canAccessKeuangan(role: UserRole | string): boolean {
  return (
    role === "ADMIN_PUSAT" ||
    role === "PIC_DAPUR" ||
    role === "AUDITOR" ||
    role === "YAYASAN" ||
    role === "AKUNTAN" ||
    role === "ASLAP" ||
    role === "ASISTEN_ADMIN"
  );
}

export function isKeuanganOnlyRole(role: UserRole | string): boolean {
  return canAccessKeuangan(role) && !canAccessGizi(role);
}

export function getDefaultLandingPath(role: UserRole | string): string {
  if (isKeuanganOnlyRole(role)) {
    return "/keuangan";
  }
  return "/";
}

export function toFinRole(role: UserRole | string): LegacyFinRole | null {
  switch (role) {
    case "ADMIN_PUSAT":
      return "admin";
    case "PIC_DAPUR":
      return "pic";
    case "YAYASAN":
    case "AUDITOR":
      return "yayasan";
    case "AKUNTAN":
      return "akuntan";
    case "ASLAP":
      return "aslap";
    case "ASISTEN_ADMIN":
      return "asisten";
    default:
      return null;
  }
}

export function fromFinRole(finRole: string): UserRole {
  switch (String(finRole || "").trim().toLowerCase()) {
    case "admin":
      return "ADMIN_PUSAT";
    case "pic":
      return "PIC_DAPUR";
    case "yayasan":
      return "YAYASAN";
    case "akuntan":
      return "AKUNTAN";
    case "aslap":
      return "ASLAP";
    case "asisten":
      return "ASISTEN_ADMIN";
    default:
      return "AKUNTAN";
  }
}

export function isCenterLevel(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "AUDITOR";
}

export function canManageOrganizations(role: UserRole): boolean {
  return role === "ADMIN_PUSAT";
}

export function canManageFoodAndRecipes(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "PIC_DAPUR" || role === "AHLI_GIZI";
}

export function canCreateKitchenLogs(role: UserRole): boolean {
  return (
    role === "ADMIN_PUSAT" ||
    role === "PIC_DAPUR" ||
    role === "AHLI_GIZI" ||
    role === "OPERATOR_DAPUR"
  );
}

export function canVerifyKitchenLogs(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "PIC_DAPUR" || role === "AHLI_GIZI";
}

export function canEditOrDeleteVerifiedLogs(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "AHLI_GIZI";
}

// Nilai yang tidak cocok dengan SPPG mana pun. Akun Gizi berlingkup SPPG yang belum punya
// SPPG (misalnya PIC dari sheet keuangan dengan dapur tak dikenal) tidak boleh jatuh ke
// kueri tanpa filter (review kelima CodeRabbit, arsitektur).
export const TANPA_SPPG = "__tanpa_sppg__";

function lingkupSemuaSppg(user: SessionUser): boolean {
  return user.role === "ADMIN_PUSAT" || (user.role === "AUDITOR" && !user.sppgId);
}

export function scopeSppgFilter(user: SessionUser, requestedSppgId?: string | null): string | undefined {
  if (lingkupSemuaSppg(user)) {
    return requestedSppgId || undefined;
  }
  return user.sppgId || TANPA_SPPG;
}

/** True bila user tidak boleh menyentuh data SPPG ini. Akun berlingkup tanpa SPPG selalu ditolak. */
export function diLuarSppg(user: SessionUser, targetSppgId: string | null | undefined): boolean {
  if (lingkupSemuaSppg(user)) return false;
  return !user.sppgId || targetSppgId !== user.sppgId;
}
