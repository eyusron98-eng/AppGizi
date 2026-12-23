import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { canAccessDapurSppg, canCreateNota } from "@/lib/nota";
import { createNotaAtomic, NotaDomainError } from "@/lib/nota-server";

const checkoutSchema = z.object({
  action: z.literal("checkout"),
  dapurKode: z.string().trim().min(2).toUpperCase(),
  periodeKode: z.string().trim().min(4),
  pemasokKode: z.string().trim().min(4).toUpperCase(),
  tglBelanja: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  jenis: z.enum(["RUTIN", "TAMBAHAN"]).default("RUTIN"),
  status: z.enum(["DRAF", "FINAL"]).default("FINAL"),
  idempotencyKey: z.string().trim().max(100).optional().nullable(),
  items: z
    .array(
      z.object({
        nama: z.string().trim().min(2).max(200),
        qty: z.number().finite().positive(),
        satuan: z.string().trim().min(1).max(30),
        hargaSatuan: z.number().int().min(0),
        posBiayaKode: z.string().trim().min(2).toUpperCase(),
        keterangan: z.string().trim().max(250).optional().nullable(),
      })
    )
    .min(1, "Keranjang struk minimal berisi 1 barang"),
});

const upsertKatalogSchema = z.object({
  action: z.literal("upsert_katalog"),
  id: z.string().trim().optional(),
  dapurKode: z.string().trim().toUpperCase().optional().nullable(),
  nama: z.string().trim().min(2).max(160),
  kategori: z.string().trim().min(2).max(60),
  satuan: z.string().trim().min(1).max(30),
  hargaDefault: z.number().int().min(0),
  posBiayaKode: z.string().trim().min(2).toUpperCase(),
  isActive: z.boolean().optional(),
});

const saveTemplateSchema = z.object({
  action: z.literal("save_template"),
  dapurKode: z.string().trim().min(2).toUpperCase(),
  ukuranKertas: z.enum(["58mm", "80mm"]).default("58mm"),
  namaToko: z.string().trim().min(2).max(120),
  alamat: z.string().trim().max(200).default(""),
  telepon: z.string().trim().max(40).default(""),
  judulDokumen: z.string().trim().min(2).max(80).default("STRUK BELANJA OPERASIONAL"),
  footer: z.string().trim().max(160).default("Terima kasih"),
  catatan: z.string().trim().max(200).default(""),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const scopedSppgId = scopeSppgFilter(user);

  const [dapurList, periodeList, pemasokAll, posBiayaList, katalog, templates, riwayatNota] =
    await Promise.all([
      prisma.dapurInduk.findMany({
        where: scopedSppgId ? { sppgId: scopedSppgId } : undefined,
        select: { id: true, kode: true, namaResmi: true, sppgId: true },
        orderBy: { kode: "asc" },
      }),
      prisma.periode.findMany({
        where: { isActive: true },
        select: { id: true, kode: true, tanggalMulai: true, tanggalSelesai: true },
        orderBy: { kode: "desc" },
      }),
      prisma.pemasok.findMany({
        where: { isActive: true },
        select: { id: true, kode: true, nama: true, jenis: true, dapurDilayani: true },
        orderBy: { kode: "asc" },
      }),
      prisma.posBiaya.findMany({
        where: { isActive: true, lpdhSheet: "C_Operasional" },
        select: { id: true, kode: true, nama: true, kelompokPos: true, lpdhBaris: true },
        orderBy: [{ lpdhBaris: "asc" }, { kode: "asc" }],
      }),
      prisma.strukKatalog.findMany({
        where: {
          isActive: true,
          ...(scopedSppgId ? { OR: [{ dapurId: null }, { dapur: { sppgId: scopedSppgId } }] } : {}),
        },
        include: {
          posBiaya: { select: { id: true, kode: true, nama: true } },
          dapur: { select: { id: true, kode: true } },
        },
        orderBy: [{ kategori: "asc" }, { nama: "asc" }],
      }),
      prisma.strukTemplate.findMany({
        where: scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : undefined,
        include: { dapur: { select: { id: true, kode: true, namaResmi: true } } },
      }),
      prisma.nota.findMany({
        where: {
          ...(scopedSppgId ? { dapur: { sppgId: scopedSppgId } } : {}),
          posBiaya: { lpdhSheet: "C_Operasional" },
        },
        include: {
          dapur: { select: { kode: true, namaResmi: true } },
          periode: { select: { kode: true } },
          pemasok: { select: { kode: true, nama: true } },
          posBiaya: { select: { kode: true, nama: true } },
        },
        orderBy: [{ tglBelanja: "desc" }, { createdAt: "desc" }],
        take: 100,
      }),
    ]);

  const allowedDapurKodes = new Set(dapurList.map((d) => d.kode));
  const pemasokList = scopedSppgId
    ? pemasokAll.filter(
        (p) => p.dapurDilayani.length === 0 || p.dapurDilayani.some((kd) => allowedDapurKodes.has(kd))
      )
    : pemasokAll;

  return NextResponse.json({
    canCreate: canCreateNota(user),
    dapurList,
    periodeList,
    pemasokList,
    posBiayaList,
    katalog,
    templates,
    riwayatNota,
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canCreateNota(user)) {
    return NextResponse.json(
      { error: "Peran Anda tidak diizinkan mencatat struk operasional." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const action = body?.action;

  try {
    if (action === "checkout") {
      const parsed = checkoutSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Data struk tidak valid." },
          { status: 400 }
        );
      }

      const d = parsed.data;
      const result = await prisma.$transaction(async (tx) => {
        const createdNotas = [];
        for (let i = 0; i < d.items.length; i++) {
          const item = d.items[i];
          const itemKey = d.idempotencyKey ? `${d.idempotencyKey}#${i + 1}` : null;
          const res = await createNotaAtomic(tx, {
            user,
            tglBelanja: d.tglBelanja,
            periodeKode: d.periodeKode,
            dapurKode: d.dapurKode,
            pemasokKode: d.pemasokKode,
            bahanKode: null,
            posBiayaKode: item.posBiayaKode,
            uraian: item.nama,
            qty: item.qty,
            satuan: item.satuan,
            hargaSatuan: item.hargaSatuan,
            jenis: d.jenis,
            status: d.status,
            keterangan: item.keterangan || "[Dicatat dari Struk Operasional]",
            idempotencyKey: itemKey,
          });
          createdNotas.push(res.nota);
        }
        return createdNotas;
      });

      const totalStruk = result.reduce((acc, n) => acc + n.total, 0);
      return NextResponse.json(
        {
          notas: result,
          totalStruk,
          noNotaUtama: result[0]?.noNota || "",
        },
        { status: 201 }
      );
    }

    if (action === "upsert_katalog") {
      const parsed = upsertKatalogSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Data katalog tidak valid." },
          { status: 400 }
        );
      }
      const d = parsed.data;
      let dapurId: string | null = null;
      if (d.dapurKode) {
        const dapur = await prisma.dapurInduk.findUnique({ where: { kode: d.dapurKode } });
        if (!dapur) return NextResponse.json({ error: "Dapur tidak ditemukan." }, { status: 400 });
        if (!canAccessDapurSppg(user, dapur.sppgId)) {
          return NextResponse.json({ error: "Tidak berwenang mengubah katalog dapur lain." }, { status: 403 });
        }
        dapurId = dapur.id;
      } else if (user.role !== "ADMIN_PUSAT") {
        return NextResponse.json(
          { error: "Hanya Admin Pusat yang boleh mengubah katalog global. Pilih dapur Anda." },
          { status: 403 }
        );
      }

      const posBiaya = await prisma.posBiaya.findUnique({ where: { kode: d.posBiayaKode } });
      if (!posBiaya) return NextResponse.json({ error: "Pos biaya tidak ditemukan." }, { status: 400 });

      const item = d.id
        ? await prisma.strukKatalog.update({
            where: { id: d.id },
            data: {
              nama: d.nama,
              kategori: d.kategori,
              satuan: d.satuan,
              hargaDefault: d.hargaDefault,
              posBiayaId: posBiaya.id,
              ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
            },
            include: { posBiaya: { select: { id: true, kode: true, nama: true } } },
          })
        : await prisma.strukKatalog.create({
            data: {
              dapurId,
              nama: d.nama,
              kategori: d.kategori,
              satuan: d.satuan,
              hargaDefault: d.hargaDefault,
              posBiayaId: posBiaya.id,
            },
            include: { posBiaya: { select: { id: true, kode: true, nama: true } } },
          });
      return NextResponse.json({ item }, { status: d.id ? 200 : 201 });
    }

    if (action === "save_template") {
      const parsed = saveTemplateSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Data templat struk tidak valid." },
          { status: 400 }
        );
      }
      const d = parsed.data;
      const dapur = await prisma.dapurInduk.findUnique({ where: { kode: d.dapurKode } });
      if (!dapur) return NextResponse.json({ error: "Dapur tidak ditemukan." }, { status: 400 });
      if (!canAccessDapurSppg(user, dapur.sppgId)) {
        return NextResponse.json({ error: "Tidak berwenang mengubah templat dapur lain." }, { status: 403 });
      }

      const template = await prisma.strukTemplate.upsert({
        where: { dapurId: dapur.id },
        update: {
          ukuranKertas: d.ukuranKertas,
          namaToko: d.namaToko,
          alamat: d.alamat,
          telepon: d.telepon,
          judulDokumen: d.judulDokumen,
          footer: d.footer,
          catatan: d.catatan,
        },
        create: {
          dapurId: dapur.id,
          ukuranKertas: d.ukuranKertas,
          namaToko: d.namaToko,
          alamat: d.alamat,
          telepon: d.telepon,
          judulDokumen: d.judulDokumen,
          footer: d.footer,
          catatan: d.catatan,
        },
      });
      return NextResponse.json({ template });
    }

    return NextResponse.json({ error: "Aksi struk tidak dikenal." }, { status: 400 });
  } catch (error) {
    if (error instanceof NotaDomainError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: "Gagal memproses struk operasional." }, { status: 500 });
  }
}
