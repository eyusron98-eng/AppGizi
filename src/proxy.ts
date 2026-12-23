import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const SESSION_COOKIE_NAME = "appgizi_session";

function getSecretKey(): Uint8Array {
  const secret = String(process.env.JWT_SECRET || "").trim();
  if (!secret || secret.length < 16) {
    throw new Error("JWT_SECRET belum dikonfigurasi di variabel lingkungan.");
  }
  return new TextEncoder().encode(secret);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Rute publik & rute bridge server-to-server (diautentikasi token khusus di handler)
  if (
    pathname.startsWith("/login") ||
    pathname.startsWith("/api/auth") ||
    pathname.startsWith("/api/integrasi/koperasi") ||
    pathname.startsWith("/manifest.json") ||
    pathname.startsWith("/icon")
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sesi tidak ditemukan. Silakan login kembali." }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  try {
    const { payload } = await jwtVerify(token, getSecretKey());

    // Wajib ganti kata sandi saat login pertama sebelum mengakses halaman/API lain
    if (Boolean(payload.mustChangePassword)) {
      if (pathname === "/ganti-sandi") {
        return NextResponse.next();
      }
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          {
            error: "Anda wajib mengganti kata sandi terlebih dahulu sebelum menggunakan aplikasi.",
            mustChangePassword: true,
          },
          { status: 403 }
        );
      }
      return NextResponse.redirect(new URL("/ganti-sandi", request.url));
    }

    return NextResponse.next();
  } catch {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Sesi kedaluwarsa. Silakan login kembali." }, { status: 401 });
    }
    const response = NextResponse.redirect(new URL("/login", request.url));
    response.cookies.delete(SESSION_COOKIE_NAME);
    return response;
  }
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
