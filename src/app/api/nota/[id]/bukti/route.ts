import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { canAccessDapurSppg, canCreateNota, validateBuktiFile } from "@/lib/nota";

type RouteContext = { params: Promise<{ id: string }> };

function sanitizeFilename(name: string): string {
  const base = name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100);
  return base || "bukti-nota";
}

/**
 * Mengunduh / menampilkan foto bukti nota dari penyimpanan privat (bukan tautan publik).
 * Wajib login & melewati pemeriksaan kepemilikan dapur di server.
 */
export async function GET(request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id: notaId } = await context.params;
  const { searchParams } = new URL(request.url);
  const buktiId = searchParams.get("buktiId")?.trim() || "";

  const nota = await prisma.nota.findUnique({
    where: { id: notaId },
    select: { id: true, dapur: { select: { sppgId: true } } },
  });
  if (!nota) return NextResponse.json({ error: "Nota tidak ditemukan." }, { status: 404 });
  if (!canAccessDapurSppg(user, nota.dapur.sppgId)) {
    return NextResponse.json({ error: "Tidak berwenang melihat bukti dapur lain." }, { status: 403 });
  }

  const bukti = buktiId
    ? await prisma.notaBukti.findFirst({ where: { id: buktiId, notaId } })
    : await prisma.notaBukti.findFirst({ where: { notaId }, orderBy: { createdAt: "desc" } });

  if (!bukti) {
    return NextResponse.json({ error: "Berkas bukti tidak ditemukan." }, { status: 404 });
  }

  const bytes = new Uint8Array(bukti.data);
  return new NextResponse(bytes, {
    status: 200,
    headers: {
      "Content-Type": bukti.mimeType,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `inline; filename="${sanitizeFilename(bukti.fileName)}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/**
 * Mengunggah foto bukti nota/barang ke penyimpanan privat PostgreSQL (maks 2 MB, JPEG/PNG/WebP/PDF).
 */
export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canCreateNota(user)) {
    return NextResponse.json(
      { error: "Peran Anda tidak diizinkan mengunggah bukti nota." },
      { status: 403 }
    );
  }

  const { id: notaId } = await context.params;
  const nota = await prisma.nota.findUnique({
    where: { id: notaId },
    select: { id: true, dapur: { select: { sppgId: true } } },
  });
  if (!nota) return NextResponse.json({ error: "Nota tidak ditemukan." }, { status: 404 });
  if (!canAccessDapurSppg(user, nota.dapur.sppgId)) {
    return NextResponse.json({ error: "Tidak berwenang mengunggah bukti dapur lain." }, { status: 403 });
  }

  const formData = await request.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Berkas bukti (field 'file') wajib dilampirkan." }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const err = validateBuktiFile(bytes, file.type);
  if (err) {
    return NextResponse.json({ error: err }, { status: 400 });
  }

  const saved = await prisma.notaBukti.create({
    data: {
      notaId,
      fileName: sanitizeFilename(file.name),
      mimeType: file.type,
      sizeBytes: bytes.byteLength,
      data: Buffer.from(bytes),
      uploadedById: user.userId,
    },
    select: {
      id: true,
      notaId: true,
      fileName: true,
      mimeType: true,
      sizeBytes: true,
      createdAt: true,
    },
  });

  return NextResponse.json({ bukti: saved }, { status: 201 });
}
