import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatIdDecimal,
  formatIdFullDate,
  formatWaNutritionDay,
  formatWaNutritionFromLogs,
  buildWhatsAppShareUrl,
} from "./whatsapp-format";

describe("WhatsApp Nutrition Report Formatter", () => {
  it("memformat angka desimal dengan koma Indonesia dan 1 angka di belakang koma", () => {
    assert.equal(formatIdDecimal(412.9), "412,9");
    assert.equal(formatIdDecimal(16), "16,0");
    assert.equal(formatIdDecimal(2.34), "2,3");
  });

  it("memformat tanggal ISO ke format hari & tanggal Indonesia", () => {
    assert.equal(formatIdFullDate("2026-12-11"), "Jumat, 11 Desember 2026");
  });

  it("menghasilkan pesan WA harian lengkap (Porsi Besar, Porsi Kecil, Porsi Balita) dengan urutan rapi", () => {
    const text = formatWaNutritionFromLogs([
      {
        logDate: "2026-12-11T00:00:00.000Z",
        menuTitle: "[Porsi Kecil - Balita] Nasi Ayam",
        targetGroup: { name: "Porsi Kecil" },
        snapEnergi: 475.7,
        snapProtein: 21,
        snapLemak: 17.7,
        snapKarbo: 60.3,
        snapSerat: 1.5,
      },
      {
        logDate: "2026-12-11T00:00:00.000Z",
        menuTitle: "[Porsi Kecil] Roti Ayam",
        targetGroup: { name: "Porsi Kecil" },
        snapEnergi: 346.7,
        snapProtein: 15.4,
        snapLemak: 14.7,
        snapKarbo: 37.5,
        snapSerat: 5.6,
      },
      {
        logDate: "2026-12-11T00:00:00.000Z",
        menuTitle: "[Porsi Besar] Nasi Ayam",
        targetGroup: { name: "Porsi Besar" },
        snapEnergi: 412.9,
        snapProtein: 16,
        snapLemak: 16.8,
        snapKarbo: 49.9,
        snapSerat: 2.3,
      },
    ]);

    const expected = [
      "Jumat, 11 Desember 2026",
      "",
      "Porsi Besar",
      "• Energi : 412,9 kkal",
      "• Protein : 16,0 g",
      "• Lemak : 16,8 g",
      "• KH : 49,9 g",
      "• Serat : 2,3 g",
      "",
      "Porsi Kecil",
      "• Energi : 346,7 kkal",
      "• Protein : 15,4 g",
      "• Lemak : 14,7 g",
      "• KH : 37,5 g",
      "• Serat : 5,6 g",
      "",
      "Porsi Balita",
      "• Energi : 475,7 kkal",
      "• Protein : 21,0 g",
      "• Lemak : 17,7 g",
      "• KH : 60,3 g",
      "• Serat : 1,5 g",
    ].join("\n");

    assert.equal(text, expected);
  });

  it("memisahkan beberapa hari dengan garis pemisah dan membangun URL wa.me", () => {
    const day1 = formatWaNutritionDay("2026-12-10", [
      { label: "Porsi Besar", order: 1, energi: 500, protein: 20, lemak: 15, karbohidrat: 65, serat: 4 },
    ]);
    assert.ok(day1.includes("Kamis, 10 Desember 2026"));

    const multi = formatWaNutritionFromLogs([
      {
        logDate: "2026-12-10",
        targetGroup: { name: "Porsi Besar" },
        snapEnergi: 500,
        snapProtein: 20,
        snapLemak: 15,
        snapKarbo: 65,
        snapSerat: 4,
      },
      {
        logDate: "2026-12-11",
        targetGroup: { name: "Porsi Besar" },
        snapEnergi: 520,
        snapProtein: 22,
        snapLemak: 16,
        snapKarbo: 68,
        snapSerat: 4.5,
      },
    ]);
    assert.ok(multi.includes("──────────"));
    assert.ok(buildWhatsAppShareUrl(day1).startsWith("https://wa.me/?text="));
  });
});
