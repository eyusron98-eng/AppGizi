import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import type { UserRole } from "@prisma/client";
import { getJwtSecretFromEnv } from "./password-policy";

export const SESSION_COOKIE_NAME = "appgizi_session";

export interface SessionUser {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  sppgId: string | null;
  sppgName: string | null;
  kitchenId: string | null;
  kitchenName: string | null;
  mustChangePassword: boolean;
}

function getSecretKey(): Uint8Array {
  return getJwtSecretFromEnv();
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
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
      name: String(payload.name || ""),
      email: String(payload.email || ""),
      role: payload.role as UserRole,
      sppgId: payload.sppgId ? String(payload.sppgId) : null,
      sppgName: payload.sppgName ? String(payload.sppgName) : null,
      kitchenId: payload.kitchenId ? String(payload.kitchenId) : null,
      kitchenName: payload.kitchenName ? String(payload.kitchenName) : null,
      mustChangePassword: Boolean(payload.mustChangePassword),
    };
  } catch {
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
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

// RBAC Permission Helpers
export function isCenterLevel(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "AUDITOR";
}

export function canManageOrganizations(role: UserRole): boolean {
  return role === "ADMIN_PUSAT";
}

export function canManageFoodAndRecipes(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "KEPALA_SPPG" || role === "AHLI_GIZI";
}

export function canCreateKitchenLogs(role: UserRole): boolean {
  return (
    role === "ADMIN_PUSAT" ||
    role === "KEPALA_SPPG" ||
    role === "AHLI_GIZI" ||
    role === "OPERATOR_DAPUR"
  );
}

export function canVerifyKitchenLogs(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "KEPALA_SPPG" || role === "AHLI_GIZI";
}

export function canEditOrDeleteVerifiedLogs(role: UserRole): boolean {
  return role === "ADMIN_PUSAT" || role === "AHLI_GIZI";
}

export function scopeSppgFilter(user: SessionUser, requestedSppgId?: string | null): string | undefined {
  if (user.role === "ADMIN_PUSAT" || (user.role === "AUDITOR" && !user.sppgId)) {
    return requestedSppgId || undefined;
  }
  return user.sppgId || undefined;
}
