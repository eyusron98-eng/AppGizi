import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  extractBaseNoFaktur,
  findForbiddenKoperasiFields,
  koperasiFakturPayloadSchema,
  reconcileKoperasiBulanan,
  verifyKoperasiBridgeToken,
} from "./koperasi-bridge";

const ROOT = path.resolve(process.cwd());

describe("Tahap 5a — Penghubung Faktur Koperasi ISS & Rekonsiliasi Bulanan", () => {
  it("memverifikasi KOPERASI_BRIDGE_TOKEN secara timing-safe dan menolak token kosong/pendek/salah", () => {
    const validToken = "contoh-token-bridge-koperasi-min-24-karakter-aman";
    assert.equal(verifyKoperasiBridgeToken(`Bearer ${validToken}`, { KOPERASI_BRIDGE_TOKEN: validToken }), true);
    assert.equal(verifyKoperasiBridgeToken(`Bearer salah-token`, { KOPERASI_BRIDGE_TOKEN: validToken }), false);
    assert.equal(verifyKoperasiBridgeToken(null, { KOPERASI_BRIDGE_TOKEN: validToken }), false);
    assert.equal(verifyKoperasiBridgeToken(`Bearer ${validToken}`, {}), false);
    assert.equal(verifyKoperasiBridgeToken("Bearer pendek", { KOPERASI_BRIDGE_TOKEN: "pendek" }), false);
  });

  it("menolak keras payload yang mengandung harga_beli atau margin koperasi (firewall KOP -> YYS)", () => {
    const safePayload = {
      noFaktur: "KOP-20261215-CPK2-001",
      dapurKode: "CPK2",
      periodeKode: "2026-31",
      tglBelanja: "2026-12-15",
      items: [{ uraian: "Beras Premium", bahanKode: "BRS", qty: 50, satuan: "kg", hargaJual: 14500 }],
    };
    assert.deepEqual(findForbiddenKoperasiFields(safePayload), []);
    assert.equal(koperasiFakturPayloadSchema.safeParse(safePayload).success, true);

    const leakedPayload = {
      ...safePayload,
      items: [
        { uraian: "Beras Premium", qty: 50, satuan: "kg", hargaJual: 14500, harga_beli: 12000, margin: 2500 },
      ],
    };
    const found = findForbiddenKoperasiFields(leakedPayload);
    assert.ok(found.some((f) => f.includes("harga_beli")));
    assert.ok(found.some((f) => f.includes("margin")));
  });

  it("menjalankan rekonsiliasi bulanan faktur Koperasi vs nota dapur dan mendeteksi semua jenis selisih", () => {
    assert.equal(extractBaseNoFaktur("KOP-20261215-CPK2-001-01"), "KOP-20261215-CPK2-001");
    assert.equal(extractBaseNoFaktur("KOP-20261215-CPK2-001-02-K01"), "KOP-20261215-CPK2-001");

    const hasil = reconcileKoperasiBulanan(
      [
        { noFaktur: "KOP-001", dapurKode: "CPK2", tanggal: "2026-12-15", totalHargaJual: 1000000 },
        { noFaktur: "KOP-002", dapurKode: "CPK2", tanggal: "2026-12-16", totalHargaJual: 500000 },
        { noFaktur: "KOP-003", dapurKode: "MKS", tanggal: "2026-12-16", totalHargaJual: 300000 },
        { noFaktur: "KOP-004", dapurKode: "CPK2", tanggal: "2026-12-17", totalHargaJual: 400000 },
      ],
      [
        // KOP-001: 2 item FINAL = 1.000.000 -> COCOK
        { noNota: "KOP-001-01", dapurKode: "CPK2", tglBelanja: "2026-12-15", total: 600000, status: "FINAL" },
        { noNota: "KOP-001-02", dapurKode: "CPK2", tglBelanja: "2026-12-15", total: 400000, status: "FINAL" },
        // KOP-002: Dapur terima kurang (450.000) -> SELISIH_NOMINAL (+50.000)
        { noNota: "KOP-002", dapurKode: "CPK2", tglBelanja: "2026-12-16", total: 450000, status: "FINAL" },
        // KOP-003: tidak ada di dapur -> HANYA_DI_KOPERASI
        // KOP-004: masih DRAF belum dikonfirmasi dapur -> BELUM_KONFIRMASI_DAPUR
        { noNota: "KOP-004", dapurKode: "CPK2", tglBelanja: "2026-12-17", total: 400000, status: "DRAF" },
      ]
    );

    assert.equal(hasil.totalFakturKoperasi, 2200000);
    assert.equal(hasil.totalNotaDapurFinal, 1450000);
    assert.equal(hasil.totalNotaDapurDraf, 400000);
    assert.equal(hasil.selisihTotal, 750000);
    assert.equal(hasil.jumlahCocok, 1);
    assert.equal(hasil.jumlahSelisih, 3);

    const byNo = new Map(hasil.items.map((i) => [i.noFaktur, i]));
    assert.equal(byNo.get("KOP-001")?.status, "COCOK");
    assert.equal(byNo.get("KOP-002")?.status, "SELISIH_NOMINAL");
    assert.equal(byNo.get("KOP-002")?.selisih, 50000);
    assert.equal(byNo.get("KOP-003")?.status, "HANYA_DI_KOPERASI");
    assert.equal(byNo.get("KOP-004")?.status, "BELUM_KONFIRMASI_DAPUR");
  });

  it("pemindaian statis Tahap 5a: endpoint bridge hanya membuat DRAF dan tidak ada hardcoded token", () => {
    const draftRoute = fs.readFileSync(
      path.join(ROOT, "src/app/api/integrasi/koperasi/nota-draf/route.ts"),
      "utf8"
    );
    assert.ok(draftRoute.includes('status: "DRAF"'), "Bridge Koperasi wajib memaksa status DRAF");
    assert.ok(draftRoute.includes("findForbiddenKoperasiFields"), "Bridge wajib memeriksa firewall harga_beli");
    assert.ok(!/export\s+async\s+function\s+(DELETE|PATCH|PUT)\b/.test(draftRoute));

    const envEx = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
    assert.ok(envEx.includes("KOPERASI_BRIDGE_TOKEN=\n") || envEx.endsWith("KOPERASI_BRIDGE_TOKEN="));
  });
});
