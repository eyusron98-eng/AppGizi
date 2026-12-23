import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import {
  bahanIndukSchema,
  canEditTabelInduk,
  dapurIndukSchema,
  entitasSchema,
  pemasokSchema,
  periodeSchema,
  posBiayaSchema,
  titikLayananSchema,
} from "@/lib/tabel-induk";

type RouteContext = { params: Promise<{ resource: string }> };

function errorResponse(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.includes("Unique")) {
    return NextResponse.json(
      { error: "Kode sudah terdaftar. Gunakan kode unik." },
      { status: 409 }
    );
  }
  return NextResponse.json({ error: fallback }, { status: 400 });
}

export async function GET(_request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { resource } = await context.params;
  const scopedSppgId = scopeSppgFilter(user);

  switch (resource) {
    case "entitas": {
      const items = await prisma.entitas.findMany({ orderBy: { kode: "asc" } });
      return NextResponse.json({ items });
    }
    case "dapur": {
      const items = await prisma.dapurInduk.findMany({
        where: scopedSppgId ? { sppgId: scopedSppgId } : undefined,
        include: {
          entitas: { select: { id: true, kode: true, nama: true } },
          sppg: { select: { id: true, code: true, name: true } },
        },
        orderBy: { kode: "asc" },
      });
      return NextResponse.json({ items });
    }
    case "periode": {
      const items = await prisma.periode.findMany({ orderBy: { kode: "desc" } });
      return NextResponse.json({ items });
    }
    case "titik-layanan": {
      const items = await prisma.titikLayanan.findMany({
        where: scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : undefined,
        include: { dapur: { select: { id: true, kode: true, namaResmi: true } } },
        orderBy: [{ dapur: { kode: "asc" } }, { kodeTitik: "asc" }],
      });
      return NextResponse.json({ items });
    }
    case "pemasok": {
      const all = await prisma.pemasok.findMany({ orderBy: { kode: "asc" } });
      if (!scopedSppgId) return NextResponse.json({ items: all });
      const dapurList = await prisma.dapurInduk.findMany({
        where: { sppgId: scopedSppgId },
        select: { kode: true },
      });
      const kodes = new Set(dapurList.map((d) => d.kode));
      const items = all.filter(
        (p) => p.dapurDilayani.length === 0 || p.dapurDilayani.some((kd) => kodes.has(kd))
      );
      return NextResponse.json({ items });
    }
    case "bahan": {
      const items = await prisma.bahanInduk.findMany({
        include: {
          konversiSatuan: { where: { isActive: true }, orderBy: { satuanPemasok: "asc" } },
        },
        orderBy: { kode: "asc" },
      });
      return NextResponse.json({ items });
    }
    case "pos-biaya": {
      const items = await prisma.posBiaya.findMany({
        orderBy: [{ lpdhSheet: "asc" }, { lpdhBaris: "asc" }, { kode: "asc" }],
      });
      return NextResponse.json({ items });
    }
    default:
      return NextResponse.json({ error: "Sumber tabel induk tidak dikenal" }, { status: 404 });
  }
}

export async function POST(request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canEditTabelInduk(user)) {
    return NextResponse.json(
      { error: "Hanya Admin Pusat yang boleh mengubah tabel induk." },
      { status: 403 }
    );
  }

  const { resource } = await context.params;
  const body = await request.json();

  try {
    switch (resource) {
      case "entitas": {
        const parsed = entitasSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const item = await prisma.entitas.create({
          data: {
            kode: parsed.data.kode,
            nama: parsed.data.nama,
            bukuSendiri: parsed.data.bukuSendiri,
            catatan: parsed.data.catatan || null,
          },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      case "dapur": {
        const parsed = dapurIndukSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const entitas = await prisma.entitas.findUnique({ where: { kode: parsed.data.entitasKode } });
        if (!entitas) {
          return NextResponse.json({ error: `Entitas ${parsed.data.entitasKode} tidak ditemukan` }, { status: 400 });
        }
        const item = await prisma.dapurInduk.create({
          data: {
            kode: parsed.data.kode,
            entitasId: entitas.id,
            namaResmi: parsed.data.namaResmi,
            aliasNamaLama: parsed.data.aliasNamaLama || null,
            kodeBgn: parsed.data.kodeBgn || null,
            status: parsed.data.status,
            sppgId: parsed.data.sppgId || null,
          },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      case "periode": {
        const parsed = periodeSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const item = await prisma.periode.create({
          data: {
            kode: parsed.data.kode,
            tanggalMulai: new Date(`${parsed.data.tanggalMulai}T00:00:00.000Z`),
            tanggalSelesai: new Date(`${parsed.data.tanggalSelesai}T00:00:00.000Z`),
            hariLayanan: parsed.data.hariLayanan,
            catatan: parsed.data.catatan || null,
          },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      case "titik-layanan": {
        const parsed = titikLayananSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const dapur = await prisma.dapurInduk.findUnique({ where: { kode: parsed.data.dapurKode } });
        if (!dapur) {
          return NextResponse.json({ error: `Dapur ${parsed.data.dapurKode} tidak ditemukan` }, { status: 400 });
        }
        const item = await prisma.titikLayanan.create({
          data: {
            kodeTitik: parsed.data.kodeTitik,
            dapurId: dapur.id,
            namaTitik: parsed.data.namaTitik,
            jenjang: parsed.data.jenjang,
            pmSps: parsed.data.pmSps,
            spsVersi: parsed.data.spsVersi,
            berlakuMulai: new Date(`${parsed.data.berlakuMulai}T00:00:00.000Z`),
          },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      case "pemasok": {
        const parsed = pemasokSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const item = await prisma.pemasok.create({
          data: {
            kode: parsed.data.kode,
            nama: parsed.data.nama,
            jenis: parsed.data.jenis,
            pihakBerelasi: parsed.data.pihakBerelasi,
            komoditas: parsed.data.komoditas,
            dapurDilayani: parsed.data.dapurDilayani,
            catatan: parsed.data.catatan || null,
          },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      case "bahan": {
        const parsed = bahanIndukSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const item = await prisma.bahanInduk.create({
          data: {
            kode: parsed.data.kode,
            kelompok: parsed.data.kelompok,
            satuanBaku: parsed.data.satuanBaku,
            keterangan: parsed.data.keterangan || null,
            konversiSatuan: parsed.data.konversiSatuan?.length
              ? {
                  create: parsed.data.konversiSatuan.map((k) => ({
                    satuanPemasok: k.satuanPemasok,
                    faktorKeSatuanBaku: k.faktorKeSatuanBaku,
                    catatan: k.catatan || null,
                  })),
                }
              : undefined,
          },
          include: { konversiSatuan: true },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      case "pos-biaya": {
        const parsed = posBiayaSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data tidak valid" }, { status: 400 });
        }
        const item = await prisma.posBiaya.create({
          data: {
            kode: parsed.data.kode,
            nama: parsed.data.nama,
            kelompokPos: parsed.data.kelompokPos,
            lpdhSheet: parsed.data.lpdhSheet,
            lpdhBaris: parsed.data.lpdhBaris ?? null,
          },
        });
        return NextResponse.json({ item }, { status: 201 });
      }
      default:
        return NextResponse.json({ error: "Sumber tabel induk tidak dikenal" }, { status: 404 });
    }
  } catch (error) {
    return errorResponse(error, "Gagal menyimpan data tabel induk");
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canEditTabelInduk(user)) {
    return NextResponse.json(
      { error: "Hanya Admin Pusat yang boleh mengubah tabel induk." },
      { status: 403 }
    );
  }

  const { resource } = await context.params;
  const body = await request.json();
  const id = String(body?.id || "").trim();
  if (!id) {
    return NextResponse.json({ error: "ID baris wajib diisi untuk pembaruan" }, { status: 400 });
  }

  try {
    switch (resource) {
      case "entitas": {
        const item = await prisma.entitas.update({
          where: { id },
          data: {
            ...(body.nama !== undefined ? { nama: String(body.nama).trim() } : {}),
            ...(body.bukuSendiri !== undefined ? { bukuSendiri: Boolean(body.bukuSendiri) } : {}),
            ...(body.catatan !== undefined ? { catatan: body.catatan || null } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        });
        return NextResponse.json({ item });
      }
      case "dapur": {
        // Aturan kamus-data.md: kode internal dapur tidak pernah diubah walau nama desa berubah
        if (body.kode !== undefined) {
          const current = await prisma.dapurInduk.findUnique({ where: { id }, select: { kode: true } });
          if (current && String(body.kode).trim().toUpperCase() !== current.kode) {
            return NextResponse.json(
              { error: "Kode internal dapur bersifat permanen dan tidak boleh diubah." },
              { status: 400 }
            );
          }
        }
        const item = await prisma.dapurInduk.update({
          where: { id },
          data: {
            ...(body.namaResmi !== undefined ? { namaResmi: String(body.namaResmi).trim() } : {}),
            ...(body.aliasNamaLama !== undefined ? { aliasNamaLama: body.aliasNamaLama || null } : {}),
            ...(body.kodeBgn !== undefined ? { kodeBgn: body.kodeBgn || null } : {}),
            ...(body.status !== undefined ? { status: body.status } : {}),
            ...(body.sppgId !== undefined ? { sppgId: body.sppgId || null } : {}),
          },
        });
        return NextResponse.json({ item });
      }
      case "periode": {
        const current = await prisma.periode.findUnique({ where: { id } });
        if (!current) {
          return NextResponse.json({ error: "Periode tidak ditemukan" }, { status: 404 });
        }
        const nextMulai = body.tanggalMulai
          ? new Date(`${body.tanggalMulai}T00:00:00.000Z`)
          : current.tanggalMulai;
        const nextSelesai = body.tanggalSelesai
          ? new Date(`${body.tanggalSelesai}T00:00:00.000Z`)
          : current.tanggalSelesai;
        if (nextSelesai < nextMulai) {
          return NextResponse.json(
            { error: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai" },
            { status: 400 }
          );
        }
        const item = await prisma.periode.update({
          where: { id },
          data: {
            ...(body.tanggalMulai ? { tanggalMulai: nextMulai } : {}),
            ...(body.tanggalSelesai ? { tanggalSelesai: nextSelesai } : {}),
            ...(body.hariLayanan !== undefined ? { hariLayanan: Number(body.hariLayanan) } : {}),
            ...(body.catatan !== undefined ? { catatan: body.catatan || null } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        });
        return NextResponse.json({ item });
      }
      case "titik-layanan": {
        if (body.pmSps !== undefined && (!Number.isInteger(Number(body.pmSps)) || Number(body.pmSps) < 0)) {
          return NextResponse.json({ error: "pm_sps harus bilangan bulat >= 0" }, { status: 400 });
        }
        const item = await prisma.titikLayanan.update({
          where: { id },
          data: {
            ...(body.namaTitik !== undefined ? { namaTitik: String(body.namaTitik).trim() } : {}),
            ...(body.jenjang !== undefined ? { jenjang: body.jenjang } : {}),
            ...(body.pmSps !== undefined ? { pmSps: Number(body.pmSps) } : {}),
            ...(body.spsVersi !== undefined ? { spsVersi: String(body.spsVersi).trim() } : {}),
            ...(body.berlakuMulai ? { berlakuMulai: new Date(`${body.berlakuMulai}T00:00:00.000Z`) } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        });
        return NextResponse.json({ item });
      }
      case "pemasok": {
        const item = await prisma.pemasok.update({
          where: { id },
          data: {
            ...(body.nama !== undefined ? { nama: String(body.nama).trim() } : {}),
            ...(body.jenis !== undefined ? { jenis: body.jenis } : {}),
            ...(body.pihakBerelasi !== undefined ? { pihakBerelasi: Boolean(body.pihakBerelasi) } : {}),
            ...(Array.isArray(body.komoditas) ? { komoditas: body.komoditas } : {}),
            ...(Array.isArray(body.dapurDilayani) ? { dapurDilayani: body.dapurDilayani } : {}),
            ...(body.catatan !== undefined ? { catatan: body.catatan || null } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        });
        return NextResponse.json({ item });
      }
      case "bahan": {
        if (body.tambahKonversi && body.tambahKonversi.satuanPemasok) {
          const faktor = Number(body.tambahKonversi.faktorKeSatuanBaku);
          if (!Number.isFinite(faktor) || faktor <= 0) {
            return NextResponse.json(
              { error: "Faktor konversi satuan harus berupa angka > 0" },
              { status: 400 }
            );
          }
        }
        const item = await prisma.bahanInduk.update({
          where: { id },
          data: {
            ...(body.kelompok !== undefined ? { kelompok: String(body.kelompok).trim() } : {}),
            ...(body.satuanBaku !== undefined ? { satuanBaku: String(body.satuanBaku).trim() } : {}),
            ...(body.keterangan !== undefined ? { keterangan: body.keterangan || null } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
          include: { konversiSatuan: true },
        });
        if (body.tambahKonversi && body.tambahKonversi.satuanPemasok) {
          await prisma.konversiSatuanBahan.upsert({
            where: {
              bahanId_satuanPemasok: {
                bahanId: id,
                satuanPemasok: String(body.tambahKonversi.satuanPemasok).trim(),
              },
            },
            update: {
              faktorKeSatuanBaku: Number(body.tambahKonversi.faktorKeSatuanBaku),
              catatan: body.tambahKonversi.catatan || null,
              isActive: true,
            },
            create: {
              bahanId: id,
              satuanPemasok: String(body.tambahKonversi.satuanPemasok).trim(),
              faktorKeSatuanBaku: Number(body.tambahKonversi.faktorKeSatuanBaku),
              catatan: body.tambahKonversi.catatan || null,
            },
          });
        }
        const refreshed = await prisma.bahanInduk.findUnique({
          where: { id },
          include: { konversiSatuan: { where: { isActive: true }, orderBy: { satuanPemasok: "asc" } } },
        });
        return NextResponse.json({ item: refreshed || item });
      }
      case "pos-biaya": {
        const item = await prisma.posBiaya.update({
          where: { id },
          data: {
            ...(body.nama !== undefined ? { nama: String(body.nama).trim() } : {}),
            ...(body.kelompokPos !== undefined ? { kelompokPos: body.kelompokPos } : {}),
            ...(body.lpdhSheet !== undefined ? { lpdhSheet: body.lpdhSheet } : {}),
            ...(body.lpdhBaris !== undefined ? { lpdhBaris: body.lpdhBaris ?? null } : {}),
            ...(body.isActive !== undefined ? { isActive: Boolean(body.isActive) } : {}),
          },
        });
        return NextResponse.json({ item });
      }
      default:
        return NextResponse.json({ error: "Sumber tabel induk tidak dikenal" }, { status: 404 });
    }
  } catch (error) {
    return errorResponse(error, "Gagal memperbarui data tabel induk");
  }
}
