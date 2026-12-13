import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const SESSION_COOKIE_NAME = "appgizi_session";

const GIZI_ROLES = new Set(["ADMIN_PUSAT", "PIC_DAPUR", "AHLI_GIZI", "OPERATOR_DAPUR", "AUDITOR"]);
const KEUANGAN_ROLES = new Set([
  "ADMIN_PUSAT",
  "PIC_DAPUR",
  "AUDITOR",
  "YAYASAN",
  "AKUNTAN",
  "ASLAP",
  "ASISTEN_ADMIN",
]);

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

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Public routes
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/manifest.json") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/templates/")
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Sesi tidak ditemukan. Silakan login kembali." },
        { status: 401 }
      );
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    const role = String(payload.role || "");
    const allowGizi = GIZI_ROLES.has(role);
    const allowKeuangan = KEUANGAN_ROLES.has(role);
    // Peran yang sudah tidak ada (mis. KEPALA_SPPG lama) = sesi kedaluwarsa, bukan
    // dasbor kosong. Minta login ulang supaya sesi baru membawa peran terkini (temuan 65).
    if (!allowGizi && !allowKeuangan) throw new Error("peran tidak dikenal");

    const isKeuanganPage = pathname === "/keuangan" || pathname.startsWith("/keuangan/");
    const isKeuanganApi = pathname === "/api/keuangan" || pathname.startsWith("/api/keuangan/");
    const isSharedApi = pathname.startsWith("/api/auth");

    if (isKeuanganApi && !allowKeuangan) {
      return NextResponse.json({ ok: false, error: "Akses modul Keuangan ditolak untuk peran Anda." }, { status: 403 });
    }
    if (isKeuanganPage && !allowKeuangan) {
      return NextResponse.redirect(new URL("/", request.url));
    }

    if (!isKeuanganApi && !isSharedApi && pathname.startsWith("/api/") && !allowGizi) {
      return NextResponse.json({ error: "Akses modul Gizi ditolak untuk peran Anda." }, { status: 403 });
    }
    if (!isKeuanganPage && !pathname.startsWith("/api/") && !allowGizi && allowKeuangan) {
      return NextResponse.redirect(new URL("/keuangan", request.url));
    }

    return NextResponse.next();
  } catch {
    if (pathname.startsWith("/api/")) {
      const res = NextResponse.json(
        { error: "Sesi kedaluwarsa. Silakan login kembali." },
        { status: 401 }
      );
      res.cookies.delete(SESSION_COOKIE_NAME);
      return res;
    }
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|xlsx)$).*)",
  ],
};
