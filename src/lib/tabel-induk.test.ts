import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  bahanIndukSchema,
  canEditTabelInduk,
  dapurIndukSchema,
  entitasSchema,
  hitungTotalRupiah,
  konversiKeSatuanBaku,
  parseAngkaIndonesia,
  pemasokSchema,
  periodeSchema,
  posBiayaSchema,
  titikLayananSchema,
} from "./tabel-induk";

const ROOT = path.resolve(process.cwd());

describe("Tabel Induk (Tahap 2) — Validasi Kode & Skema Kamus Data", () => {
  it("memvalidasi tabel 1: Entitas (YYS, KOP, PTN-TL)", () => {
    const valid = entitasSchema.safeParse({
      kode: " ptn-tl ",
      nama: "Poktan Tani Lestari",
      bukuSendiri: true,
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.kode, "PTN-TL");
    }

    assert.equal(entitasSchema.safeParse({ kode: "A", nama: "Terlalu Pendek" }).success, false);
    assert.equal(entitasSchema.safeParse({ kode: "YYS SPASI", nama: "Invalid" }).success, false);
  });

  it("memvalidasi tabel 2: Dapur (MKS, CPK2, CPJ2, WGS)", () => {
    for (const kode of ["MKS", "CPK2", "CPJ2", "WGS"]) {
      const res = dapurIndukSchema.safeParse({
        kode,
        entitasKode: "YYS",
        namaResmi: `SPPG Contoh ${kode}`,
        status: kode === "WGS" ? "BERHENTI_SEMENTARA" : "AKTIF",
        kodeBgn: kode === "CPK2" ? "MZCVMZQO" : null,
      });
      assert.equal(res.success, true, `Kode dapur ${kode} seharusnya valid`);
    }

    assert.equal(
      dapurIndukSchema.safeParse({
        kode: "MKS-01",
        namaResmi: "Tanda hubung tidak valid untuk kode dapur",
      }).success,
      false
    );
  });

  it("memvalidasi tabel 3: Periode BGN (TAHUN-NOMOR & urutan tanggal)", () => {
    const ok = periodeSchema.safeParse({
      kode: "2026-31",
      tanggalMulai: "2026-12-07",
      tanggalSelesai: "2026-12-18",
      hariLayanan: 10,
    });
    assert.equal(ok.success, true);

    const terbalik = periodeSchema.safeParse({
      kode: "2026-31",
      tanggalMulai: "2026-12-18",
      tanggalSelesai: "2026-12-07",
      hariLayanan: 10,
    });
    assert.equal(terbalik.success, false, "tanggalSelesai < tanggalMulai harus ditolak");

    const formatSalah = periodeSchema.safeParse({
      kode: "P31-2026",
      tanggalMulai: "2026-12-07",
      tanggalSelesai: "2026-12-18",
    });
    assert.equal(formatSalah.success, false);
  });

  it("memvalidasi tabel 4: Titik Layanan (DAPUR-S##/P##, awalan cocok, pm_sps >= 0)", () => {
    const sekolah = titikLayananSchema.safeParse({
      kodeTitik: "cpk2-s01",
      dapurKode: "CPK2",
      namaTitik: "SDN Contoh 01",
      jenjang: "SD",
      pmSps: 320,
      spsVersi: "SPS 3",
      berlakuMulai: "2026-12-01",
    });
    assert.equal(sekolah.success, true);
    if (sekolah.success) {
      assert.equal(sekolah.data.kodeTitik, "CPK2-S01");
    }

    const posyandu = titikLayananSchema.safeParse({
      kodeTitik: "MKS-P02",
      dapurKode: "MKS",
      namaTitik: "Posyandu Melati",
      jenjang: "TIGA_B",
      pmSps: 45,
      spsVersi: "SPS 3",
      berlakuMulai: "2026-12-01",
    });
    assert.equal(posyandu.success, true);

    const bedaDapur = titikLayananSchema.safeParse({
      kodeTitik: "MKS-S01",
      dapurKode: "CPK2",
      namaTitik: "SDN Salah Prefix",
      jenjang: "SD",
      pmSps: 100,
      spsVersi: "SPS 3",
      berlakuMulai: "2026-12-01",
    });
    assert.equal(bedaDapur.success, false, "Prefix kode_titik tidak cocok dengan dapur harus ditolak");

    const pmNegatif = titikLayananSchema.safeParse({
      kodeTitik: "MKS-S02",
      dapurKode: "MKS",
      namaTitik: "SDN Negatif",
      jenjang: "SD",
      pmSps: -5,
      spsVersi: "SPS 3",
      berlakuMulai: "2026-12-01",
    });
    assert.equal(pmNegatif.success, false, "pm_sps negatif harus ditolak");
  });

  it("memvalidasi tabel 5: Pemasok (SUP-### & pihak berelasi KOP)", () => {
    const kop = pemasokSchema.safeParse({
      kode: "SUP-001",
      nama: "Koperasi Konsumen ISS",
      jenis: "KOPERASI",
      pihakBerelasi: true,
      komoditas: ["BRS", "SYR", "AYM"],
      dapurDilayani: ["MKS", "CPK2", "CPJ2"],
    });
    assert.equal(kop.success, true);

    assert.equal(
      pemasokSchema.safeParse({
        kode: "KOP-01",
        nama: "Format Kode Salah",
        jenis: "KOPERASI",
      }).success,
      false
    );
  });

  it("memvalidasi tabel 6: Bahan Induk & Konversi Satuan", () => {
    const beras = bahanIndukSchema.safeParse({
      kode: "brs",
      kelompok: "beras",
      satuanBaku: "kg",
      konversiSatuan: [{ satuanPemasok: "karung 25 kg", faktorKeSatuanBaku: 25 }],
    });
    assert.equal(beras.success, true);
    if (beras.success) {
      assert.equal(beras.data.kode, "BRS");
    }

    const faktorNol = bahanIndukSchema.safeParse({
      kode: "BRS",
      kelompok: "beras",
      satuanBaku: "kg",
      konversiSatuan: [{ satuanPemasok: "karung", faktorKeSatuanBaku: 0 }],
    });
    assert.equal(faktorNol.success, false);
  });

  it("memvalidasi tabel 7: Pos Biaya selaras templat LPDH PPK", () => {
    const ok = posBiayaSchema.safeParse({
      kode: "OP-GAS",
      nama: "Biaya Gas / Bahan Bakar Masak",
      kelompokPos: "OP-GAS",
      lpdhSheet: "C_Operasional",
      lpdhBaris: 13,
    });
    assert.equal(ok.success, true);

    const sheetSalah = posBiayaSchema.safeParse({
      kode: "OP-GAS",
      nama: "Sheet Salah",
      kelompokPos: "OP-GAS",
      lpdhSheet: "SHEET_TIDAK_ADA",
    });
    assert.equal(sheetSalah.success, false);
  });
});

describe("Tabel Induk — RBAC, Konversi Satuan, & Aturan Uang", () => {
  it("hanya ADMIN_PUSAT yang boleh mengubah tabel induk", () => {
    assert.equal(canEditTabelInduk({ role: "ADMIN_PUSAT" }), true);
    assert.equal(canEditTabelInduk({ role: "KEPALA_SPPG" }), false);
    assert.equal(canEditTabelInduk({ role: "AHLI_GIZI" }), false);
    assert.equal(canEditTabelInduk({ role: "OPERATOR_DAPUR" }), false);
    assert.equal(canEditTabelInduk({ role: "AUDITOR" }), false);
    assert.equal(canEditTabelInduk(null), false);
    assert.equal(canEditTabelInduk(undefined), false);
  });

  it("mengonversi satuan pemasok ke satuan baku dengan pembulatan terkontrol", () => {
    assert.equal(konversiKeSatuanBaku(4, 25), 100); // 4 karung x 25 kg
    assert.equal(konversiKeSatuanBaku(3, 1.8), 5.4); // 3 tray x 1,8 kg
    assert.equal(konversiKeSatuanBaku(1, 1 / 3, 4), 0.3333);
    assert.equal(konversiKeSatuanBaku(0, 25), 0);

    assert.throws(() => konversiKeSatuanBaku(-1, 25));
    assert.throws(() => konversiKeSatuanBaku(2, 0));
    assert.throws(() => konversiKeSatuanBaku(2, -5));
  });

  it("menghitung total rupiah dan mem-parse angka ribuan format Indonesia dengan benar", () => {
    assert.equal(hitungTotalRupiah(12.5, 14500), 181250);
    assert.equal(hitungTotalRupiah(0.333, 10000), 3330);
    assert.equal(hitungTotalRupiah(1.5, 3333), 5000); // 4999.5 -> 5000
    assert.equal(hitungTotalRupiah(0, 15000), 0);
    assert.throws(() => hitungTotalRupiah(-1, 10000));
    assert.throws(() => hitungTotalRupiah(1, -1000));

    assert.equal(parseAngkaIndonesia("1.250.000"), 1250000);
    assert.equal(parseAngkaIndonesia("Rp 15.500"), 15500);
    assert.equal(parseAngkaIndonesia("Rp. 2.750.000,50"), 2750000.5);
    assert.equal(parseAngkaIndonesia("2,5"), 2.5);
    assert.equal(parseAngkaIndonesia("15000"), 15000);
    assert.equal(parseAngkaIndonesia(25000), 25000);

    assert.throws(() => parseAngkaIndonesia(""));
    assert.throws(() => parseAngkaIndonesia("bukan-angka"));
    assert.throws(() => parseAngkaIndonesia(Number.NaN));
  });

  it("pemindaian statis Tahap 2: tidak ada endpoint DELETE, seed aman dari produksi, dan tidak ada data sensitif", () => {
    const resourceRoute = fs.readFileSync(
      path.join(ROOT, "src/app/api/tabel-induk/[resource]/route.ts"),
      "utf8"
    );
    assert.ok(
      !/export\s+async\s+function\s+DELETE\b/.test(resourceRoute),
      "API tabel induk tidak boleh menyediakan endpoint DELETE"
    );
    assert.ok(
      resourceRoute.includes("Kode internal dapur bersifat permanen"),
      "PATCH dapur wajib menolak perubahan kode internal dapur"
    );

    const seedTabelInduk = fs.readFileSync(path.join(ROOT, "prisma/seed-tabel-induk.ts"), "utf8");
    assert.ok(
      seedTabelInduk.includes('NODE_ENV === "production"') &&
        seedTabelInduk.includes('VERCEL_ENV === "production"'),
      "seed-tabel-induk.ts wajib memblokir eksekusi di lingkungan produksi"
    );

    const stage2Files = [
      "prisma/schema.prisma",
      "prisma/migrations/20261223010000_add_tabel_induk/migration.sql",
      "prisma/seed-tabel-induk.ts",
      "src/lib/tabel-induk.ts",
      "src/app/api/tabel-induk/route.ts",
      "src/app/api/tabel-induk/[resource]/route.ts",
      "src/app/tabel-induk/page.tsx",
    ];
    for (const rel of stage2Files) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!/08[0-9]{8,}/.test(content), `Nomor telepon pribadi ditemukan di ${rel}`);
      assert.ok(
        !/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]{10,}/.test(content),
        `ID folder Drive asli ditemukan di ${rel}`
      );
    }
  });
});
