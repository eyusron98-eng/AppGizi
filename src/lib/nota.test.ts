import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildAdvisoryLockKeys,
  canAccessDapurSppg,
  canCreateKoreksiNota,
  canCreateNota,
  canImportCsvNota,
  formatNoNotaStandar,
  hitungKeterlambatanNota,
  hitungTotalNota,
  MAX_BUKTI_SIZE_BYTES,
  parseAngkaNota,
  parseCsvNota,
  parseTanggalFleksibel,
  validateBuktiFile,
  validateNoNota,
} from "./nota";

const ROOT = path.resolve(process.cwd());

describe("Buku Nota (Tahap 3) — Aturan Uang, Pembulatan & Angka Ribuan", () => {
  it("mem-parse angka ribuan format Indonesia & Inggris tanpa salah baca '1.000' sebagai 1", () => {
    assert.equal(parseAngkaNota("1.000"), 1000);
    assert.equal(parseAngkaNota("1.250.000"), 1250000);
    assert.equal(parseAngkaNota("Rp 15.500"), 15500);
    assert.equal(parseAngkaNota("Rp. 2.500.000,75"), 2500000.75);
    assert.equal(parseAngkaNota("2,5"), 2.5);
    assert.equal(parseAngkaNota("0,75"), 0.75);

    // Format Inggris & desimal ASCII
    assert.equal(parseAngkaNota("1,000"), 1000);
    assert.equal(parseAngkaNota("1,250,000.50"), 1250000.5);
    assert.equal(parseAngkaNota("0.333"), 0.333);
    assert.equal(parseAngkaNota("15000"), 15000);

    // Negatif ditolak secara bawaan, diizinkan hanya bila allowNegative: true
    assert.throws(() => parseAngkaNota("-15.000"));
    assert.equal(parseAngkaNota("-15.000", { allowNegative: true }), -15000);
    assert.equal(parseAngkaNota("(250.000)", { allowNegative: true }), -250000);

    assert.throws(() => parseAngkaNota(""));
    assert.throws(() => parseAngkaNota("abc"));
  });

  it("menghitung total rupiah dengan pembulatan simetris sehingga koreksi negatif membalik tepat ke 0", () => {
    assert.equal(hitungTotalNota(50, 14500), 725000);
    assert.equal(hitungTotalNota(25.5, 38000), 969000);
    assert.equal(hitungTotalNota(1.5, 3333), 5000); // 4999.5 -> 5000

    // Koreksi negatif: -1.5 * 3333 -> -5000 (simetris, total netto = 0)
    const koreksi = hitungTotalNota(-1.5, 3333, { allowNegativeQty: true });
    assert.equal(koreksi, -5000);
    assert.equal(hitungTotalNota(1.5, 3333) + koreksi, 0);

    // Penolakan input tidak valid
    assert.throws(() => hitungTotalNota(0, 10000));
    assert.throws(() => hitungTotalNota(-2, 10000)); // negatif pada nota reguler ditolak
    assert.throws(() => hitungTotalNota(2, -1000));
    assert.throws(() => hitungTotalNota(2, 100.5)); // hargaSatuan harus bulat rupiah
  });

  it("memformat & memvalidasi no_nota standar dan nomor faktur koperasi serta kunci lock deterministik", () => {
    assert.equal(
      formatNoNotaStandar("cpk2", "2026-12-15", "sup-002", 1),
      "CPK2-20261215-SUP-002-01"
    );
    assert.equal(
      formatNoNotaStandar("MKS", "2026-12-15", "SUP-012", 105),
      "MKS-20261215-SUP-012-105"
    );
    assert.throws(() => formatNoNotaStandar("MKS", "2026-12-15", "SUP-001", 0));

    assert.equal(validateNoNota("CPK2-20261215-SUP-002-01", false), true);
    assert.equal(validateNoNota("NOTA-BEBAS-123", false), false);
    assert.equal(validateNoNota("KOP-20261215-001", true), true);
    assert.equal(validateNoNota("001/16-Des-26", true), true);

    const kA1 = buildAdvisoryLockKeys("nota:CPK2:20261215:SUP-002");
    const kA2 = buildAdvisoryLockKeys("nota:CPK2:20261215:SUP-002");
    const kB = buildAdvisoryLockKeys("nota:MKS:20261215:SUP-002");
    assert.deepEqual(kA1, kA2);
    assert.notDeepEqual(kA1, kB);
  });

  it("menandai otomatis nota telat hanya bila tgl_input - tgl_belanja > 2 hari (kalender WIB)", () => {
    const belanja = new Date("2026-12-15T00:00:00.000Z");

    // Hari sama (15 Des 14:00 WIB = 07:00 UTC) -> selisih 0
    assert.deepEqual(hitungKeterlambatanNota(belanja, new Date("2026-12-15T07:00:00.000Z")), {
      selisihHariInput: 0,
      isTelat: false,
    });

    // Tepat 2 hari kemudian (17 Des 23:00 WIB = 16:00 UTC) -> selisih 2 -> BELUM telat
    assert.deepEqual(hitungKeterlambatanNota(belanja, new Date("2026-12-17T16:00:00.000Z")), {
      selisihHariInput: 2,
      isTelat: false,
    });

    // 3 hari kemudian (18 Des 01:00 WIB = 17 Des 18:00 UTC) -> selisih 3 -> TELAT
    assert.deepEqual(hitungKeterlambatanNota(belanja, new Date("2026-12-17T18:00:00.000Z")), {
      selisihHariInput: 3,
      isTelat: true,
    });
  });
});

describe("Buku Nota — RBAC, Scoping Dapur, Bukti Privat & Impor CSV Cipaku 2", () => {
  it("menegakkan peran kamus-data Bagian 10 dan penyaringan dapur di server", () => {
    assert.equal(canCreateNota({ role: "PETUGAS_BELANJA" }), true);
    assert.equal(canCreateNota({ role: "AKUNTAN_SPPG" }), true);
    assert.equal(canCreateNota({ role: "KEPALA_SPPG" }), true);
    assert.equal(canCreateNota({ role: "ADMIN_PUSAT" }), true);
    assert.equal(canCreateNota({ role: "AUDITOR" }), false); // Pengawas tidak mengisi
    assert.equal(canCreateNota({ role: "AHLI_GIZI" }), false); // Ahli gizi mengisi menu/pm_diantar

    assert.equal(canCreateKoreksiNota({ role: "AKUNTAN_SPPG" }), true);
    assert.equal(canCreateKoreksiNota({ role: "KEPALA_SPPG" }), true);
    assert.equal(canCreateKoreksiNota({ role: "ADMIN_PUSAT" }), true);
    assert.equal(canCreateKoreksiNota({ role: "PETUGAS_BELANJA" }), false);
    assert.equal(canCreateKoreksiNota({ role: "AUDITOR" }), false);

    assert.equal(canImportCsvNota({ role: "AKUNTAN_SPPG" }), true);
    assert.equal(canImportCsvNota({ role: "PETUGAS_BELANJA" }), false);

    // Scoping dapur: pengguna Cipaku 2 tidak boleh mengakses Mekarsari
    assert.equal(canAccessDapurSppg({ role: "AKUNTAN_SPPG", sppgId: "sppg-cpk2" }, "sppg-cpk2"), true);
    assert.equal(canAccessDapurSppg({ role: "AKUNTAN_SPPG", sppgId: "sppg-cpk2" }, "sppg-mks"), false);
    assert.equal(canAccessDapurSppg({ role: "ADMIN_PUSAT", sppgId: null }, "sppg-mks"), true);
    assert.equal(canAccessDapurSppg({ role: "AUDITOR", sppgId: null }, "sppg-mks"), true);
  });

  it("memvalidasi magic bytes dan batas ukuran berkas bukti privat", () => {
    const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const validPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const validPdf = new TextEncoder().encode("%PDF-1.7\n");
    const spoofedHtml = new TextEncoder().encode("<html><script>alert(1)</script></html>");

    assert.equal(validateBuktiFile(validJpeg, "image/jpeg"), null);
    assert.equal(validateBuktiFile(validPng, "image/png"), null);
    assert.equal(validateBuktiFile(validPdf, "application/pdf"), null);

    assert.ok(validateBuktiFile(spoofedHtml, "image/jpeg"), "HTML disamarkan JPEG wajib ditolak");
    assert.ok(validateBuktiFile(spoofedHtml, "text/html"), "MIME text/html wajib ditolak");
    assert.ok(validateBuktiFile(new Uint8Array(0), "image/png"), "Berkas kosong wajib ditolak");
    assert.ok(
      validateBuktiFile(new Uint8Array(MAX_BUKTI_SIZE_BYTES + 1), "image/jpeg"),
      "Berkas > 2 MB wajib ditolak"
    );
  });

  it("mem-parse fixture CSV contoh buatan Cipaku 2 (Format Kamus Data & Format Templat Sheet)", () => {
    assert.equal(parseTanggalFleksibel("16-12-2026"), "2026-12-16");
    assert.equal(parseTanggalFleksibel("16-Nov-26"), "2026-11-16");
    assert.equal(parseTanggalFleksibel("2026-12-15"), "2026-12-15");

    // 1. Format Kamus Data Standar
    const csvStandar = fs.readFileSync(
      path.join(ROOT, "prisma/fixtures/contoh-nota-cpk2.csv"),
      "utf8"
    );
    const res1 = parseCsvNota(csvStandar, {
      dapurKode: "CPK2",
      periodeKode: "2026-31",
      pemasokKode: "SUP-002",
    });
    assert.equal(res1.format, "KAMUS_DATA");
    assert.equal(res1.errors.length, 0);
    assert.equal(res1.rows.length, 5);
    assert.equal(res1.rows[0].total, 725000);
    assert.equal(res1.rows[2].qty, 25.5);
    assert.equal(res1.rows[2].total, 969000);
    assert.equal(res1.rows[3].jenis, "TAMBAHAN");
    assert.equal(res1.rows[4].posBiayaKode, "OP-GAS");
    assert.equal(res1.rows[4].bahanKode, null);

    // 2. Format Templat Nota Sheet Cipaku 2 (angka "Rp 14.000", "10,5 kg", footer dilewati)
    const csvSheet = fs.readFileSync(
      path.join(ROOT, "prisma/fixtures/contoh-templat-sheet-cpk2.csv"),
      "utf8"
    );
    const res2 = parseCsvNota(csvSheet, {
      dapurKode: "CPK2",
      periodeKode: "2026-31",
      pemasokKode: "SUP-001",
    });
    assert.equal(res2.format, "TEMPLAT_SHEET");
    assert.equal(res2.errors.length, 0);
    assert.equal(res2.rows.length, 3, "Baris Transfer/Hormat kami/kosong harus dilewati");
    assert.equal(res2.rows[0].tglBelanja, "2026-12-16");
    assert.equal(res2.rows[0].qty, 25);
    assert.equal(res2.rows[0].satuan, "kg");
    assert.equal(res2.rows[0].hargaSatuan, 14000);
    assert.equal(res2.rows[0].total, 350000);
    assert.equal(res2.rows[1].qty, 10.5);
    assert.equal(res2.rows[1].hargaSatuan, 28500);
    assert.equal(res2.rows[1].total, 299250);
    assert.equal(res2.rows[2].total, 120000);

    // Kunci idempotensi deterministik: mengurai CSV yang sama 2x menghasilkan kunci identik
    const res2Again = parseCsvNota(csvSheet, {
      dapurKode: "CPK2",
      periodeKode: "2026-31",
      pemasokKode: "SUP-001",
    });
    assert.equal(res2.rows[0].idempotencyKey, res2Again.rows[0].idempotencyKey);
  });

  it("pemindaian statis Tahap 3: tanpa DELETE, buku KOP terpisah, bukti privat, tanpa kebocoran data", () => {
    const apiFiles = [
      "src/app/api/nota/route.ts",
      "src/app/api/nota/[id]/finalisasi/route.ts",
      "src/app/api/nota/[id]/koreksi/route.ts",
      "src/app/api/nota/[id]/bukti/route.ts",
      "src/app/api/nota/template-csv/route.ts",
      "src/app/api/nota/import-csv/route.ts",
    ];
    for (const rel of apiFiles) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!/export\s+async\s+function\s+DELETE\b/.test(src), `Endpoint DELETE dilarang di ${rel}`);
      assert.ok(src.includes("getSessionUser"), `Pemeriksaan sesi wajib ada di ${rel}`);
    }

    const buktiRoute = fs.readFileSync(path.join(ROOT, "src/app/api/nota/[id]/bukti/route.ts"), "utf8");
    assert.ok(buktiRoute.includes("private, no-store"), "Bukti harus memakai header Cache-Control privat");
    assert.ok(buktiRoute.includes("canAccessDapurSppg"), "Bukti wajib memeriksa kepemilikan dapur");

    const schemaSrc = fs.readFileSync(path.join(ROOT, "prisma/schema.prisma"), "utf8");
    const notaModelMatch = /model Nota \{[\s\S]*?\n\}/.exec(schemaSrc);
    assert.ok(notaModelMatch, "Model Nota wajib ada di schema.prisma");
    assert.ok(
      !/hargaBeli|margin/i.test(notaModelMatch[0]),
      "Model Nota dapur tidak boleh menyimpan harga beli atau margin Koperasi"
    );

    const allStage3Files = [
      ...apiFiles,
      "src/lib/nota.ts",
      "src/lib/nota-server.ts",
      "src/app/nota/page.tsx",
      "prisma/fixtures/contoh-nota-cpk2.csv",
      "prisma/fixtures/contoh-templat-sheet-cpk2.csv",
    ];
    for (const rel of allStage3Files) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!/08[0-9]{8,}/.test(content), `Nomor HP pribadi ditemukan di ${rel}`);
      assert.ok(
        !/drive\.google\.com\/drive\/folders\/[A-Za-z0-9_-]{10,}/.test(content),
        `ID Drive asli ditemukan di ${rel}`
      );
    }
  });
});
