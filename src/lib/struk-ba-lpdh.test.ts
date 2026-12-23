import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { encodeReceiptESCPOS } from "./struk-escpos";
import {
  buildBeritaAcaraFromNotas,
  canApproveBeritaAcara,
  canGenerateBeritaAcara,
  computeBeritaAcaraVerificationCode,
  type NotaForBeritaAcara,
} from "./berita-acara";
import {
  buildLpdhFromNotas,
  canManageLpdh,
  generateLpdhWorkbookBuffer,
  type NotaForLpdh,
} from "./lpdh";

const ROOT = path.resolve(process.cwd());

describe("Tahap 4 — Struk ESC/POS, Berita Acara, & LPDH 14-Sheet", () => {
  it("menghasilkan byte ESC/POS valid (58mm & 80mm) lengkap dengan init, isi item, total, dan cut", () => {
    const payload = {
      noNota: "CPK2-20261216-SUP-005-01",
      tanggal: "2026-12-16",
      dapurKode: "CPK2",
      dapurNama: "SPPG Bandung Paseh Cipaku 2",
      pemasokNama: "SUP-005 - Toko Contoh",
      items: [
        { nama: "Sabun Cuci Piring", qty: 3, satuan: "botol", hargaSatuan: 18500, total: 55500 },
        { nama: "Masker Medis Box", qty: 2, satuan: "box", hargaSatuan: 35000, total: 70000 },
      ],
      total: 125500,
    };

    const bytes58 = encodeReceiptESCPOS(payload, {
      ukuranKertas: "58mm",
      namaToko: "SPPG CIPAKU 2",
      footer: "Terima kasih",
    });
    const bytes80 = encodeReceiptESCPOS(payload, {
      ukuranKertas: "80mm",
      namaToko: "SPPG CIPAKU 2",
      footer: "Terima kasih",
    });

    // Init ESC @
    assert.equal(bytes58[0], 0x1b);
    assert.equal(bytes58[1], 0x40);
    // Cut GS V 66 0 di akhir
    assert.deepEqual(Array.from(bytes58.slice(-4)), [0x1d, 0x56, 0x42, 0x00]);
    const text58 = Buffer.from(bytes58).toString("latin1");
    assert.ok(text58.includes("CPK2-20261216-SUP-005-01"));
    assert.ok(text58.includes("Sabun Cuci Piring"));
    assert.ok(text58.includes("125.500"));
    assert.ok(bytes80.byteLength > bytes58.byteLength);
  });

  it("menyusun Berita Acara deterministik dari Nota (termasuk koreksi negatif) & kode verifikasi SHA-256", () => {
    const notas: NotaForBeritaAcara[] = [
      {
        id: "n-1",
        noNota: "CPK2-20261215-SUP-002-01",
        tglBelanja: "2026-12-15",
        uraian: "Beras Premium Contoh",
        qty: 50,
        satuan: "kg",
        hargaSatuan: 14500,
        total: 725000,
        jenis: "RUTIN",
        status: "FINAL",
        isTelat: false,
        koreksiDariNoNota: null,
        alasanKoreksi: null,
        pemasok: { kode: "SUP-002", nama: "Pemasok Beras Contoh", pihakBerelasi: false },
        posBiaya: { kode: "BB", nama: "Bahan Baku", kelompokPos: "BB", lpdhSheet: "B_BahanBaku" },
      },
      {
        id: "n-2",
        noNota: "CPK2-20261215-SUP-002-01-K01",
        tglBelanja: "2026-12-15",
        uraian: "Beras Premium Contoh",
        qty: -5,
        satuan: "kg",
        hargaSatuan: 14500,
        total: -72500,
        jenis: "RUTIN",
        status: "KOREKSI",
        isTelat: false,
        koreksiDariNoNota: "CPK2-20261215-SUP-002-01",
        alasanKoreksi: "Susut timbang 5 kg",
        pemasok: { kode: "SUP-002", nama: "Pemasok Beras Contoh", pihakBerelasi: false },
        posBiaya: { kode: "BB", nama: "Bahan Baku", kelompokPos: "BB", lpdhSheet: "B_BahanBaku" },
      },
    ];

    const ba1 = buildBeritaAcaraFromNotas("CPK2", "2026-31", notas);
    const ba2 = buildBeritaAcaraFromNotas("CPK2", "2026-31", [...notas].reverse());

    assert.equal(ba1.totalNominal, 652500);
    assert.equal(ba1.jumlahNota, 2);
    assert.equal(ba1.jumlahFinal, 1);
    assert.equal(ba1.jumlahKoreksi, 1);
    assert.match(ba1.kodeVerifikasi, /^[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);
    assert.equal(ba1.kodeVerifikasi, ba2.kodeVerifikasi, "Kode verifikasi harus independen terhadap urutan input");

    // Jika nominal berubah sedikit saja, kode verifikasi wajib berubah
    const modifiedCode = computeBeritaAcaraVerificationCode("CPK2", "2026-31", [
      { ...notas[0], total: 725001 },
      notas[1],
    ]);
    assert.notEqual(modifiedCode, ba1.kodeVerifikasi);

    // RBAC BA & LPDH
    assert.equal(canGenerateBeritaAcara({ role: "AKUNTAN_SPPG" }), true);
    assert.equal(canGenerateBeritaAcara({ role: "AUDITOR" }), false);
    assert.equal(canApproveBeritaAcara({ role: "KEPALA_SPPG" }), true);
    assert.equal(canApproveBeritaAcara({ role: "AKUNTAN_SPPG" }), false);
    assert.equal(canManageLpdh({ role: "AKUNTAN_SPPG" }), true);
    assert.equal(canManageLpdh({ role: "PETUGAS_BELANJA" }), false);
  });

  it("menghitung LPDH dari Nota dan menghasilkan berkas Excel 14-sheet LPDH_SPPG.xlsx tanpa merusak rumus PPK", async () => {
    const notaList: NotaForLpdh[] = [
      {
        id: "n-bb-1",
        noNota: "CPK2-20261215-SUP-002-01",
        tglBelanja: "2026-12-15",
        uraian: "Beras Premium Contoh",
        qty: 50,
        satuan: "kg",
        hargaSatuan: 14500,
        total: 725000,
        jenis: "RUTIN",
        status: "FINAL",
        isTelat: false,
        pemasok: { kode: "SUP-002", nama: "Pemasok Contoh" },
        bahan: { kode: "BRS", kelompok: "beras" },
        posBiaya: {
          kode: "BB",
          nama: "Bahan Baku",
          kelompokPos: "BB",
          lpdhSheet: "B_BahanBaku",
          lpdhBaris: null,
        },
        buktiCount: 1,
      },
      {
        id: "n-gas-1",
        noNota: "CPK2-20261216-SUP-005-01",
        tglBelanja: "2026-12-16",
        uraian: "Gas LPG 12kg Contoh",
        qty: 4,
        satuan: "tabung",
        hargaSatuan: 215000,
        total: 860000,
        jenis: "RUTIN",
        status: "FINAL",
        isTelat: true,
        pemasok: { kode: "SUP-005", nama: "Agen Gas Contoh" },
        bahan: null,
        posBiaya: {
          kode: "OP-GAS",
          nama: "Gas",
          kelompokPos: "OP-GAS",
          lpdhSheet: "C_Operasional",
          lpdhBaris: 13,
        },
        buktiCount: 0,
      },
      {
        id: "n-rel-1",
        noNota: "CPK2-20261216-SUP-005-02",
        tglBelanja: "2026-12-16",
        uraian: "Insentif Relawan Dapur Contoh",
        qty: 10,
        satuan: "orang",
        hargaSatuan: 90000,
        total: 900000,
        jenis: "RUTIN",
        status: "FINAL",
        isTelat: false,
        pemasok: { kode: "SUP-005", nama: "Kas Operasional" },
        bahan: null,
        posBiaya: {
          kode: "SDM-REL",
          nama: "Insentif Relawan",
          kelompokPos: "SDM-REL",
          lpdhSheet: "C1_Relawan",
          lpdhBaris: null,
        },
        buktiCount: 1,
      },
    ];

    const report = buildLpdhFromNotas({
      dapurKode: "CPK2",
      dapurNama: "SPPG Bandung Paseh Cipaku 2",
      kodeBgn: "MZCVMZQO",
      periodeKode: "2026-31",
      tanggalMulai: "2026-12-07",
      tanggalSelesai: "2026-12-18",
      hariLayanan: 10,
      totalPmSps: 1000,
      notaList,
    });

    assert.equal(report.totalBahanBaku, 725000);
    assert.equal(report.totalOperasional, 860000);
    assert.equal(report.totalRelawan, 900000);
    assert.equal(report.totalBelanja, 2485000);
    assert.equal(report.paguOperasional, 30000000); // 3.000 x 1.000 x 10 hari
    assert.equal(report.jumlahNotaTelat, 1);

    const gasRow = report.operasionalRows.find((r) => r.baris === 13);
    assert.ok(gasRow);
    assert.equal(gasRow.total, 860000);

    // Uji generasi file Excel nyata dari template PPK 14-sheet
    const templatePath = path.join(ROOT, "public/templates/LPDH_SPPG.xlsx");
    const buf = await generateLpdhWorkbookBuffer(templatePath, report, "LPDH/CPK2/2026-31");
    assert.ok(buf.byteLength > 10_000, "Output Excel LPDH harus valid dan tidak kosong");

    const wbOut = new ExcelJS.Workbook();
    await wbOut.xlsx.load(buf as unknown as ArrayBuffer);
    assert.equal(wbOut.worksheets.length, 14, "Seluruh 14 sheet resmi PPK wajib utuh");

    const wsIdent = wbOut.getWorksheet("Identitas")!;
    assert.equal(wsIdent.getCell("B5").value, "LPDH/CPK2/2026-31");
    assert.equal(wsIdent.getCell("B6").value, "MZCVMZQO");

    const wsBb = wbOut.getWorksheet("B_BahanBaku")!;
    assert.equal(wsBb.getCell("D6").value, "Beras Premium Contoh");
    assert.equal(wsBb.getCell("F6").value, 50);
    assert.equal(wsBb.getCell("H6").value, 14500);
    assert.equal(wsBb.getCell("K6").value, "CPK2-20261215-SUP-002-01");

    const wsOps = wbOut.getWorksheet("C_Operasional")!;
    assert.equal(wsOps.getCell("G13").value, 860000);
    const totalOpsFormula = wsOps.getCell("H22").value as { formula?: string };
    assert.ok(totalOpsFormula?.formula?.includes("SUM"), "Rumus bawaan Excel PPK tidak boleh tertimpa");
  });

  it("pemindaian statis Tahap 4: tidak ada endpoint DELETE, seluruh API memeriksa sesi & scoping dapur", () => {
    const apiFiles = [
      "src/app/api/struk/route.ts",
      "src/app/api/berita-acara/route.ts",
      "src/app/api/berita-acara/[id]/setujui/route.ts",
      "src/app/api/lpdh/route.ts",
      "src/app/api/lpdh/excel/route.ts",
    ];
    for (const rel of apiFiles) {
      const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
      assert.ok(!/export\s+async\s+function\s+DELETE\b/.test(src), `DELETE dilarang di ${rel}`);
      assert.ok(src.includes("getSessionUser"), `Pemeriksaan sesi wajib ada di ${rel}`);
      assert.ok(
        src.includes("scopeSppgFilter") || src.includes("canAccessDapurSppg"),
        `Penyaringan dapur server-side wajib ada di ${rel}`
      );
      assert.ok(!/08[0-9]{8,}/.test(src), `Nomor HP pribadi ditemukan di ${rel}`);
    }
  });
});
