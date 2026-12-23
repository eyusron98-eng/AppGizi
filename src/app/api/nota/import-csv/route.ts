import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  canAccessDapurSppg,
  canImportCsvNota,
  hitungKeterlambatanNota,
  parseCsvNota,
} from "@/lib/nota";
import { createNotaAtomic, NotaDomainError } from "@/lib/nota-server";

const importRequestSchema = z.object({
  mode: z.enum(["preview", "commit"]).default("preview"),
  csvText: z.string().min(5, "Isi CSV wajib diisi").max(1_500_000, "Ukuran CSV terlalu besar (maks 1,5 MB)"),
  dapurKode: z.string().trim().min(2, "Dapur tujuan wajib dipilih").toUpperCase(),
  periodeKode: z.string().trim().min(4, "Periode bawaan wajib dipilih"),
  pemasokKode: z.string().trim().min(4, "Pemasok bawaan wajib dipilih").toUpperCase(),
  posBiayaKode: z.string().trim().min(2).toUpperCase().default("BB"),
  defaultBahanKode: z.string().trim().toUpperCase().optional().nullable(),
  statusAwal: z.enum(["DRAF", "FINAL"]).default("DRAF"),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canImportCsvNota(user)) {
    return NextResponse.json(
      { error: "Hanya Akuntan SPPG, Kepala SPPG, atau Admin Pusat yang boleh mengimpor CSV nota." },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsedBody = importRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: parsedBody.error.issues[0]?.message || "Parameter impor CSV tidak valid." },
      { status: 400 }
    );
  }

  const {
    mode,
    csvText,
    dapurKode,
    periodeKode,
    pemasokKode,
    posBiayaKode,
    defaultBahanKode,
    statusAwal,
  } = parsedBody.data;

  // Verifikasi dapur tujuan milik pengguna (server-side scoping)
  const targetDapur = await prisma.dapurInduk.findUnique({ where: { kode: dapurKode } });
  if (!targetDapur) {
    return NextResponse.json({ error: `Dapur ${dapurKode} tidak ditemukan di tabel induk.` }, { status: 400 });
  }
  if (!canAccessDapurSppg(user, targetDapur.sppgId)) {
    return NextResponse.json(
      { error: "Anda hanya diperbolehkan mengimpor nota untuk dapur Anda sendiri." },
      { status: 403 }
    );
  }

  const csvResult = parseCsvNota(csvText, {
    dapurKode,
    periodeKode,
    pemasokKode,
    posBiayaKode,
  });

  // Muat peta referensi tabel induk untuk validasi pratinjau cepat
  const [periodes, dapurs, pemasoks, bahans, posBiayas] = await Promise.all([
    prisma.periode.findMany({ select: { kode: true } }),
    prisma.dapurInduk.findMany({ select: { kode: true, sppgId: true } }),
    prisma.pemasok.findMany({ select: { kode: true, jenis: true, pihakBerelasi: true } }),
    prisma.bahanInduk.findMany({ select: { kode: true } }),
    prisma.posBiaya.findMany({ select: { kode: true, kelompokPos: true } }),
  ]);

  const periodeSet = new Set(periodes.map((p) => p.kode));
  const dapurMap = new Map(dapurs.map((d) => [d.kode, d]));
  const pemasokSet = new Set(pemasoks.map((p) => p.kode));
  const bahanSet = new Set(bahans.map((b) => b.kode));
  const posBiayaMap = new Map(posBiayas.map((p) => [p.kode, p]));

  const candidateKeys = csvResult.rows.map((r) => r.idempotencyKey);
  const candidateNoNotas = csvResult.rows
    .map((r) => r.noNota)
    .filter((v): v is string => Boolean(v));

  const [existingByKey, existingByNoNota] = await Promise.all([
    candidateKeys.length
      ? prisma.nota.findMany({
          where: { idempotencyKey: { in: candidateKeys } },
          select: { idempotencyKey: true, noNota: true },
        })
      : Promise.resolve([]),
    candidateNoNotas.length
      ? prisma.nota.findMany({
          where: { noNota: { in: candidateNoNotas } },
          select: { noNota: true },
        })
      : Promise.resolve([]),
  ]);

  const existingKeySet = new Set(existingByKey.map((e) => e.idempotencyKey));
  const existingNoNotaSet = new Set(existingByNoNota.map((e) => e.noNota));
  const seenKeysInBatch = new Set<string>();
  const seenNoNotasInBatch = new Set<string>();
  const now = new Date();

  const evaluatedRows = csvResult.rows.map((row) => {
    const rowErrors: string[] = [];
    const effectiveBahanKode = row.bahanKode || defaultBahanKode || null;

    if (row.dapurKode !== dapurKode) {
      rowErrors.push(`Kode dapur baris (${row.dapurKode}) berbeda dengan dapur target (${dapurKode}).`);
    } else {
      const d = dapurMap.get(row.dapurKode);
      if (!d || !canAccessDapurSppg(user, d.sppgId)) {
        rowErrors.push(`Tidak berwenang mengimpor ke dapur ${row.dapurKode}.`);
      }
    }
    if (!periodeSet.has(row.periodeKode)) {
      rowErrors.push(`Periode ${row.periodeKode} belum terdaftar di tabel induk.`);
    }
    if (!pemasokSet.has(row.pemasokKode)) {
      rowErrors.push(`Pemasok ${row.pemasokKode} belum terdaftar di tabel induk.`);
    }
    const pos = posBiayaMap.get(row.posBiayaKode);
    if (!pos) {
      rowErrors.push(`Pos biaya ${row.posBiayaKode} belum terdaftar di tabel induk.`);
    } else if (pos.kelompokPos === "BB" && !effectiveBahanKode) {
      rowErrors.push("Pos Bahan Baku (BB) wajib menyertakan kode bahan (atau pilih bahan bawaan).");
    }
    if (effectiveBahanKode && !bahanSet.has(effectiveBahanKode)) {
      rowErrors.push(`Kode bahan ${effectiveBahanKode} tidak ditemukan di tabel induk.`);
    }

    const isDuplicateInDb =
      existingKeySet.has(row.idempotencyKey) ||
      Boolean(row.noNota && existingNoNotaSet.has(row.noNota));
    const isDuplicateInFile =
      seenKeysInBatch.has(row.idempotencyKey) ||
      Boolean(row.noNota && seenNoNotasInBatch.has(row.noNota));

    seenKeysInBatch.add(row.idempotencyKey);
    if (row.noNota) seenNoNotasInBatch.add(row.noNota);

    const { isTelat, selisihHariInput } = hitungKeterlambatanNota(
      new Date(`${row.tglBelanja}T00:00:00.000Z`),
      now
    );

    return {
      ...row,
      bahanKode: effectiveBahanKode,
      isTelat,
      selisihHariInput,
      isDuplicate: isDuplicateInDb || isDuplicateInFile,
      duplicateReason: isDuplicateInDb
        ? "Sudah pernah diimpor di database"
        : isDuplicateInFile
          ? "Duplikat di dalam berkas CSV"
          : null,
      errors: rowErrors,
    };
  });

  const validToImport = evaluatedRows.filter((r) => r.errors.length === 0 && !r.isDuplicate);
  const duplicateCount = evaluatedRows.filter((r) => r.isDuplicate).length;
  const invalidRowCount = evaluatedRows.filter((r) => r.errors.length > 0).length + csvResult.errors.length;

  if (mode === "preview") {
    return NextResponse.json({
      mode: "preview",
      format: csvResult.format,
      summary: {
        totalParsed: evaluatedRows.length,
        siapImpor: validToImport.length,
        duplikatDilewati: duplicateCount,
        barisError: invalidRowCount,
        totalNominalSiapImpor: validToImport.reduce((acc, r) => acc + r.total, 0),
      },
      parseErrors: csvResult.errors,
      rows: evaluatedRows,
    });
  }

  // Mode COMMIT: menolak jika ada baris tidak valid agar transaksi bersih & tidak setengah jalan
  if (invalidRowCount > 0) {
    return NextResponse.json(
      {
        error: `Impor dibatalkan karena masih ada ${invalidRowCount} baris tidak valid. Periksa pratinjau terlebih dahulu.`,
        parseErrors: csvResult.errors,
        rows: evaluatedRows,
      },
      { status: 400 }
    );
  }

  if (validToImport.length === 0) {
    return NextResponse.json({
      mode: "commit",
      importedCount: 0,
      skippedDuplicates: duplicateCount,
      message: "Tidak ada baris baru untuk diimpor (semua baris sudah terdaftar atau kosong).",
    });
  }

  const importBatchId = `imp-${dapurKode}-${crypto.randomUUID().slice(0, 8)}`;

  try {
    const commitResult = await prisma.$transaction(async (tx) => {
      let importedCount = 0;
      let skippedDuplicates = duplicateCount;
      const createdNoNotas: string[] = [];

      for (const row of validToImport) {
        const res = await createNotaAtomic(tx, {
          user,
          noNota: row.noNota,
          tglBelanja: row.tglBelanja,
          periodeKode: row.periodeKode,
          dapurKode: row.dapurKode,
          pemasokKode: row.pemasokKode,
          bahanKode: row.bahanKode,
          posBiayaKode: row.posBiayaKode,
          uraian: row.uraian,
          qty: row.qty,
          satuan: row.satuan,
          hargaSatuan: row.hargaSatuan,
          jenis: row.jenis,
          status: statusAwal,
          keterangan: row.keterangan,
          idempotencyKey: row.idempotencyKey,
          importBatchId,
        });
        if (res.duplicate) {
          skippedDuplicates++;
        } else {
          importedCount++;
          createdNoNotas.push(res.nota.noNota);
        }
      }

      return { importedCount, skippedDuplicates, createdNoNotas };
    });

    return NextResponse.json(
      {
        mode: "commit",
        importBatchId,
        ...commitResult,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof NotaDomainError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { error: "Gagal menjalankan impor CSV nota (transaksi dibatalkan secara atomik)." },
      { status: 500 }
    );
  }
}
