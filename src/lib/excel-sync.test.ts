import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { autoMapHeaders, parseExcelDate, parseNumericCell, extractCellText } from "./excel-sync";

describe("Excel Sync Helpers", () => {
  it("memetakan otomatis header Excel Bahasa Indonesia ke field bahan pangan", () => {
    const headers = ["Kode TKPI", "Nama Bahan Makanan", "BDD (%)", "Kalori", "Protein (g)", "Lemak (g)", "KH", "Zat Besi"];
    const map = autoMapHeaders("foods", headers);
    assert.equal(map.code, "Kode TKPI");
    assert.equal(map.name, "Nama Bahan Makanan");
    assert.equal(map.bddPct, "BDD (%)");
    assert.equal(map.energi, "Kalori");
    assert.equal(map.protein, "Protein (g)");
    assert.equal(map.lemak, "Lemak (g)");
    assert.equal(map.karbohidrat, "KH");
    assert.equal(map.besi, "Zat Besi");
  });

  it("memetakan header rekap log dapur harian", () => {
    const headers = ["Tanggal", "Nama Dapur", "Jenjang", "Paket Menu", "Jumlah Porsi", "Energi (kkal)", "Protein (g)"];
    const map = autoMapHeaders("kitchen_logs", headers);
    assert.equal(map.logDate, "Tanggal");
    assert.equal(map.kitchenCodeOrName, "Nama Dapur");
    assert.equal(map.targetGroup, "Jenjang");
    assert.equal(map.menuTitle, "Paket Menu");
    assert.equal(map.portionsActual, "Jumlah Porsi");
    assert.equal(map.energi, "Energi (kkal)");
    assert.equal(map.protein, "Protein (g)");
  });

  it("memparsing format tanggal Indonesia (DD/MM/YYYY) dan ISO serta nilai rumus Excel", () => {
    assert.equal(parseExcelDate("09/12/2026"), "2026-12-09");
    assert.equal(parseExcelDate("2026-12-05"), "2026-12-05");
    assert.equal(parseNumericCell("645,5 kkal"), 645.5);
    assert.equal(extractCellText({ formula: "SUM(A1:A2)", result: 720 }), "720");
  });
});
