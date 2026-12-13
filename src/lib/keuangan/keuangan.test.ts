import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  canAccessGizi,
  canAccessKeuangan,
  getDefaultLandingPath,
  toFinRole,
  verifyLegacyFinPassword,
} from "../auth";
import {
  bagiRupiah,
  butuhRencanaRealisasi,
  feeTransfer,
  nilaiLPDH,
  nomorBasti,
  nomorRelawan,
  terbilang,
} from "./constants";
import { bolehBukaBerkas } from "./berkas-akses";

test("RBAC 1-link: pemisahan akses Modul Gizi vs Keuangan & PIC_DAPUR menggantikan KEPALA_SPPG", () => {
  // Gizi-only
  assert.equal(canAccessGizi("AHLI_GIZI"), true);
  assert.equal(canAccessKeuangan("AHLI_GIZI"), false);
  assert.equal(getDefaultLandingPath("AHLI_GIZI"), "/");

  assert.equal(canAccessGizi("OPERATOR_DAPUR"), true);
  assert.equal(canAccessKeuangan("OPERATOR_DAPUR"), false);

  // Keuangan-only
  for (const r of ["YAYASAN", "AKUNTAN", "ASLAP", "ASISTEN_ADMIN"]) {
    assert.equal(canAccessGizi(r), false, `${r} must not access Gizi`);
    assert.equal(canAccessKeuangan(r), true, `${r} must access Keuangan`);
    assert.equal(getDefaultLandingPath(r), "/keuangan", `${r} must land on /keuangan`);
  }

  // Lintas modul: ADMIN_PUSAT, PIC_DAPUR, AUDITOR
  for (const r of ["ADMIN_PUSAT", "PIC_DAPUR", "AUDITOR"]) {
    assert.equal(canAccessGizi(r), true, `${r} can access Gizi`);
    assert.equal(canAccessKeuangan(r), true, `${r} can access Keuangan`);
  }

  assert.equal(toFinRole("PIC_DAPUR"), "pic");
  assert.equal(toFinRole("ADMIN_PUSAT"), "admin");
  assert.equal(toFinRole("AKUNTAN"), "akuntan");
  assert.equal(toFinRole("ASLAP"), "aslap");
  assert.equal(toFinRole("YAYASAN"), "yayasan");
  assert.equal(toFinRole("ASISTEN_ADMIN"), "asisten");
  assert.equal(toFinRole("AHLI_GIZI"), null);
});

test("Kompatibilitas hash password Apps Script h1$salt$sha256 (300 putaran)", () => {
  const salt = "garamUji123";
  const pw = "rahasiaMBG";
  const sBuf = Buffer.from(salt, "utf8");
  let d = crypto.createHash("sha256").update(Buffer.concat([sBuf, Buffer.from(pw, "utf8")])).digest();
  for (let i = 1; i < 300; i++) {
    d = crypto.createHash("sha256").update(Buffer.concat([d, sBuf])).digest();
  }
  const stored = `h1$${salt}$${d.toString("base64").replace(/\+/g, "-").replace(/\//g, "_")}`;

  assert.equal(verifyLegacyFinPassword(pw, stored), true);
  assert.equal(verifyLegacyFinPassword("salah", stored), false);
});

test("Kalkulasi inti Keuangan MBG: nilaiLPDH, bagiRupiah, feeTransfer, nomor kwitansi, terbilang", () => {
  assert.equal(nilaiLPDH({ riil: 90000, unriil: 100000 }), 100000);
  assert.equal(nilaiLPDH({ riil: 90000, unriil: 0 }), 90000);

  const split = bagiRupiah(15000000, [10, 3, 2]);
  assert.deepEqual(split, [10000000, 3000000, 2000000]);
  const oddSplit = bagiRupiah(100, [1, 1, 1]);
  assert.equal(oddSplit.reduce((a, b) => a + b, 0), 100);

  assert.equal(feeTransfer("BNI", "Bank Negara Indonesia (BNI)"), 0);
  assert.equal(feeTransfer("BRI", "Bank Negara Indonesia (BNI)"), 6500);
  assert.equal(feeTransfer("BRI", ""), 0);

  assert.equal(butuhRencanaRealisasi("Operasional", "Listrik"), true);
  assert.equal(butuhRencanaRealisasi("Operasional", "Gaji/honor relawan pekerja SPPG"), false);
  assert.equal(butuhRencanaRealisasi("Bahan Baku", "Semua Kategori"), false);

  assert.equal(nomorRelawan(1, "CPJ02", "2026-11-16"), "001/TTUR/SPPG-CPJ02/XI/2026");
  assert.equal(nomorBasti(5, "CPK02", "2026-12-01"), "05/BASTI/SPPG-CPK02/XII/2026");
  // Nomor di atas 99 tidak boleh terpotong menjadi dua digit (review kedua, constants.ts:404).
  assert.equal(nomorBasti(101, "CPK02", "2026-12-01"), "101/BASTI/SPPG-CPK02/XII/2026");
  assert.equal(terbilang(1250000), "Satu juta dua ratus lima puluh ribu rupiah");
});

test("berkas: URL tempelan tidak membuka berkas dapur lain", () => {
  const dasar = { peran: "akuntan", userId: "U-A", dapur: "D001", dapurArsipKwitansi: null };
  // Berkas tercatat milik D002; akuntan D001 menempelkan ID-nya di top-up dapurnya sendiri.
  assert.equal(bolehBukaBerkas({ ...dasar, asal: { userId: "U-B", dapurId: "D002" }, dapurRujukan: ["D001"] }), false);
  assert.equal(bolehBukaBerkas({ ...dasar, asal: { userId: "U-B", dapurId: "D001" }, dapurRujukan: [] }), true);
  assert.equal(bolehBukaBerkas({ ...dasar, asal: { userId: "U-A", dapurId: "" }, dapurRujukan: [] }), true);
  // Berkas lama tanpa catatan asal: rujukan ke dua dapur berbeda ditolak.
  assert.equal(bolehBukaBerkas({ ...dasar, asal: null, dapurRujukan: ["D001", "D002"] }), false);
  assert.equal(bolehBukaBerkas({ ...dasar, asal: null, dapurRujukan: ["D001", "D001"] }), true);
  // Arsip kwitansi buatan server menentukan pemilik.
  assert.equal(bolehBukaBerkas({ ...dasar, asal: null, dapurArsipKwitansi: "D002", dapurRujukan: ["D001"] }), false);
  assert.equal(bolehBukaBerkas({ ...dasar, peran: "aslap", asal: { userId: "U-B", dapurId: "D001" }, dapurRujukan: ["D001"] }), false);
  assert.equal(bolehBukaBerkas({ ...dasar, peran: "admin", dapur: null, asal: null, dapurRujukan: ["D002"] }), true);
  assert.equal(bolehBukaBerkas({ ...dasar, peran: "admin", dapur: null, asal: null, dapurRujukan: [] }), false);
});
