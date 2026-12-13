import { NextResponse } from "next/server";
import { canAccessKeuangan, getSessionUser } from "@/lib/auth";
import { resolveFinActor, type FinParams } from "@/lib/keuangan/context";
import { READONLY_ACTIONS, dispatchKeuanganAction } from "@/lib/keuangan/dispatch";

async function handle(action: string, params: FinParams) {
  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json(
      { ok: false, error: "Sesi tidak valid atau kedaluwarsa. Silakan keluar lalu masuk lagi." },
      { status: 401 }
    );
  }
  if (!canAccessKeuangan(session.role)) {
    return NextResponse.json(
      { ok: false, error: "Peran Anda tidak memiliki akses ke Modul Keuangan MBG." },
      { status: 403 }
    );
  }
  // Auditor yang ditugaskan ke satu SPPG dipetakan ke peran Keuangan "yayasan" (baca semua
  // dapur). Sampai ada peran baca-saja per dapur, akses Keuangan untuk auditor berlingkup
  // ditutup supaya tidak membaca dapur lain (review keenam, arsitektur).
  if (session.role === "AUDITOR" && session.sppgId) {
    return NextResponse.json(
      { ok: false, error: "Auditor yang ditugaskan ke satu SPPG belum punya akses Modul Keuangan. Hubungi admin." },
      { status: 403 }
    );
  }
  const actor = resolveFinActor(session, params);
  if (!actor) {
    return NextResponse.json(
      { ok: false, error: "Peran keuangan tidak dikenali." },
      { status: 403 }
    );
  }

  try {
    const result = await dispatchKeuanganAction(actor, action, params);
    return NextResponse.json(result);
  } catch (err) {
    // Detail galat (mis. pesan Google Drive/Prisma) hanya ke log server, bukan ke klien.
    console.error(`[API /api/keuangan] action=${action} error:`, err);
    return NextResponse.json(
      { ok: false, error: "Terjadi kesalahan server. Coba lagi atau hubungi admin." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  // Tolak body non-JSON (mis. form lintas situs ber-enctype text/plain).
  const ctype = request.headers.get("content-type") || "";
  if (!ctype.toLowerCase().startsWith("application/json")) {
    return NextResponse.json({ ok: false, error: "Content-Type harus application/json." }, { status: 415 });
  }
  try {
    const body = (await request.json()) as FinParams;
    const action = String(body.action || "");
    if (!action) {
      return NextResponse.json({ ok: false, error: "Parameter action wajib diisi." }, { status: 400 });
    }
    return handle(action, body);
  } catch {
    return NextResponse.json({ ok: false, error: "Body JSON tidak valid." }, { status: 400 });
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const params: FinParams = {};
  searchParams.forEach((v, k) => {
    params[k] = v;
  });
  const action = String(params.action || "");
  if (!action) {
    return NextResponse.json({ ok: false, error: "Parameter action wajib diisi." }, { status: 400 });
  }
  // GET hanya untuk aksi baca. Cookie sesi ikut terkirim saat orang membuka tautan
  // (SameSite=Lax), jadi aksi yang mengubah/menghapus data wajib lewat POST.
  if (!READONLY_ACTIONS.has(action)) {
    return NextResponse.json(
      { ok: false, error: "Aksi ini hanya boleh lewat POST." },
      { status: 405, headers: { Allow: "POST" } }
    );
  }
  return handle(action, params);
}
