import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  inferDateFromSheetAndTitle,
  isDailyMenuTab,
  isMenuPeriodSpreadsheet,
  parseKitchenMenuSheet,
  parseNum,
  type FoodCandidate,
} from "./drive-menu-parser";

const MOCK_FOODS: FoodCandidate[] = [
  {
    id: "f-beras", code: "TKPI-A001", name: "Beras Putih Giling, Mentah", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.45, energi: 357, protein: 8.4, lemak: 1.7, karbohidrat: 77.1, serat: 0.2,
    kalsium: 147, besi: 1.8, natrium: 27, zinc: 0.5, vitA: 0, vitC: 0,
  },
  {
    id: "f-ayam", code: "TKPI-E002", name: "Daging Ayam Ras, Bertulang (Potong)", category: "HEWANI_DAGING", source: "TKPI",
    bddPct: 58, rawToCookedFactor: 1.35, energi: 298, protein: 18.2, lemak: 25, karbohidrat: 0, serat: 0,
    kalsium: 14, besi: 1.5, natrium: 109, zinc: 1.8, vitA: 245, vitC: 0,
  },
  {
    id: "f-tahu", code: "TKPI-C002", name: "Tahu Putih, Mentah", category: "KACANG", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.1, energi: 80, protein: 10.9, lemak: 4.7, karbohidrat: 0.8, serat: 0.1,
    kalsium: 223, besi: 3.4, natrium: 2, zinc: 0.8, vitA: 0, vitC: 0,
  },
  {
    id: "f-minyak", code: "TKPI-J001", name: "Minyak Kelapa Sawit", category: "MINYAK_LEMAK", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 884, protein: 0, lemak: 100, karbohidrat: 0, serat: 0,
    kalsium: 0, besi: 0, natrium: 0, zinc: 0, vitA: 0, vitC: 0,
  },
];

describe("Drive Kitchen Menu Parser", () => {
  it("mengenali tab harian vs tab template/db/PA/PO/SISA", () => {
    assert.equal(isDailyMenuTab("7"), true);
    assert.equal(isDailyMenuTab("01"), true);
    assert.equal(isDailyMenuTab("KS 2 Mar (senin)"), true);
    assert.equal(isDailyMenuTab("14 Desember 2026"), true);
    assert.equal(isDailyMenuTab("db"), false);
    assert.equal(isDailyMenuTab("Template"), false);
    assert.equal(isDailyMenuTab("KB3 6-7"), false);
    assert.equal(isDailyMenuTab("K3B 2-4 (Senin)"), false);
    assert.equal(isDailyMenuTab("PO"), false);
    assert.equal(isDailyMenuTab("SISA"), false);
    assert.equal(isDailyMenuTab("keringan"), false);
    assert.equal(isDailyMenuTab("PA"), false);
  });

  it("membedakan spreadsheet periode menu vs plastik/simulasi/template kosong", () => {
    assert.equal(isMenuPeriodSpreadsheet("Periode 1 (1-10 Oktober 2025)"), true);
    assert.equal(isMenuPeriodSpreadsheet("Template Baru (Cipaku 2- 5 Oktober-16 oktober2026)"), true);
    assert.equal(isMenuPeriodSpreadsheet("MENU 23 Nov-4 Des"), true);
    assert.equal(isMenuPeriodSpreadsheet("Plastik Menu 2-14 Maret"), false);
    assert.equal(isMenuPeriodSpreadsheet("REKAPAN PLASTIK 26- 7 Mar"), false);
    assert.equal(isMenuPeriodSpreadsheet("Menu Simulasi"), false);
    assert.equal(isMenuPeriodSpreadsheet("Template Baru (Mekarsari - Tanggal)"), false);
    assert.equal(isMenuPeriodSpreadsheet("Template Generate akun"), false);
    assert.equal(isMenuPeriodSpreadsheet("Salinan MENU 8-20 Juni"), false);
  });

  it("memparsing angka format Indonesia dan internasional dengan akurat", () => {
    assert.equal(parseNum("1.229"), 1229);
    assert.equal(parseNum("1,465"), 1465);
    assert.equal(parseNum("92,8"), 92.8);
    assert.equal(parseNum("66.0"), 66);
    assert.equal(parseNum("Rp15.000"), 15000);
    assert.equal(parseNum("#N/A"), 0);
  });

  it("menyimpulkan tanggal YYYY-MM-DD dari nama tab dan judul spreadsheet lintas bulan", () => {
    assert.equal(inferDateFromSheetAndTitle("14 Desember 2026", "Salinan (Cipaku 2- 14 Desember 2026)"), "2026-12-14");
    assert.equal(inferDateFromSheetAndTitle("7", "Periode 33 (7 - 18 Des 2026) br"), "2026-12-07");
    assert.equal(inferDateFromSheetAndTitle("01", "Periode 1 (1-10 Oktober 2025)"), "2025-10-01");
    assert.equal(inferDateFromSheetAndTitle("KS 2 Mar (senin)", "MENU 23- 7 Mar"), "2026-03-02");
    assert.equal(inferDateFromSheetAndTitle("23", "MENU 23 Nov-4 Des"), "2026-11-23");
    assert.equal(inferDateFromSheetAndTitle("4", "MENU 23 Nov-4 Des"), "2026-12-04");
  });

  it("memparsing format asli spreadsheet dapur (Porsi Besar/Kecil, pcs->gram, serapan minyak & filter alergi)", () => {
    const sampleRows: string[][] = [
      ["", "", "", "TANGGAL :"],
      ["", "", "", "Jenis Porsi", "Anak Sekolah", "Balita, Busui dan Bumil", "Uji Organoleptik", "Jumlah Porsi", "Harga 1 Porsi", "Maksimal", "Kebutuhan"],
      ["", "", "", "KECIL", "871", "278", "5", "1,154", "8,000", "9,232,000", "10,046,700"],
      ["", "", "", "BESAR", "1,298", "162", "5", "1,465", "10,000", "14,650,000", "13,985,800"],
      [],
      [],
      [],
      ["No", "Menu", "Kategori", "Bahan", "Porsi Besar", "", "Porsi Kecil", "", "Satuan"],
      ["", "", "", "", "Prediksi", "Safety stock", "Prediksi", "Safety stock"],
      ["1", "Nasi Putih", "Karbo", "Beras Premium", "66.0", "69.3", "55.7", "58.5", "gram"],
      ["2", "Ayam Kecap", "Protein", "Ayam Potong", "97.7", "102.6", "93.0", "97.7", "gram"],
      ["3", "Tahu Goreng", "Protein", "Tahu Putih", "1.0", "1.0", "1.0", "1.0", "pcs"],
      ["4", "", "Bumbu", "Minyak Kuncimas", "28.0", "29.4", "17.0", "17.9", "ml"],
      ["5", "", "Rempah", "Daun Salam", "0.4", "0.4", "0.3", "0.3", "gram"],
      ["6", "ALERGI NASI", "", "", "0", "0", "0", "0", ""],
      ["7", "", "Karbo", "Kentang Frozen", "0.6", "0.6", "0", "0", "gram"],
    ];

    const res = parseKitchenMenuSheet({
      sheetName: "7",
      spreadsheetTitle: "Periode 33 (7 - 18 Des 2026) br",
      rows: sampleRows,
      foods: MOCK_FOODS,
    });

    assert.equal(res.inferredDate, "2026-12-07");
    assert.equal(res.porsiBesar.totalPorsi, 1465);
    assert.equal(res.porsiKecil.totalPorsi, 1154);
    assert.equal(res.ingredients.length, 4); // Beras, Ayam Potong, Tahu (pcs->50g), Minyak (25% serapan)
    assert.equal(res.ingredients[0].matchedFoodId, "f-beras");
    assert.equal(res.ingredients[1].suggestedInputMode, "BERAT_KOTOR"); // Ayam potong BDD 58%
    assert.equal(res.ingredients[2].gramsBesar, 50); // 1 pcs Tahu -> 50g
    assert.equal(res.ingredients[3].gramsBesar, 7); // 28ml * 25% = 7g serapan minyak
  });

  it("memparsing format spreadsheet lama 2025 tanpa kolom Uji Organoleptik", () => {
    const oldRows: string[][] = [
      ["", "", "", "TANGGAL :", "", "Rabu, 1 Oktober 2025"],
      ["", "", "", "Jenis Porsi", "Anak Sekolah", "Balita, Busui dan Bumil", "Jumlah Porsi", "Harga 1 Porsi", "Total Anggaran"],
      ["", "", "", "KECIL", "646", "86", "643", "8.000", "5.144.000"],
      ["", "", "", "BESAR", "1.229", "51", "1.178", "10.000", "11.780.000"],
      [],
      ["No", "Menu", "Kategori", "Bahan", "Porsi Besar", "", "Porsi Kecil", "", "Satuan"],
      ["", "", "", "", "Prediksi", "Safety stock (5%)", "Prediksi", "Safety stock (5%)"],
      ["1", "Nasi", "Karbo", "Beras", "75", "79", "60", "63", "gram"],
      ["2", "Ayam ketumbar", "Protein", "Ayam Potong", "90", "95", "70", "74", "gram"],
    ];
    const res = parseKitchenMenuSheet({
      sheetName: "01",
      spreadsheetTitle: "Periode 1 (1-10 Oktober 2025)",
      rows: oldRows,
      foods: MOCK_FOODS,
    });
    assert.equal(res.inferredDate, "2025-10-01");
    assert.equal(res.porsiKecil.totalPorsi, 643);
    assert.equal(res.porsiBesar.totalPorsi, 1178);
    assert.equal(res.ingredients.length, 2);
  });
});
