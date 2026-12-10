import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classifySeasoning,
  computeSubGroupGramsKecil,
  inferDateFromSheetAndTitle,
  isDailyMenuTab,
  isMenuPeriodSpreadsheet,
  matchSheetIngredientToFood,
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
    id: "f-ayam-tanpa-tulang", code: "TKPI19-E001", name: "Daging Ayam Ras, Tanpa Tulang (Ayam Giling / Fillet)", category: "HEWANI_DAGING", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.25, energi: 150, protein: 22.5, lemak: 6, karbohidrat: 0, serat: 0,
    kalsium: 13, besi: 1.2, natrium: 74, zinc: 1.1, vitA: 18, vitC: 0,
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

  it("memetakan Ayam Giling ke Daging Ayam Ras Tanpa Tulang (BDD 100%) dan memisahkan bumbu wajib (Minyak & Tepung) vs opsional", () => {
    const m = matchSheetIngredientToFood("Ayam Giling", "gram", 60, 45, MOCK_FOODS);
    assert.equal(m.matched?.id, "f-ayam-tanpa-tulang");
    assert.equal(m.suggestedInputMode, "BERAT_BERSIH");

    assert.deepEqual(classifySeasoning("Bumbu", "Minyak Kuncimas"), { isSeasoning: false, isMandatorySeasoning: true });
    assert.deepEqual(classifySeasoning("Bumbu", "Tepung Maizena"), { isSeasoning: false, isMandatorySeasoning: true });
    assert.deepEqual(classifySeasoning("Bumbu", "Bawang Putih"), { isSeasoning: true, isMandatorySeasoning: false });
    assert.deepEqual(classifySeasoning("Bumbu", "Garam"), { isSeasoning: true, isMandatorySeasoning: false });
  });

  it("menghitung ulang gramasi Khusus Balita & Khusus SD dari total kebutuhan sheet (kasus Mekarsari 11 Des)", () => {
    // Beras total kecil 5.9 kg untuk 278 Balita -> 5900 / 278 = 21.2g per balita
    const berasBalita = computeSubGroupGramsKecil({
      gramsKecilDefault: 5.1,
      totalKecilSheet: 5.9,
      satuanRaw: "gram",
      unitGramsUsed: 1,
      subGroupPortions: 278,
      totalKecilPortions: 1110,
    });
    assert.equal(berasBalita, 21.2);

    // Roti Burger total kecil 825.4 pcs untuk 827 SD -> ~1 pcs * 55g = 54.9g per anak SD
    const rotiSd = computeSubGroupGramsKecil({
      gramsKecilDefault: 38.5,
      totalKecilSheet: 825.4,
      satuanRaw: "pcs",
      unitGramsUsed: 55,
      subGroupPortions: 827,
      totalKecilPortions: 1110,
    });
    assert.equal(rotiSd, 54.9);
  });

  it("memparsing format asli spreadsheet dapur (Porsi Besar/Kecil, pcs->gram, serapan minyak & tag alergi)", () => {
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
    const regular = res.ingredients.filter((x) => x.allocationTag !== "KHUSUS_ALERGI");
    const allergy = res.ingredients.filter((x) => x.allocationTag === "KHUSUS_ALERGI");
    assert.equal(regular.length, 4); // Beras, Ayam Potong, Tahu (pcs->50g), Minyak (25% serapan)
    assert.equal(allergy.length, 1); // Kentang Frozen ditandai KHUSUS_ALERGI
    assert.equal(regular[0].matchedFoodId, "f-beras");
    assert.equal(regular[0].gramsBesar, 69.3); // pakai Safety stock (69.3), bukan Prediksi (66.0)
    assert.equal(regular[0].gramsKecil, 58.5); // pakai Safety stock (58.5), bukan Prediksi (55.7)
    assert.equal(regular[1].suggestedInputMode, "BERAT_KOTOR"); // Ayam potong BDD 58%
    assert.equal(regular[1].gramsBesar, 102.6); // Safety stock Ayam Potong
    assert.equal(regular[2].gramsBesar, 50); // 1 pcs Tahu -> 50g
    assert.equal(regular[3].gramsBesar, 7.4); // Safety stock 29.4ml * 25% = 7.4g serapan minyak
    assert.equal(regular[3].isMandatorySeasoning, true);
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
    assert.equal(res.ingredients[0].gramsBesar, 79); // Safety stock
    assert.equal(res.ingredients[0].gramsKecil, 63); // Safety stock
  });
});
