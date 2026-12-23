import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computeRingkasanDapur, formatRingkasanWhatsApp } from "./ringkasan";

const ROOT = path.resolve(process.cwd());

describe("Tahap 6 — Ringkasan Mingguan per Dapur (6 Indikator Kamus Data Bagian 11)", () => {
  it("menghitung seluruh 6 indikator dalam batas aman (0 tanda bahaya)", () => {
    const res = computeRingkasanDapur({
      dapurKode: "CPK2",
      dapurNama: "SPPG Bandung Paseh Cipaku 2",
      statusDapur: "AKTIF",
      pmSps: 1000,
      pmDiantarPerHari: [980, 1000, 995],
      hariLayanan: 10,
      totalBelanja: 25000000, // pagu = 3.000 x 1.000 x 10 = 30.000.000 -> 83.33%
      totalBahanBaku: 15000000,
      totalRelawan: 10000000, // 40% dari 25 jt (<= 55%)
      totalBelanjaTambahan: 600000, // 4% dari BB
      porsiTambahanPeriodeLaluPct: 5, // turun dari 5% ke 4% -> aman
      jumlahNota: 25,
      jumlahNotaTelat: 0,
      statusLpdh: "FINAL",
      tanggalSelesaiPeriode: "2026-12-18",
      tanggalEvaluasi: "2026-12-18",
    });

    assert.equal(res.selisihPmDiAtasSps, 0);
    assert.equal(res.bahayaPmDiAtasSps, false);
    assert.equal(res.paguAnggaran, 30000000);
    assert.equal(res.serapanAnggaranPct, 83.33);
    assert.equal(res.bahayaSerapanAnggaran, false);
    assert.equal(res.porsiRelawanPct, 40);
    assert.equal(res.bahayaPorsiRelawan, false);
    assert.equal(res.porsiTambahanPct, 4);
    assert.equal(res.bahayaBelanjaTambahanNaik, false);
    assert.equal(res.bahayaNotaTelat, false);
    assert.equal(res.bahayaStatusLpdh, false);
    assert.equal(res.jumlahTandaBahaya, 0);
  });

  it("menyalakan seluruh 6 tanda bahaya merah tepat saat melewati ambang batas kamus data", () => {
    const res = computeRingkasanDapur({
      dapurKode: "MKS",
      dapurNama: "SPPG Bandung Pacet Mekarsari 1",
      statusDapur: "AKTIF",
      pmSps: 1000,
      pmDiantarPerHari: [990, 1045], // +45 di atas SPS -> MERAH
      hariLayanan: 10,
      totalBelanja: 33000000, // 110% dari pagu 30 jt -> MERAH
      totalBahanBaku: 10000000,
      totalRelawan: 19800000, // 60% dari 33 jt (> 55%) -> MERAH
      totalBelanjaTambahan: 1200000, // 12% dari BB (naik dari 6%) -> MERAH
      porsiTambahanPeriodeLaluPct: 6,
      jumlahNota: 30,
      jumlahNotaTelat: 3, // > 0 -> MERAH
      statusLpdh: "BELUM", // belum FINAL di hari terakhir -> MERAH
      tanggalSelesaiPeriode: "2026-12-18",
      tanggalEvaluasi: "2026-12-18",
    });

    assert.equal(res.bahayaPmDiAtasSps, true);
    assert.equal(res.selisihPmDiAtasSps, 45);
    assert.equal(res.bahayaSerapanAnggaran, true);
    assert.equal(res.serapanAnggaranPct, 110);
    assert.equal(res.bahayaPorsiRelawan, true);
    assert.equal(res.porsiRelawanPct, 60);
    assert.equal(res.bahayaBelanjaTambahanNaik, true);
    assert.equal(res.bahayaNotaTelat, true);
    assert.equal(res.bahayaStatusLpdh, true);
    assert.equal(res.jumlahTandaBahaya, 6);
    assert.equal(res.daftarTandaBahaya.length, 6);

    const wa = formatRingkasanWhatsApp({
      periodeKode: "2026-31",
      rentangLabel: "2026-12-07 s.d. 2026-12-18",
      items: [res],
    });
    assert.ok(wa.text.includes("MKS"));
    assert.ok(wa.text.includes("110%"));
    assert.ok(wa.text.includes("🔴"));
    assert.ok(wa.waUrl.startsWith("https://wa.me/?text="));
  });

  it("pemindaian statis Tahap 6: API ringkasan menyaring dapur di server & bebas data sensitif", () => {
    const apiSrc = fs.readFileSync(path.join(ROOT, "src/app/api/ringkasan/route.ts"), "utf8");
    assert.ok(apiSrc.includes("getSessionUser"), "API ringkasan wajib memeriksa sesi");
    assert.ok(apiSrc.includes("scopeSppgFilter"), "API ringkasan wajib menyaring dapur di server");
    assert.ok(!/export\s+async\s+function\s+(POST|PATCH|PUT|DELETE)\b/.test(apiSrc));
  });
});
