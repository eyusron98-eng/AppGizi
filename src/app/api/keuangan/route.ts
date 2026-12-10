import { NextResponse } from "next/server";
import { canAccessKeuangan, getSessionUser } from "@/lib/auth";
import { resolveFinActor, type FinParams } from "@/lib/keuangan/context";
import { dispatchKeuanganAction } from "@/lib/keuangan/dispatch";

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
    console.error(`[API /api/keuangan] action=${action} error:`, err);
    return NextResponse.json(
      { ok: false, error: (err as Error).message || "Terjadi kesalahan server." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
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
  return handle(action, params);
}
