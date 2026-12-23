import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { createNotaAtomic, NotaDomainError } from "@/lib/nota-server";
import {
  findForbiddenKoperasiFields,
  koperasiFakturPayloadSchema,
  verifyKoperasiBridgeToken,
} from "@/lib/koperasi-bridge";

/**
 * Endpoint khusus penghubung Koperasi ISS -> AppGizi (Tahap 5).
 * Token KOPERASI_BRIDGE_TOKEN HANYA berwenang membuat nota berstatus DRAF
 * dengan no_nota = nomor faktur koperasi dan berisi harga jual saja.
 * Harga beli & margin koperasi ditolak keras di batas API ini.
 */
export async function POST(request: Request) {
  if (!verifyKoperasiBridgeToken(request.headers.get("authorization"))) {
    return NextResponse.json(
      { error: "Token penghubung Koperasi tidak valid atau belum dikonfigurasi." },
      { status: 401 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json({ error: "Payload JSON tidak valid." }, { status: 400 });
  }

  // Firewall keras: tolak bila payload mengandung harga_beli / margin koperasi
  const forbidden = findForbiddenKoperasiFields(rawBody);
  if (forbidden.length > 0) {
    return NextResponse.json(
      {
        error: `Data rahasia Koperasi (${forbidden.join(", ")}) dilarang dikirim ke buku dapur Yayasan.`,
      },
      { status: 400 }
    );
  }

  const parsed = koperasiFakturPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Payload faktur koperasi tidak valid." },
      { status: 400 }
    );
  }

  const data = parsed.data;

  // Pastikan pemasok terdaftar sebagai Koperasi / pihak berelasi
  const pemasok = await prisma.pemasok.findUnique({ where: { kode: data.pemasokKode } });
  if (!pemasok || !(pemasok.pihakBerelasi || pemasok.jenis === "KOPERASI")) {
    return NextResponse.json(
      { error: `Pemasok ${data.pemasokKode} bukan entitas Koperasi / pihak berelasi.` },
      { status: 400 }
    );
  }

  // Pencatat sistem memakai akun ADMIN_PUSAT aktif (peran snapshot dicatat sebagai BRIDGE_KOPERASI)
  const recorder = await prisma.user.findFirst({
    where: { role: "ADMIN_PUSAT", isActive: true },
    select: { id: true, name: true, email: true },
  });
  if (!recorder) {
    return NextResponse.json(
      { error: "Akun Admin Pusat belum tersedia untuk mencatat nota draf dari bridge." },
      { status: 500 }
    );
  }

  const systemUser = {
    userId: recorder.id,
    name: recorder.name,
    email: recorder.email,
    role: "ADMIN_PUSAT" as const,
    sppgId: null,
    sppgName: null,
    kitchenId: null,
    kitchenName: null,
    mustChangePassword: false,
  };

  try {
    const created = await prisma.$transaction(async (tx) => {
      const results = [];
      for (let idx = 0; idx < data.items.length; idx++) {
        const item = data.items[idx];
        const noNota =
          data.items.length === 1
            ? data.noFaktur
            : `${data.noFaktur}-${String(idx + 1).padStart(2, "0")}`;
        const idempotencyKey = `kop-bridge:${data.dapurKode}:${data.noFaktur}:${idx + 1}`;

        const res = await createNotaAtomic(tx, {
          user: systemUser,
          noNota,
          tglBelanja: data.tglBelanja,
          periodeKode: data.periodeKode,
          dapurKode: data.dapurKode,
          pemasokKode: data.pemasokKode,
          bahanKode: item.bahanKode || null,
          posBiayaKode: item.posBiayaKode,
          uraian: item.uraian,
          qty: item.qty,
          satuan: item.satuan,
          hargaSatuan: item.hargaJual, // HANYA harga jual
          jenis: data.jenis,
          status: "DRAF", // WAJIB DRAF sampai dapur mengonfirmasi jumlah diterima
          keterangan:
            item.keterangan?.trim() ||
            `[Draf otomatis dari Faktur Koperasi ${data.noFaktur}; menunggu konfirmasi terima dapur]`,
          idempotencyKey,
        });

        // Tandai pencatatPeran secara eksplisit agar jelas sumbernya dari bridge Koperasi
        if (!res.duplicate) {
          await tx.nota.update({
            where: { id: res.nota.id },
            data: { pencatatPeran: "BRIDGE_KOPERASI" },
          });
        }
        results.push({
          id: res.nota.id,
          noNota: res.nota.noNota,
          status: "DRAF" as const,
          total: res.nota.total,
          duplicate: res.duplicate,
        });
      }
      return results;
    });

    const totalDraf = created.reduce((acc, r) => acc + r.total, 0);
    return NextResponse.json(
      {
        ok: true,
        noFaktur: data.noFaktur,
        dapurKode: data.dapurKode,
        status: "DRAF",
        totalHargaJual: totalDraf,
        notas: created,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof NotaDomainError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { error: "Gagal mencatat nota draf dari faktur Koperasi." },
      { status: 500 }
    );
  }
}
