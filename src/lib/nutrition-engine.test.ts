import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  calculateMenuNutrition,
  computeEffectiveGrams,
  evaluateAkgCompliance,
  type FoodNutrientSource,
  type TargetGroupRef,
} from "./nutrition-engine";

const TELUR_AYAM: FoodNutrientSource = {
  id: "food-telur",
  name: "Telur Ayam Ras, Segar",
  source: "TKPI",
  bddPct: 89,
  rawToCookedFactor: 1.0,
  energi: 154,
  protein: 12.4,
  lemak: 10.8,
  karbohidrat: 0.7,
  serat: 0,
  kalsium: 86,
  besi: 3.0,
  natrium: 142,
  zinc: 1.3,
  vitA: 61,
  vitC: 0,
};

const BERAS_PUTIH: FoodNutrientSource = {
  id: "food-beras",
  name: "Beras Putih Giling",
  source: "TKPI",
  bddPct: 100,
  rawToCookedFactor: 0.45,
  energi: 357,
  protein: 8.4,
  lemak: 1.7,
  karbohidrat: 77.1,
  serat: 0.2,
  kalsium: 147,
  besi: 1.8,
  natrium: 27,
  zinc: 0.5,
  vitA: 0,
  vitC: 0,
};

const TARGET_SD_4_6: TargetGroupRef = {
  code: "SD_4_6",
  name: "SD Kelas 4-6",
  akgEnergi: 2000,
  akgProtein: 55,
  akgLemak: 65,
  akgKarbo: 300,
  akgSerat: 28,
  akgKalsium: 1200,
  akgBesi: 8,
  akgNatrium: 1300,
  akgZinc: 8,
  akgVitA: 600,
  akgVitC: 50,
  morningPct: 25,
  lunchPct: 35,
  snackPct: 15,
};

describe("Nutrition Engine (TKPI / DKBM / AKG MBG)", () => {
  it("menghitung Berat Kotor dengan BDD secara akurat", () => {
    const res = computeEffectiveGrams({
      food: TELUR_AYAM,
      inputMode: "BERAT_KOTOR",
      quantity: 60,
    });
    assert.equal(res.effectiveGrams, 53.4);
    assert.match(res.formulaText, /BDD 89%/);
  });

  it("menghitung konversi Berat Matang ke Mentah menggunakan Fk", () => {
    const res = computeEffectiveGrams({
      food: BERAS_PUTIH,
      inputMode: "BERAT_MATANG",
      quantity: 150, // 150g nasi -> 67.5g beras
    });
    assert.equal(res.effectiveGrams, 67.5);
  });

  it("menghitung satuan URT beserta BDD", () => {
    const res = computeEffectiveGrams({
      food: TELUR_AYAM,
      inputMode: "URT",
      quantity: 1,
      urtUnitName: "butir",
      urtGramsPerUnit: 60,
    });
    assert.equal(res.effectiveGrams, 53.4);
  });

  it("menghitung serapan minyak untuk metode goreng", () => {
    const calc = calculateMenuNutrition({
      ingredients: [
        {
          food: TELUR_AYAM,
          inputMode: "BERAT_BERSIH",
          quantity: 100,
        },
      ],
      recipeOilAbsorptionPct: 10, // 10g minyak = +88.4 kkal, +10g lemak
    });

    assert.equal(calc.items[0].oilAbsorptionGrams, 10);
    assert.equal(calc.perPortion.energi, 242.4); // 154 + 88.4
    assert.equal(calc.perPortion.lemak, 20.8); // 10.8 + 10
  });

  it("melakukan scaling porsi kecil/besar & mengevaluasi kepatuhan AKG makan siang", () => {
    const calc = calculateMenuNutrition({
      ingredients: [
        { food: BERAS_PUTIH, inputMode: "BERAT_BERSIH", quantity: 120 }, // ~428.4 kkal
        { food: TELUR_AYAM, inputMode: "BERAT_BERSIH", quantity: 100 }, // ~154 kkal
      ],
      yieldPortions: 1,
      portionMultiplier: 1.0,
      recipeOilAbsorptionPct: 10,
      targetGroup: TARGET_SD_4_6,
      mealTime: "MAKAN_SIANG", // target energi 35% * 2000 = 700 kkal, protein 35% * 55 = 19.3g
    });

    assert.ok(calc.akgComparison);
    assert.equal(calc.akgComparison.targets.energi, 700);
    assert.equal(calc.akgComparison.targets.protein, 19.3);
    assert.ok(calc.perPortion.energi > 650);
    assert.equal(calc.akgComparison.complianceStatus, "MEMENUHI");
  });

  it("mendeteksi status KURANG saat energi & protein jauh di bawah target", () => {
    const cmp = evaluateAkgCompliance(
      {
        energi: 300,
        protein: 8,
        lemak: 10,
        karbohidrat: 45,
        serat: 2,
        kalsium: 50,
        besi: 1,
        natrium: 200,
        zinc: 1,
        vitA: 50,
        vitC: 5,
      },
      TARGET_SD_4_6,
      "MAKAN_SIANG"
    );
    assert.equal(cmp.complianceStatus, "KURANG");
    assert.ok(cmp.warnings.length >= 2);
  });

  it("tidak menambahkan serapan minyak pada buah segar dan nasi putih dalam paket menu", () => {
    const calc = calculateMenuNutrition({
      ingredients: [
        {
          food: {
            id: "food-semangka",
            name: "Semangka, Segar",
            category: "BUAH",
            source: "TKPI",
            bddPct: 100,
            rawToCookedFactor: 1.0,
            energi: 28, protein: 0.5, lemak: 0.2, karbohidrat: 6.9, serat: 0.4,
            kalsium: 7, besi: 0.2, natrium: 7, zinc: 0.1, vitA: 59, vitC: 6,
          },
          inputMode: "BERAT_BERSIH",
          quantity: 100,
        },
        {
          food: {
            id: "food-nasi",
            name: "Nasi Putih (Masak)",
            category: "SEREALIA",
            source: "TKPI",
            bddPct: 100,
            rawToCookedFactor: 1.0,
            energi: 180, protein: 3.0, lemak: 0.3, karbohidrat: 39.8, serat: 0.2,
            kalsium: 25, besi: 0.4, natrium: 1, zinc: 0.6, vitA: 0, vitC: 0,
          },
          inputMode: "BERAT_BERSIH",
          quantity: 150,
        },
      ],
      recipeOilAbsorptionPct: 10,
    });

    assert.equal(calc.items[0].oilAbsorptionGrams, 0);
    assert.equal(calc.items[1].oilAbsorptionGrams, 0);
  });
});
