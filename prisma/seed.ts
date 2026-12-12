import { PrismaClient, FoodCategory, FoodSource, ComponentType, CookingMethod, WeightInputMode, MealTime, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import type { FoodNutrientSource, TargetGroupRef } from "../src/lib/nutrition-engine";

const prisma = new PrismaClient();

interface SeedFood {
  code: string;
  name: string;
  category: FoodCategory;
  source: FoodSource;
  sourceYear?: number;
  bddPct: number;
  rawToCookedFactor: number;
  energi: number;
  protein: number;
  lemak: number;
  karbohidrat: number;
  serat: number;
  kalsium: number;
  fosfor: number;
  besi: number;
  natrium: number;
  kalium: number;
  zinc: number;
  vitA: number;
  vitB1?: number;
  vitB2?: number;
  vitB3?: number;
  vitC: number;
  notes?: string;
  urts: { unitName: string; gramsPerUnit: number }[];
}

// Standar Gizi 1x Makan MBG sesuai Juknis BGN (Permenkes 28/2019):
// Cukup 2 kategori utama dapur SPPG: Porsi Besar (30–35% AKG) & Porsi Kecil (20–25% AKG)
const TARGET_GROUPS = [
  {
    code: "PORSI_BESAR",
    name: "Porsi Besar",
    ageRange: "Juknis BGN 30–35% AKG",
    portionScale: 1.0,
    sortOrder: 1,
    akgEnergi: 1950, akgProtein: 53, akgLemak: 65, akgKarbo: 290, akgSerat: 28,
    akgKalsium: 1200, akgBesi: 8, akgNatrium: 1300, akgZinc: 8, akgVitA: 600, akgVitC: 50,
    bgnMinPct: 30, bgnMaxPct: 35,
    morningPct: 30, lunchPct: 32.5, snackPct: 15,
  },
  {
    code: "PORSI_KECIL",
    name: "Porsi Kecil",
    ageRange: "Juknis BGN 20–25% AKG",
    portionScale: 0.80,
    sortOrder: 2,
    akgEnergi: 1650, akgProtein: 40, akgLemak: 55, akgKarbo: 250, akgSerat: 23,
    akgKalsium: 1000, akgBesi: 10, akgNatrium: 1000, akgZinc: 5, akgVitA: 500, akgVitC: 45,
    bgnMinPct: 20, bgnMaxPct: 25,
    morningPct: 20, lunchPct: 22.5, snackPct: 15,
  },
];

// Dataset kurasi TKPI Kemenkes (2017/2020), DKBM, & Produk Kemasan ING umum dapur SPPG
const FOOD_ITEMS: SeedFood[] = [
  // SEREALIA & UMBI
  {
    code: "TKPI-A001", name: "Beras Putih Giling, Mentah", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.45, energi: 357, protein: 8.4, lemak: 1.7, karbohidrat: 77.1, serat: 0.2,
    kalsium: 147, fosfor: 81, besi: 1.8, natrium: 27, kalium: 71, zinc: 0.5, vitA: 0, vitB1: 0.2, vitC: 0,
    notes: "TKPI Kemenkes — Konversi nasi ke beras Fk = 0.45",
    urts: [{ unitName: "gelas belimbing (mentah)", gramsPerUnit: 180 }, { unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-A002", name: "Nasi Putih (Masak)", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 180, protein: 3.0, lemak: 0.3, karbohidrat: 39.8, serat: 0.2,
    kalsium: 25, fosfor: 27, besi: 0.4, natrium: 1, kalium: 38, zinc: 0.6, vitA: 0, vitB1: 0.05, vitC: 0,
    notes: "TKPI Kemenkes — Nasi putih siap saji",
    urts: [{ unitName: "centong sedang", gramsPerUnit: 100 }, { unitName: "porsi sedang", gramsPerUnit: 150 }],
  },
  {
    code: "TKPI-A003", name: "Beras Merah Giling, Mentah", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.44, energi: 352, protein: 7.3, lemak: 0.9, karbohidrat: 76.2, serat: 3.4,
    kalsium: 15, fosfor: 257, besi: 4.2, natrium: 10, kalium: 202, zinc: 1.9, vitA: 0, vitB1: 0.34, vitC: 0,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-A004", name: "Jagung Kuning Pipil, Segar", category: "SEREALIA", source: "TKPI",
    bddPct: 90, rawToCookedFactor: 0.95, energi: 140, protein: 4.7, lemak: 1.3, karbohidrat: 33.1, serat: 2.8,
    kalsium: 6, fosfor: 118, besi: 1.1, natrium: 15, kalium: 270, zinc: 0.5, vitA: 117, vitC: 8,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }, { unitName: "buah sedang", gramsPerUnit: 120 }],
  },
  {
    code: "TKPI-A005", name: "Mie Kuning Basah", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.85, energi: 88, protein: 0.6, lemak: 3.3, karbohidrat: 14.0, serat: 0.6,
    kalsium: 14, fosfor: 13, besi: 0.8, natrium: 210, kalium: 42, zinc: 0.3, vitA: 0, vitC: 0,
    urts: [{ unitName: "mangkok sedang", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-A006", name: "Bihun Kering", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.35, energi: 348, protein: 4.7, lemak: 0.1, karbohidrat: 82.1, serat: 1.2,
    kalsium: 6, fosfor: 35, besi: 1.8, natrium: 12, kalium: 25, zinc: 0.4, vitA: 0, vitC: 0,
    urts: [{ unitName: "genggam kering", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-A007", name: "Roti Tawar Putih", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 248, protein: 8.0, lemak: 1.2, karbohidrat: 50.0, serat: 2.4,
    kalsium: 10, fosfor: 95, besi: 1.5, natrium: 420, kalium: 91, zinc: 0.7, vitA: 0, vitC: 0,
    urts: [{ unitName: "lembar", gramsPerUnit: 35 }],
  },
  {
    code: "TKPI-B001", name: "Kentang, Segar", category: "UMBI", source: "TKPI",
    bddPct: 85, rawToCookedFactor: 0.95, energi: 62, protein: 2.1, lemak: 0.2, karbohidrat: 13.5, serat: 1.8,
    kalsium: 63, fosfor: 58, besi: 0.7, natrium: 7, kalium: 396, zinc: 0.3, vitA: 0, vitC: 21,
    urts: [{ unitName: "buah sedang", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-B002", name: "Ubi Jalar Kuning, Segar", category: "UMBI", source: "TKPI",
    bddPct: 85, rawToCookedFactor: 0.92, energi: 119, protein: 0.5, lemak: 0.4, karbohidrat: 25.1, serat: 3.0,
    kalsium: 30, fosfor: 40, besi: 0.4, natrium: 24, kalium: 337, zinc: 0.3, vitA: 710, vitC: 20,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-B003", name: "Singkong Putih, Segar", category: "UMBI", source: "TKPI",
    bddPct: 85, rawToCookedFactor: 0.95, energi: 154, protein: 1.0, lemak: 0.3, karbohidrat: 36.8, serat: 1.8,
    kalsium: 77, fosfor: 24, besi: 1.1, natrium: 2, kalium: 394, zinc: 0.3, vitA: 0, vitC: 31,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 100 }],
  },

  // LAUK HEWANI (DAGING, IKAN, TELUR)
  {
    code: "TKPI-E001", name: "Daging Ayam Ras, Segar (Tanpa Tulang)", category: "HEWANI_DAGING", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.35, energi: 298, protein: 18.2, lemak: 25.0, karbohidrat: 0, serat: 0,
    kalsium: 14, fosfor: 200, besi: 1.5, natrium: 109, kalium: 385, zinc: 1.8, vitA: 245, vitC: 0,
    notes: "TKPI — Bagian daging tanpa tulang (fillet paha/campur)",
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }, { unitName: "potong besar", gramsPerUnit: 75 }],
  },
  {
    code: "TKPI-E002", name: "Daging Ayam Ras, Bertulang (Potong)", category: "HEWANI_DAGING", source: "TKPI",
    bddPct: 58, rawToCookedFactor: 1.35, energi: 298, protein: 18.2, lemak: 25.0, karbohidrat: 0, serat: 0,
    kalsium: 14, fosfor: 200, besi: 1.5, natrium: 109, kalium: 385, zinc: 1.8, vitA: 245, vitC: 0,
    notes: "TKPI — BDD 58% karena tulang",
    urts: [{ unitName: "potong sedang (dengan tulang)", gramsPerUnit: 85 }],
  },
  {
    code: "TKPI-E003", name: "Dada Ayam Fillet (Tanpa Kulit)", category: "HEWANI_DAGING", source: "DKBM",
    bddPct: 100, rawToCookedFactor: 1.30, energi: 165, protein: 31.0, lemak: 3.6, karbohidrat: 0, serat: 0,
    kalsium: 15, fosfor: 228, besi: 1.0, natrium: 74, kalium: 256, zinc: 1.0, vitA: 21, vitC: 0,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-E004", name: "Hati Ayam, Segar", category: "HEWANI_DAGING", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.35, energi: 261, protein: 27.4, lemak: 16.1, karbohidrat: 1.6, serat: 0,
    kalsium: 118, fosfor: 372, besi: 15.8, natrium: 71, kalium: 230, zinc: 3.1, vitA: 3296, vitC: 18,
    notes: "Sumber Zat Besi (Fe) dan Vitamin A sangat tinggi",
    urts: [{ unitName: "buah sedang", gramsPerUnit: 40 }],
  },
  {
    code: "TKPI-E005", name: "Daging Sapi, Segar (Has Dalam)", category: "HEWANI_DAGING", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.40, energi: 201, protein: 18.8, lemak: 14.0, karbohidrat: 0, serat: 0,
    kalsium: 11, fosfor: 170, besi: 2.8, natrium: 105, kalium: 378, zinc: 4.5, vitA: 9, vitC: 0,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-E006", name: "Bakso Daging Sapi", category: "HEWANI_DAGING", source: "DKBM",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 202, protein: 13.4, lemak: 10.2, karbohidrat: 14.0, serat: 0,
    kalsium: 22, fosfor: 110, besi: 1.8, natrium: 480, kalium: 190, zinc: 2.1, vitA: 0, vitC: 0,
    urts: [{ unitName: "butir sedang", gramsPerUnit: 20 }],
  },
  {
    code: "TKPI-F001", name: "Telur Ayam Ras, Segar", category: "HEWANI_TELUR", source: "TKPI",
    bddPct: 89, rawToCookedFactor: 1.0, energi: 154, protein: 12.4, lemak: 10.8, karbohidrat: 0.7, serat: 0,
    kalsium: 86, fosfor: 258, besi: 3.0, natrium: 142, kalium: 118, zinc: 1.3, vitA: 61, vitC: 0,
    notes: "TKPI — BDD 89% (termasuk cangkang untuk berat kotor)",
    urts: [{ unitName: "butir sedang", gramsPerUnit: 55 }, { unitName: "butir besar", gramsPerUnit: 65 }],
  },
  {
    code: "TKPI-F002", name: "Telur Puyuh, Segar", category: "HEWANI_TELUR", source: "TKPI",
    bddPct: 89, rawToCookedFactor: 1.0, energi: 116, protein: 10.7, lemak: 7.0, karbohidrat: 1.6, serat: 0,
    kalsium: 65, fosfor: 212, besi: 3.5, natrium: 141, kalium: 132, zinc: 1.5, vitA: 156, vitC: 0,
    urts: [{ unitName: "butir", gramsPerUnit: 11 }],
  },
  {
    code: "TKPI-G001", name: "Ikan Kembung, Segar", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 80, rawToCookedFactor: 1.30, energi: 125, protein: 21.3, lemak: 3.4, karbohidrat: 2.2, serat: 0,
    kalsium: 136, fosfor: 69, besi: 0.8, natrium: 214, kalium: 245, zinc: 1.1, vitA: 30, vitC: 0,
    notes: "Kaya Omega-3 dan protein tinggi",
    urts: [{ unitName: "ekor sedang", gramsPerUnit: 75 }, { unitName: "potong", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-G002", name: "Ikan Lele, Segar", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 80, rawToCookedFactor: 1.35, energi: 105, protein: 16.4, lemak: 3.9, karbohidrat: 0, serat: 0,
    kalsium: 20, fosfor: 180, besi: 1.2, natrium: 65, kalium: 290, zinc: 1.0, vitA: 15, vitC: 0,
    urts: [{ unitName: "ekor sedang", gramsPerUnit: 80 }],
  },
  {
    code: "TKPI-G003", name: "Ikan Tongkol, Segar", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 80, rawToCookedFactor: 1.30, energi: 100, protein: 13.7, lemak: 1.5, karbohidrat: 8.0, serat: 0,
    kalsium: 92, fosfor: 606, besi: 1.7, natrium: 120, kalium: 227, zinc: 0.9, vitA: 18, vitC: 0,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-G004", name: "Ikan Patin, Fillet Segar", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.25, energi: 132, protein: 17.0, lemak: 6.6, karbohidrat: 1.1, serat: 0,
    kalsium: 31, fosfor: 173, besi: 1.6, natrium: 77, kalium: 346, zinc: 0.8, vitA: 20, vitC: 0,
    urts: [{ unitName: "potong fillet", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-G005", name: "Ikan Teri Nasi, Kering", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 144, protein: 32.5, lemak: 0.6, karbohidrat: 0.2, serat: 0,
    kalsium: 1000, fosfor: 1000, besi: 3.9, natrium: 580, kalium: 240, zinc: 2.5, vitA: 42, vitC: 0,
    notes: "Sumber kalsium & protein sangat tinggi",
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-G006", name: "Udang Segar (Tanpa Kulit)", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 68, rawToCookedFactor: 1.35, energi: 91, protein: 21.0, lemak: 0.2, karbohidrat: 0.1, serat: 0,
    kalsium: 136, fosfor: 170, besi: 8.0, natrium: 178, kalium: 220, zinc: 1.3, vitA: 60, vitC: 0,
    urts: [{ unitName: "ekor sedang", gramsPerUnit: 15 }],
  },

  // LAUK NABATI (KACANG & OLAHAN)
  {
    code: "TKPI-C001", name: "Tempe Kedelai Murni, Mentah", category: "KACANG", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.15, energi: 201, protein: 20.8, lemak: 8.8, karbohidrat: 13.5, serat: 1.4,
    kalsium: 155, fosfor: 326, besi: 4.0, natrium: 9, kalium: 234, zinc: 1.7, vitA: 0, vitC: 0,
    notes: "TKPI — Sumber protein nabati & serat andalan MBG",
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }, { unitName: "potong kecil", gramsPerUnit: 25 }],
  },
  {
    code: "TKPI-C002", name: "Tahu Putih, Mentah", category: "KACANG", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.10, energi: 80, protein: 10.9, lemak: 4.7, karbohidrat: 0.8, serat: 0.1,
    kalsium: 223, fosfor: 183, besi: 3.4, natrium: 2, kalium: 50, zinc: 0.8, vitA: 0, vitC: 0,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }, { unitName: "buah besar", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-C003", name: "Kacang Hijau, Kering", category: "KACANG", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.35, energi: 323, protein: 22.9, lemak: 1.5, karbohidrat: 56.8, serat: 7.5,
    kalsium: 223, fosfor: 319, besi: 7.5, natrium: 42, kalium: 815, zinc: 2.7, vitA: 157, vitC: 10,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-C004", name: "Kacang Merah, Kering", category: "KACANG", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.40, energi: 314, protein: 22.1, lemak: 1.1, karbohidrat: 56.2, serat: 15.2,
    kalsium: 502, fosfor: 429, besi: 10.3, natrium: 15, kalium: 1151, zinc: 2.8, vitA: 0, vitC: 0,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-C005", name: "Kacang Tanah Kupas", category: "KACANG", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 525, protein: 27.9, lemak: 42.7, karbohidrat: 17.4, serat: 8.0,
    kalsium: 316, fosfor: 456, besi: 5.7, natrium: 24, kalium: 421, zinc: 3.3, vitA: 0, vitC: 0,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },

  // SAYURAN
  {
    code: "TKPI-D001", name: "Bayam Hijau, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 71, rawToCookedFactor: 1.20, energi: 16, protein: 0.9, lemak: 0.4, karbohidrat: 2.9, serat: 0.7,
    kalsium: 166, fosfor: 76, besi: 3.5, natrium: 16, kalium: 456, zinc: 0.4, vitA: 450, vitC: 41,
    notes: "TKPI — BDD 71%",
    urts: [{ unitName: "mangkok sayur", gramsPerUnit: 50 }, { unitName: "ikat kecil", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-D002", name: "Wortel, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 80, rawToCookedFactor: 1.10, energi: 36, protein: 1.0, lemak: 0.6, karbohidrat: 7.9, serat: 1.0,
    kalsium: 45, fosfor: 74, besi: 1.0, natrium: 70, kalium: 245, zinc: 0.3, vitA: 835, vitC: 18,
    urts: [{ unitName: "buah sedang", gramsPerUnit: 60 }, { unitName: "sdm potong", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-D003", name: "Buncis, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 90, rawToCookedFactor: 1.10, energi: 34, protein: 2.4, lemak: 0.3, karbohidrat: 7.2, serat: 1.9,
    kalsium: 101, fosfor: 42, besi: 0.7, natrium: 8, kalium: 250, zinc: 0.3, vitA: 63, vitC: 11,
    urts: [{ unitName: "mangkok kecil", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D004", name: "Brokoli, Segar", category: "SAYUR", source: "DKBM",
    bddPct: 75, rawToCookedFactor: 1.10, energi: 34, protein: 2.8, lemak: 0.4, karbohidrat: 6.6, serat: 2.6,
    kalsium: 47, fosfor: 66, besi: 0.7, natrium: 33, kalium: 316, zinc: 0.4, vitA: 31, vitC: 89,
    urts: [{ unitName: "mangkok kecil", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D005", name: "Kangkung, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 60, rawToCookedFactor: 1.25, energi: 28, protein: 3.4, lemak: 0.7, karbohidrat: 3.9, serat: 2.0,
    kalsium: 67, fosfor: 54, besi: 2.3, natrium: 65, kalium: 250, zinc: 0.4, vitA: 554, vitC: 17,
    urts: [{ unitName: "mangkok sayur", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D006", name: "Sawi Hijau / Caisim, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 87, rawToCookedFactor: 1.20, energi: 28, protein: 2.3, lemak: 0.3, karbohidrat: 4.0, serat: 2.5,
    kalsium: 220, fosfor: 38, besi: 2.9, natrium: 16, kalium: 202, zinc: 0.4, vitA: 580, vitC: 102,
    urts: [{ unitName: "mangkok sayur", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D007", name: "Kubis / Kol Putih, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 75, rawToCookedFactor: 1.15, energi: 51, protein: 2.5, lemak: 1.1, karbohidrat: 8.0, serat: 3.4,
    kalsium: 100, fosfor: 50, besi: 3.4, natrium: 18, kalium: 170, zinc: 0.2, vitA: 10, vitC: 50,
    urts: [{ unitName: "mangkok kecil", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D008", name: "Kacang Panjang, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 75, rawToCookedFactor: 1.10, energi: 31, protein: 2.3, lemak: 0.1, karbohidrat: 5.3, serat: 2.7,
    kalsium: 60, fosfor: 64, besi: 0.6, natrium: 30, kalium: 240, zinc: 0.4, vitA: 50, vitC: 46,
    urts: [{ unitName: "mangkok kecil", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D009", name: "Labu Siam, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 83, rawToCookedFactor: 1.05, energi: 30, protein: 0.6, lemak: 0.1, karbohidrat: 6.7, serat: 6.2,
    kalsium: 14, fosfor: 25, besi: 0.5, natrium: 2, kalium: 167, zinc: 0.7, vitA: 5, vitC: 18,
    urts: [{ unitName: "mangkok kecil", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D010", name: "Tauge Kacang Hijau, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.10, energi: 34, protein: 3.7, lemak: 1.2, karbohidrat: 4.3, serat: 1.8,
    kalsium: 50, fosfor: 248, besi: 0.8, natrium: 7, kalium: 149, zinc: 0.4, vitA: 2, vitC: 46,
    urts: [{ unitName: "genggam", gramsPerUnit: 40 }],
  },
  {
    code: "TKPI-D011", name: "Tomat Merah, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 95, rawToCookedFactor: 1.0, energi: 24, protein: 1.3, lemak: 0.5, karbohidrat: 4.7, serat: 1.5,
    kalsium: 8, fosfor: 77, besi: 0.6, natrium: 10, kalium: 164, zinc: 0.2, vitA: 150, vitC: 34,
    urts: [{ unitName: "buah sedang", gramsPerUnit: 50 }],
  },
  {
    code: "TKPI-D012", name: "Daun Kelor, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 65, rawToCookedFactor: 1.20, energi: 92, protein: 5.1, lemak: 1.6, karbohidrat: 14.3, serat: 8.2,
    kalsium: 1077, fosfor: 76, besi: 6.0, natrium: 61, kalium: 298, zinc: 0.6, vitA: 378, vitC: 22,
    notes: "Pangan lokal superfood pencegah stunting",
    urts: [{ unitName: "mangkok", gramsPerUnit: 40 }],
  },

  // BUAH-BUAHAN
  {
    code: "TKPI-H001", name: "Pisang Ambon, Segar", category: "BUAH", source: "TKPI",
    bddPct: 75, rawToCookedFactor: 1.0, energi: 108, protein: 1.0, lemak: 0.8, karbohidrat: 24.3, serat: 1.9,
    kalsium: 20, fosfor: 30, besi: 0.2, natrium: 10, kalium: 358, zinc: 0.2, vitA: 15, vitC: 9,
    notes: "TKPI — BDD 75% (kulit pisang tidak dimakan)",
    urts: [{ unitName: "buah sedang", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-H002", name: "Jeruk Manis, Segar", category: "BUAH", source: "TKPI",
    bddPct: 72, rawToCookedFactor: 1.0, energi: 45, protein: 0.9, lemak: 0.2, karbohidrat: 11.2, serat: 1.4,
    kalsium: 33, fosfor: 23, besi: 0.4, natrium: 4, kalium: 472, zinc: 0.2, vitA: 19, vitC: 49,
    urts: [{ unitName: "buah sedang", gramsPerUnit: 110 }],
  },
  {
    code: "TKPI-H003", name: "Pepaya, Segar", category: "BUAH", source: "TKPI",
    bddPct: 75, rawToCookedFactor: 1.0, energi: 46, protein: 0.5, lemak: 0.1, karbohidrat: 12.2, serat: 1.6,
    kalsium: 23, fosfor: 12, besi: 1.7, natrium: 4, kalium: 221, zinc: 0.3, vitA: 135, vitC: 78,
    urts: [{ unitName: "potong sedang", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-H004", name: "Semangka, Segar", category: "BUAH", source: "TKPI",
    bddPct: 46, rawToCookedFactor: 1.0, energi: 28, protein: 0.5, lemak: 0.2, karbohidrat: 6.9, serat: 0.4,
    kalsium: 7, fosfor: 12, besi: 0.2, natrium: 7, kalium: 93, zinc: 0.1, vitA: 59, vitC: 6,
    urts: [{ unitName: "potong sedang (bersih)", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-H005", name: "Melon, Segar", category: "BUAH", source: "TKPI",
    bddPct: 58, rawToCookedFactor: 1.0, energi: 37, protein: 0.6, lemak: 0.4, karbohidrat: 7.8, serat: 1.0,
    kalsium: 12, fosfor: 14, besi: 0.4, natrium: 27, kalium: 167, zinc: 0.2, vitA: 169, vitC: 37,
    urts: [{ unitName: "potong sedang (bersih)", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI-H006", name: "Apel Malang, Segar", category: "BUAH", source: "TKPI",
    bddPct: 88, rawToCookedFactor: 1.0, energi: 58, protein: 0.3, lemak: 0.4, karbohidrat: 14.9, serat: 2.6,
    kalsium: 6, fosfor: 10, besi: 0.3, natrium: 2, kalium: 130, zinc: 0.1, vitA: 9, vitC: 5,
    urts: [{ unitName: "buah kecil", gramsPerUnit: 85 }],
  },
  {
    code: "TKPI-H007", name: "Jambu Biji Merah, Segar", category: "BUAH", source: "TKPI",
    bddPct: 82, rawToCookedFactor: 1.0, energi: 49, protein: 0.9, lemak: 0.3, karbohidrat: 12.2, serat: 5.6,
    kalsium: 14, fosfor: 28, besi: 1.1, natrium: 10, kalium: 52, zinc: 0.2, vitA: 25, vitC: 87,
    urts: [{ unitName: "buah sedang", gramsPerUnit: 100 }],
  },

  // SUSU & PRODUK KEMASAN (ING)
  {
    code: "ING-S001", name: "Susu UHT Full Cream Plain (Kemasan)", category: "SUSU", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 64, protein: 3.2, lemak: 3.5, karbohidrat: 4.8, serat: 0,
    kalsium: 120, fosfor: 95, besi: 0.1, natrium: 44, kalium: 150, zinc: 0.4, vitA: 46, vitC: 1,
    notes: "Label ING Kemasan — 1 kotak 125ml = 80 kkal, 4g protein, 150mg kalsium",
    urts: [{ unitName: "kotak 125 ml", gramsPerUnit: 125 }, { unitName: "kotak 200 ml", gramsPerUnit: 200 }],
  },
  {
    code: "ING-S002", name: "Susu Kedelai Plain (Kemasan)", category: "KEMASAN_ING", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 48, protein: 3.0, lemak: 1.8, karbohidrat: 5.0, serat: 0.5,
    kalsium: 100, fosfor: 49, besi: 0.6, natrium: 35, kalium: 118, zinc: 0.3, vitA: 10, vitC: 0,
    notes: "Alternatif susu untuk anak intoleransi laktosa",
    urts: [{ unitName: "kotak 125 ml", gramsPerUnit: 125 }, { unitName: "kotak 200 ml", gramsPerUnit: 200 }],
  },

  // MINYAK, SANTAN & BUMBU
  {
    code: "TKPI-J001", name: "Minyak Kelapa Sawit", category: "MINYAK_LEMAK", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 884, protein: 0, lemak: 100.0, karbohidrat: 0, serat: 0,
    kalsium: 0, fosfor: 0, besi: 0, natrium: 0, kalium: 0, zinc: 0, vitA: 0, vitC: 0,
    urts: [{ unitName: "sdm", gramsPerUnit: 10 }, { unitName: "sdt", gramsPerUnit: 5 }],
  },
  {
    code: "TKPI-J002", name: "Santan Kelapa Kental", category: "MINYAK_LEMAK", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 324, protein: 4.2, lemak: 34.3, karbohidrat: 5.6, serat: 2.2,
    kalsium: 14, fosfor: 45, besi: 1.9, natrium: 15, kalium: 263, zinc: 0.7, vitA: 0, vitC: 2,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI-K001", name: "Kecap Manis", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 71, protein: 5.7, lemak: 1.3, karbohidrat: 9.0, serat: 0,
    kalsium: 123, fosfor: 96, besi: 5.7, natrium: 1200, kalium: 190, zinc: 0.4, vitA: 0, vitC: 0,
    urts: [{ unitName: "sdm", gramsPerUnit: 15 }, { unitName: "sdt", gramsPerUnit: 5 }],
  },
  {
    code: "TKPI-K002", name: "Gula Pasir", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 394, protein: 0, lemak: 0, karbohidrat: 94.0, serat: 0,
    kalsium: 5, fosfor: 1, besi: 0.1, natrium: 1, kalium: 4, zinc: 0, vitA: 0, vitC: 0,
    urts: [{ unitName: "sdm", gramsPerUnit: 12 }, { unitName: "sdt", gramsPerUnit: 4 }],
  },
  {
    code: "TKPI-K003", name: "Garam Dapur Beriodium", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 0, protein: 0, lemak: 0, karbohidrat: 0, serat: 0,
    kalsium: 24, fosfor: 0, besi: 0.3, natrium: 38758, kalium: 8, zinc: 0, vitA: 0, vitC: 0,
    urts: [{ unitName: "sdt", gramsPerUnit: 5 }, { unitName: "sejumput (1g)", gramsPerUnit: 1 }],
  },
  {
    code: "TKPI-K004", name: "Bawang Merah, Segar", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 90, rawToCookedFactor: 1.0, energi: 46, protein: 1.5, lemak: 0.3, karbohidrat: 9.2, serat: 1.7,
    kalsium: 36, fosfor: 40, besi: 0.8, natrium: 7, kalium: 178, zinc: 0.2, vitA: 0, vitC: 2,
    urts: [{ unitName: "siung", gramsPerUnit: 8 }],
  },
  {
    code: "TKPI-K005", name: "Bawang Putih, Segar", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 88, rawToCookedFactor: 1.0, energi: 112, protein: 4.5, lemak: 0.2, karbohidrat: 23.1, serat: 2.1,
    kalsium: 42, fosfor: 134, besi: 1.0, natrium: 17, kalium: 401, zinc: 1.2, vitA: 0, vitC: 15,
    urts: [{ unitName: "siung", gramsPerUnit: 5 }],
  },
  // TAMBAHAN DARI TAB `db` DAPUR ASLI (Cipaku 2, Cipeujeuh 2, Mekarsari, Sukamukti)
  {
    code: "TKPI-D013", name: "Mentimun / Timun, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 70, rawToCookedFactor: 1.0, energi: 12, protein: 0.6, lemak: 0.2, karbohidrat: 2.4, serat: 0.5,
    kalsium: 29, fosfor: 21, besi: 0.8, natrium: 2, kalium: 147, zinc: 0.2, vitA: 0, vitC: 8, urts: [],
  },
  {
    code: "TKPI-D014", name: "Bunga Kol / Kembang Kol, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 57, rawToCookedFactor: 1.1, energi: 25, protein: 2.4, lemak: 0.2, karbohidrat: 4.9, serat: 2.0,
    kalsium: 22, fosfor: 44, besi: 1.1, natrium: 30, kalium: 299, zinc: 0.3, vitA: 10, vitC: 69, urts: [],
  },
  {
    code: "TKPI-D015", name: "Sawi Putih / Petsai, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 79, rawToCookedFactor: 1.2, energi: 15, protein: 1.0, lemak: 0.1, karbohidrat: 2.4, serat: 1.2,
    kalsium: 56, fosfor: 29, besi: 1.1, natrium: 12, kalium: 238, zinc: 0.2, vitA: 30, vitC: 27, urts: [],
  },
  {
    code: "TKPI-D016", name: "Pakcoy / Sawi Sendok, Segar", category: "SAYUR", source: "DKBM",
    bddPct: 85, rawToCookedFactor: 1.2, energi: 13, protein: 1.5, lemak: 0.2, karbohidrat: 2.2, serat: 1.0,
    kalsium: 105, fosfor: 37, besi: 0.8, natrium: 65, kalium: 252, zinc: 0.2, vitA: 223, vitC: 45, urts: [],
  },
  {
    code: "TKPI-D017", name: "Oyong / Gambas, Segar", category: "SAYUR", source: "TKPI",
    bddPct: 85, rawToCookedFactor: 1.1, energi: 19, protein: 0.8, lemak: 0.2, karbohidrat: 4.1, serat: 1.3,
    kalsium: 19, fosfor: 33, besi: 0.9, natrium: 23, kalium: 139, zinc: 0.2, vitA: 25, vitC: 8, urts: [],
  },
  {
    code: "TKPI-C006", name: "Edamame / Kedelai Muda Frozen", category: "KACANG", source: "DKBM",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 121, protein: 11.9, lemak: 5.2, karbohidrat: 8.9, serat: 5.2,
    kalsium: 63, fosfor: 169, besi: 2.3, natrium: 6, kalium: 436, zinc: 1.4, vitA: 15, vitC: 6, urts: [],
  },
  {
    code: "TKPI-G007", name: "Ikan Nila, Fillet / Bersih", category: "HEWANI_IKAN", source: "TKPI",
    bddPct: 80, rawToCookedFactor: 1.3, energi: 96, protein: 20.1, lemak: 1.7, karbohidrat: 0, serat: 0,
    kalsium: 14, fosfor: 170, besi: 0.6, natrium: 52, kalium: 302, zinc: 0.4, vitA: 10, vitC: 0, urts: [],
  },
  {
    code: "TKPI-H008", name: "Kelengkeng, Segar", category: "BUAH", source: "TKPI",
    bddPct: 60, rawToCookedFactor: 1.0, energi: 79, protein: 1.4, lemak: 0.5, karbohidrat: 18.1, serat: 1.1,
    kalsium: 23, fosfor: 21, besi: 0.4, natrium: 4, kalium: 266, zinc: 0.1, vitA: 0, vitC: 84, urts: [],
  },
  {
    code: "TKPI-H009", name: "Anggur, Segar", category: "BUAH", source: "TKPI",
    bddPct: 95, rawToCookedFactor: 1.0, energi: 69, protein: 0.7, lemak: 0.2, karbohidrat: 18.1, serat: 0.9,
    kalsium: 10, fosfor: 20, besi: 0.4, natrium: 2, kalium: 191, zinc: 0.1, vitA: 3, vitC: 3, urts: [],
  },
  {
    code: "TKPI-H010", name: "Buah Naga Merah, Segar", category: "BUAH", source: "TKPI",
    bddPct: 67, rawToCookedFactor: 1.0, energi: 71, protein: 1.7, lemak: 3.1, karbohidrat: 9.1, serat: 3.2,
    kalsium: 13, fosfor: 14, besi: 0.4, natrium: 10, kalium: 128, zinc: 0.4, vitA: 0, vitC: 9, urts: [],
  },
  {
    code: "TKPI-H011", name: "Pear Century, Segar", category: "BUAH", source: "DKBM",
    bddPct: 90, rawToCookedFactor: 1.0, energi: 57, protein: 0.4, lemak: 0.1, karbohidrat: 15.2, serat: 3.1,
    kalsium: 9, fosfor: 12, besi: 0.2, natrium: 1, kalium: 116, zinc: 0.1, vitA: 1, vitC: 4, urts: [],
  },
  {
    code: "TKPI-H012", name: "Mangga Harumanis, Segar", category: "BUAH", source: "TKPI",
    bddPct: 65, rawToCookedFactor: 1.0, energi: 46, protein: 0.4, lemak: 0.2, karbohidrat: 11.9, serat: 1.6,
    kalsium: 15, fosfor: 9, besi: 0.2, natrium: 4, kalium: 156, zinc: 0.1, vitA: 108, vitC: 6, urts: [],
  },
  {
    code: "TKPI-H013", name: "Salak, Segar", category: "BUAH", source: "TKPI",
    bddPct: 50, rawToCookedFactor: 1.0, energi: 77, protein: 0.4, lemak: 0, karbohidrat: 20.9, serat: 0.3,
    kalsium: 28, fosfor: 18, besi: 4.2, natrium: 0, kalium: 113, zinc: 0.1, vitA: 0, vitC: 2, urts: [],
  },
  {
    code: "TKPI-A008", name: "Makaroni / Pasta Kering", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.42, energi: 353, protein: 8.7, lemak: 0.4, karbohidrat: 78.7, serat: 1.8,
    kalsium: 20, fosfor: 80, besi: 0.3, natrium: 5, kalium: 162, zinc: 1.1, vitA: 0, vitC: 0, urts: [],
  },
  {
    code: "TKPI-A009", name: "Mie Soun / Sohun Kering", category: "SEREALIA", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 0.35, energi: 363, protein: 4.7, lemak: 0.1, karbohidrat: 85.9, serat: 0.5,
    kalsium: 5, fosfor: 20, besi: 1.0, natrium: 10, kalium: 20, zinc: 0.4, vitA: 0, vitC: 0, urts: [],
  },
  {
    code: "TKPI-B004", name: "Ubi Jalar Ungu, Segar", category: "UMBI", source: "TKPI",
    bddPct: 85, rawToCookedFactor: 0.92, energi: 112, protein: 0.4, lemak: 0.3, karbohidrat: 26.8, serat: 2.8,
    kalsium: 30, fosfor: 40, besi: 0.7, natrium: 22, kalium: 337, zinc: 0.3, vitA: 20, vitC: 22, urts: [],
  },
  {
    code: "TKPI-J003", name: "Margarin (Blue Band / Curah)", category: "MINYAK_LEMAK", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 720, protein: 0.6, lemak: 81.0, karbohidrat: 0.4, serat: 0,
    kalsium: 20, fosfor: 16, besi: 0, natrium: 780, kalium: 20, zinc: 0, vitA: 600, vitC: 0, urts: [],
  },
  {
    code: "TKPI-K006", name: "Saos BBQ (Kemasan)", category: "GULA_BUMBU", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 150, protein: 1.5, lemak: 0.5, karbohidrat: 35.0, serat: 0.5,
    kalsium: 15, fosfor: 15, besi: 0.4, natrium: 1100, kalium: 180, zinc: 0.1, vitA: 10, vitC: 2, urts: [],
  },
  {
    code: "TKPI-K007", name: "Saos Tomat (Delmonte / Kemasan)", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 110, protein: 2.0, lemak: 0.4, karbohidrat: 24.5, serat: 0.8,
    kalsium: 12, fosfor: 18, besi: 0.8, natrium: 980, kalium: 280, zinc: 0.2, vitA: 85, vitC: 11, urts: [],
  },
  {
    code: "TKPI-K008", name: "Saos Tiram (Kemasan)", category: "GULA_BUMBU", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 68, protein: 1.8, lemak: 0.2, karbohidrat: 14.5, serat: 0,
    kalsium: 15, fosfor: 20, besi: 0.3, natrium: 2650, kalium: 80, zinc: 0.2, vitA: 0, vitC: 0, urts: [],
  },
  {
    code: "TKPI-K009", name: "Saos Sambal (Kemasan)", category: "GULA_BUMBU", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 105, protein: 1.2, lemak: 0.4, karbohidrat: 24.0, serat: 0.8,
    kalsium: 12, fosfor: 16, besi: 0.5, natrium: 1350, kalium: 160, zinc: 0.1, vitA: 40, vitC: 8, urts: [],
  },
  {
    code: "TKPI-K010", name: "Gula Merah / Gula Jawa", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 368, protein: 0, lemak: 0, karbohidrat: 92.0, serat: 0,
    kalsium: 75, fosfor: 35, besi: 3.0, natrium: 24, kalium: 210, zinc: 0.2, vitA: 0, vitC: 0, urts: [],
  },
  {
    code: "TKPI-K011", name: "Bawang Bombay, Segar", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 90, rawToCookedFactor: 1.0, energi: 43, protein: 1.4, lemak: 0.2, karbohidrat: 10.3, serat: 1.7,
    kalsium: 32, fosfor: 29, besi: 0.5, natrium: 12, kalium: 146, zinc: 0.2, vitA: 0, vitC: 9, urts: [],
  },
  {
    code: "TKPI-K012", name: "Kemiri, Kering", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 675, protein: 19.0, lemak: 63.0, karbohidrat: 8.0, serat: 3.0,
    kalsium: 80, fosfor: 200, besi: 2.0, natrium: 10, kalium: 310, zinc: 2.0, vitA: 0, vitC: 0, urts: [],
  },
  {
    code: "TKPI-K013", name: "Kaldu Jamur / Penyedap", category: "GULA_BUMBU", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 180, protein: 5.0, lemak: 0.5, karbohidrat: 38.0, serat: 0,
    kalsium: 10, fosfor: 20, besi: 0.2, natrium: 16500, kalium: 50, zinc: 0.1, vitA: 0, vitC: 0, urts: [],
  },
  {
    code: "TKPI-K014", name: "Cabe Merah Besar, Segar", category: "GULA_BUMBU", source: "TKPI",
    bddPct: 85, rawToCookedFactor: 1.0, energi: 36, protein: 1.0, lemak: 0.3, karbohidrat: 7.3, serat: 1.6,
    kalsium: 29, fosfor: 24, besi: 0.5, natrium: 18, kalium: 211, zinc: 0.2, vitA: 240, vitC: 18, urts: [],
  },
  {
    code: "ING-S003", name: "Keju Cheddar / Slice (Prochiz)", category: "SUSU", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 326, protein: 22.8, lemak: 20.3, karbohidrat: 13.1, serat: 0,
    kalsium: 777, fosfor: 512, besi: 1.5, natrium: 1120, kalium: 98, zinc: 3.1, vitA: 225, vitC: 0,
    urts: [{ unitName: "slice", gramsPerUnit: 16 }],
  },
  {
    code: "ING-K001", name: "Biskuit Marie / Regal (Kemasan)", category: "KEMASAN_ING", source: "CUSTOM_ING",
    bddPct: 100, rawToCookedFactor: 1.0, energi: 445, protein: 7.5, lemak: 12.5, karbohidrat: 75.5, serat: 1.8,
    kalsium: 60, fosfor: 95, besi: 2.0, natrium: 310, kalium: 110, zinc: 0.6, vitA: 0, vitB1: 0.12, vitB2: 0.08, vitB3: 1.4, vitC: 0,
    urts: [{ unitName: "keping", gramsPerUnit: 8 }, { unitName: "bungkus 12g", gramsPerUnit: 12 }],
  },

  // === TAMBAHAN KURASI TKPI 2019 & TKPI 2017 (KEMENKES RI) ===
  {
    code: "TKPI19-E001", name: "Daging Ayam Ras, Tanpa Tulang (Ayam Giling / Fillet)", category: "HEWANI_DAGING", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.25, energi: 150, protein: 22.5, lemak: 6.0, karbohidrat: 0, serat: 0,
    kalsium: 13, fosfor: 200, besi: 1.2, natrium: 74, kalium: 256, zinc: 1.1, vitA: 18, vitB1: 0.08, vitB2: 0.14, vitB3: 9.6, vitC: 0,
    notes: "TKPI 2019 — Acuan resmi ayam giling & daging ayam ras tanpa tulang (BDD 100%)",
    urts: [{ unitName: "potong sedang", gramsPerUnit: 50 }, { unitName: "sdm ayam giling", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI19-E002", name: "Daging Sapi Giling, Tanpa Lemak", category: "HEWANI_DAGING", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.35, energi: 174, protein: 20.6, lemak: 9.5, karbohidrat: 0, serat: 0,
    kalsium: 12, fosfor: 180, besi: 2.6, natrium: 66, kalium: 318, zinc: 4.2, vitA: 10, vitB1: 0.07, vitB2: 0.18, vitB3: 5.2, vitC: 0,
    notes: "TKPI 2019 — Daging sapi giling segar (BDD 100%)", urts: [{ unitName: "sdm", gramsPerUnit: 15 }],
  },
  {
    code: "TKPI19-E003", name: "Kornet Daging Sapi (Kaleng)", category: "HEWANI_DAGING", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 241, protein: 16.0, lemak: 18.0, karbohidrat: 3.5, serat: 0,
    kalsium: 14, fosfor: 120, besi: 2.1, natrium: 960, kalium: 160, zinc: 3.0, vitA: 0, vitB1: 0.03, vitB2: 0.15, vitB3: 2.5, vitC: 0,
    notes: "TKPI 2019", urts: [{ unitName: "sdm", gramsPerUnit: 20 }],
  },
  {
    code: "TKPI19-E004", name: "Sosis Daging Ayam / Sapi", category: "HEWANI_DAGING", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 256, protein: 13.5, lemak: 19.2, karbohidrat: 7.4, serat: 0,
    kalsium: 22, fosfor: 145, besi: 1.3, natrium: 810, kalium: 180, zinc: 1.5, vitA: 0, vitB1: 0.06, vitB2: 0.12, vitB3: 2.6, vitC: 0,
    notes: "TKPI 2019", urts: [{ unitName: "buah", gramsPerUnit: 35 }],
  },
  {
    code: "TKPI19-E005", name: "Nugget Ayam, Mentah / Beku", category: "HEWANI_DAGING", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 245, protein: 14.2, lemak: 13.8, karbohidrat: 16.0, serat: 0.6,
    kalsium: 18, fosfor: 155, besi: 0.9, natrium: 520, kalium: 210, zinc: 0.9, vitA: 12, vitB1: 0.08, vitB2: 0.11, vitB3: 4.5, vitC: 0,
    notes: "TKPI 2019", urts: [{ unitName: "pcs", gramsPerUnit: 20 }],
  },
  {
    code: "TKPI19-F001", name: "Ikan Mujair, Segar", category: "HEWANI_IKAN", source: "TKPI", sourceYear: 2019,
    bddPct: 80, rawToCookedFactor: 1.3, energi: 89, protein: 18.7, lemak: 1.0, karbohidrat: 0, serat: 0,
    kalsium: 96, fosfor: 209, besi: 1.5, natrium: 55, kalium: 300, zinc: 0.9, vitA: 20, vitB1: 0.03, vitB2: 0.10, vitB3: 3.1, vitC: 0,
    notes: "TKPI 2019", urts: [{ unitName: "ekor sedang", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI19-F002", name: "Ikan Bandeng, Segar", category: "HEWANI_IKAN", source: "TKPI", sourceYear: 2019,
    bddPct: 80, rawToCookedFactor: 1.25, energi: 123, protein: 20.0, lemak: 4.8, karbohidrat: 0, serat: 0,
    kalsium: 20, fosfor: 150, besi: 2.0, natrium: 67, kalium: 271, zinc: 0.9, vitA: 45, vitB1: 0.05, vitB2: 0.10, vitB3: 6.4, vitC: 0,
    notes: "TKPI 2019", urts: [{ unitName: "potong sedang", gramsPerUnit: 60 }],
  },
  {
    code: "TKPI19-F003", name: "Ikan Gabus, Segar", category: "HEWANI_IKAN", source: "TKPI", sourceYear: 2019,
    bddPct: 64, rawToCookedFactor: 1.25, energi: 80, protein: 16.2, lemak: 0.5, karbohidrat: 2.6, serat: 0,
    kalsium: 170, fosfor: 139, besi: 0.1, natrium: 65, kalium: 254, zinc: 1.2, vitA: 335, vitB1: 0.40, vitB2: 0.10, vitB3: 2.4, vitC: 0,
    notes: "TKPI 2019 — Sumber albumin tinggi untuk balita & anak", urts: [],
  },
  {
    code: "TKPI19-F004", name: "Ikan Cakalang, Segar", category: "HEWANI_IKAN", source: "TKPI", sourceYear: 2019,
    bddPct: 80, rawToCookedFactor: 1.25, energi: 107, protein: 19.6, lemak: 0.7, karbohidrat: 5.5, serat: 0,
    kalsium: 23, fosfor: 242, besi: 4.0, natrium: 60, kalium: 380, zinc: 1.0, vitA: 24, vitB1: 0.05, vitB2: 0.12, vitB3: 11.2, vitC: 0,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI17-F005", name: "Ikan Dori / Patin Fillet, Tanpa Tulang", category: "HEWANI_IKAN", source: "TKPI", sourceYear: 2017,
    bddPct: 100, rawToCookedFactor: 1.25, energi: 110, protein: 17.5, lemak: 4.2, karbohidrat: 0, serat: 0,
    kalsium: 28, fosfor: 175, besi: 1.1, natrium: 58, kalium: 295, zinc: 0.8, vitA: 30, vitB1: 0.12, vitB2: 0.09, vitB3: 2.8, vitC: 0,
    notes: "TKPI 2017 — Fillet ikan tanpa tulang (BDD 100%)", urts: [],
  },
  {
    code: "TKPI17-G001", name: "Telur Bebek / Itik, Segar", category: "HEWANI_TELUR", source: "TKPI", sourceYear: 2017,
    bddPct: 90, rawToCookedFactor: 1.0, energi: 187, protein: 10.9, lemak: 12.4, karbohidrat: 7.9, serat: 0,
    kalsium: 64, fosfor: 200, besi: 3.8, natrium: 146, kalium: 222, zinc: 1.4, vitA: 370, vitB1: 0.18, vitB2: 0.40, vitB3: 0.2, vitC: 0,
    notes: "TKPI 2017", urts: [{ unitName: "butir", gramsPerUnit: 65 }],
  },
  {
    code: "TKPI19-A001", name: "Tepung Terigu (Protein Sedang)", category: "SEREALIA", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 333, protein: 9.0, lemak: 1.0, karbohidrat: 77.2, serat: 0.3,
    kalsium: 22, fosfor: 150, besi: 1.3, natrium: 2, kalium: 107, zinc: 0.7, vitA: 0, vitB1: 0.10, vitB2: 0.07, vitB3: 1.0, vitC: 0,
    notes: "TKPI 2019 — Wajib dihitung sebagai komponen karbohidrat/baluran", urts: [{ unitName: "sdm", gramsPerUnit: 10 }],
  },
  {
    code: "TKPI19-A002", name: "Tepung Maizena (Pati Jagung)", category: "SEREALIA", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 341, protein: 0.3, lemak: 0.1, karbohidrat: 85.0, serat: 0.9,
    kalsium: 20, fosfor: 30, besi: 1.5, natrium: 9, kalium: 3, zinc: 0.1, vitA: 0, vitB1: 0.01, vitB2: 0.02, vitB3: 0.1, vitC: 0,
    notes: "TKPI 2019 — Wajib dihitung", urts: [{ unitName: "sdm", gramsPerUnit: 10 }],
  },
  {
    code: "TKPI19-A003", name: "Tepung Tapioka / Kanji", category: "SEREALIA", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 363, protein: 1.1, lemak: 0.5, karbohidrat: 88.2, serat: 0.9,
    kalsium: 84, fosfor: 125, besi: 1.0, natrium: 1, kalium: 11, zinc: 0.1, vitA: 0, vitB1: 0.04, vitB2: 0.01, vitB3: 0.2, vitC: 0,
    notes: "TKPI 2019 — Wajib dihitung", urts: [{ unitName: "sdm", gramsPerUnit: 10 }],
  },
  {
    code: "TKPI19-A004", name: "Tepung Beras, Mentah", category: "SEREALIA", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 353, protein: 7.0, lemak: 0.5, karbohidrat: 80.0, serat: 2.4,
    kalsium: 5, fosfor: 140, besi: 0.8, natrium: 5, kalium: 76, zinc: 0.8, vitA: 0, vitB1: 0.12, vitB2: 0.05, vitB3: 2.6, vitC: 0,
    notes: "TKPI 2019 — Wajib dihitung", urts: [{ unitName: "sdm", gramsPerUnit: 10 }],
  },
  {
    code: "TKPI19-A005", name: "Tepung Panir / Roti Kering", category: "SEREALIA", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 395, protein: 13.3, lemak: 5.3, karbohidrat: 72.0, serat: 4.5,
    kalsium: 183, fosfor: 147, besi: 4.5, natrium: 680, kalium: 196, zinc: 1.2, vitA: 0, vitB1: 0.35, vitB2: 0.24, vitB3: 4.1, vitC: 0,
    notes: "TKPI 2019 — Wajib dihitung", urts: [{ unitName: "sdm", gramsPerUnit: 10 }],
  },
  {
    code: "TKPI19-A006", name: "Roti Burger / Roti Manis Polos", category: "SEREALIA", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 278, protein: 8.6, lemak: 4.2, karbohidrat: 51.5, serat: 2.2,
    kalsium: 95, fosfor: 88, besi: 2.1, natrium: 460, kalium: 115, zinc: 0.8, vitA: 0, vitB1: 0.22, vitB2: 0.15, vitB3: 2.8, vitC: 0,
    notes: "TKPI 2019 — Acuan roti burger / bakpao / roti polos SPPG", urts: [{ unitName: "pcs", gramsPerUnit: 55 }],
  },
  {
    code: "TKPI17-A007", name: "Kwetiau / Mie Basah, Segar", category: "SEREALIA", source: "TKPI", sourceYear: 2017,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 138, protein: 2.8, lemak: 1.1, karbohidrat: 28.5, serat: 0.8,
    kalsium: 14, fosfor: 22, besi: 0.6, natrium: 120, kalium: 28, zinc: 0.3, vitA: 0, vitB1: 0.04, vitB2: 0.02, vitB3: 0.5, vitC: 0,
    notes: "TKPI 2017", urts: [],
  },
  {
    code: "TKPI17-A008", name: "Talas, Segar", category: "UMBI", source: "TKPI", sourceYear: 2017,
    bddPct: 85, rawToCookedFactor: 1.0, energi: 108, protein: 1.4, lemak: 0.4, karbohidrat: 25.0, serat: 0.9,
    kalsium: 47, fosfor: 67, besi: 0.7, natrium: 10, kalium: 448, zinc: 0.3, vitA: 7, vitB1: 0.06, vitB2: 0.04, vitB3: 1.0, vitC: 4,
    notes: "TKPI 2017", urts: [],
  },
  {
    code: "TKPI19-C001", name: "Kacang Polong (Kapri Biji), Segar", category: "KACANG", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 81, protein: 5.4, lemak: 0.4, karbohidrat: 14.5, serat: 5.1,
    kalsium: 25, fosfor: 108, besi: 1.5, natrium: 5, kalium: 244, zinc: 1.2, vitA: 38, vitB1: 0.27, vitB2: 0.13, vitB3: 2.1, vitC: 40,
    notes: "TKPI 2019", urts: [{ unitName: "pcs kemasan 25g", gramsPerUnit: 25 }],
  },
  {
    code: "TKPI17-C002", name: "Oncom Merah (Kacang Tanah)", category: "KACANG", source: "TKPI", sourceYear: 2017,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 187, protein: 13.0, lemak: 6.0, karbohidrat: 22.6, serat: 2.4,
    kalsium: 96, fosfor: 115, besi: 27.0, natrium: 10, kalium: 145, zinc: 1.6, vitA: 0, vitB1: 0.09, vitB2: 0.14, vitB3: 1.6, vitC: 0,
    notes: "TKPI 2017", urts: [{ unitName: "potong", gramsPerUnit: 40 }],
  },
  {
    code: "TKPI19-C003", name: "Kacang Kedelai, Kering", category: "KACANG", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 0.5, energi: 381, protein: 40.4, lemak: 16.7, karbohidrat: 24.9, serat: 3.2,
    kalsium: 222, fosfor: 682, besi: 10.0, natrium: 2, kalium: 1504, zinc: 3.9, vitA: 11, vitB1: 0.52, vitB2: 0.30, vitB3: 2.2, vitC: 0,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI19-D001", name: "Selada Keriting / Daun Selada, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2019,
    bddPct: 70, rawToCookedFactor: 1.0, energi: 18, protein: 1.2, lemak: 0.2, karbohidrat: 2.9, serat: 1.8,
    kalsium: 22, fosfor: 25, besi: 0.5, natrium: 19, kalium: 186, zinc: 0.2, vitA: 162, vitB1: 0.04, vitB2: 0.08, vitB3: 0.3, vitC: 8,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI19-D002", name: "Daun Bawang, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2019,
    bddPct: 67, rawToCookedFactor: 1.0, energi: 41, protein: 2.0, lemak: 0.3, karbohidrat: 7.8, serat: 2.1,
    kalsium: 60, fosfor: 40, besi: 2.3, natrium: 30, kalium: 226, zinc: 0.4, vitA: 136, vitB1: 0.09, vitB2: 0.08, vitB3: 0.5, vitC: 11,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI19-D003", name: "Seledri, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2019,
    bddPct: 63, rawToCookedFactor: 1.0, energi: 23, protein: 1.0, lemak: 0.1, karbohidrat: 4.6, serat: 2.0,
    kalsium: 50, fosfor: 40, besi: 1.0, natrium: 96, kalium: 326, zinc: 0.2, vitA: 130, vitB1: 0.03, vitB2: 0.06, vitB3: 0.4, vitC: 11,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI19-D004", name: "Labu Kuning / Waluh, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2019,
    bddPct: 77, rawToCookedFactor: 1.0, energi: 51, protein: 1.7, lemak: 0.5, karbohidrat: 10.0, serat: 2.7,
    kalsium: 40, fosfor: 180, besi: 0.7, natrium: 280, kalium: 220, zinc: 0.3, vitA: 180, vitB1: 0.08, vitB2: 0.05, vitB3: 0.6, vitC: 2,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI17-D005", name: "Terong Ungu, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2017,
    bddPct: 87, rawToCookedFactor: 1.0, energi: 28, protein: 1.1, lemak: 0.2, karbohidrat: 5.5, serat: 2.1,
    kalsium: 15, fosfor: 37, besi: 0.4, natrium: 9, kalium: 190, zinc: 0.2, vitA: 30, vitB1: 0.04, vitB2: 0.05, vitB3: 0.6, vitC: 5,
    notes: "TKPI 2017", urts: [],
  },
  {
    code: "TKPI19-D006", name: "Jamur Tiram, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2019,
    bddPct: 95, rawToCookedFactor: 1.2, energi: 30, protein: 1.9, lemak: 0.1, karbohidrat: 5.5, serat: 3.6,
    kalsium: 9, fosfor: 83, besi: 0.7, natrium: 18, kalium: 226, zinc: 0.7, vitA: 0, vitB1: 0.10, vitB2: 0.35, vitB3: 4.9, vitC: 5,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI17-D007", name: "Jamur Kuping, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2017,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 21, protein: 3.8, lemak: 0.6, karbohidrat: 0.9, serat: 5.1,
    kalsium: 3, fosfor: 94, besi: 1.7, natrium: 9, kalium: 43, zinc: 0.5, vitA: 0, vitB1: 0.08, vitB2: 0.20, vitB3: 1.2, vitC: 0,
    notes: "TKPI 2017", urts: [],
  },
  {
    code: "TKPI19-D008", name: "Kapri Muda, Segar", category: "SAYUR", source: "TKPI", sourceYear: 2019,
    bddPct: 90, rawToCookedFactor: 1.0, energi: 42, protein: 3.3, lemak: 0.2, karbohidrat: 9.0, serat: 2.6,
    kalsium: 62, fosfor: 90, besi: 2.1, natrium: 4, kalium: 200, zinc: 0.5, vitA: 64, vitB1: 0.15, vitB2: 0.08, vitB3: 0.6, vitC: 60,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI19-H001", name: "Kurma, Kering", category: "BUAH", source: "TKPI", sourceYear: 2019,
    bddPct: 88, rawToCookedFactor: 1.0, energi: 299, protein: 2.9, lemak: 0.4, karbohidrat: 71.0, serat: 6.7,
    kalsium: 52, fosfor: 60, besi: 1.2, natrium: 3, kalium: 656, zinc: 0.4, vitA: 5, vitB1: 0.05, vitB2: 0.06, vitB3: 1.6, vitC: 0,
    notes: "TKPI 2019", urts: [{ unitName: "butir", gramsPerUnit: 8 }],
  },
  {
    code: "TKPI19-H002", name: "Alpukat, Segar", category: "BUAH", source: "TKPI", sourceYear: 2019,
    bddPct: 61, rawToCookedFactor: 1.0, energi: 85, protein: 0.9, lemak: 6.5, karbohidrat: 7.7, serat: 1.4,
    kalsium: 10, fosfor: 20, besi: 0.9, natrium: 2, kalium: 278, zinc: 0.4, vitA: 180, vitB1: 0.05, vitB2: 0.12, vitB3: 1.7, vitC: 13,
    notes: "TKPI 2019", urts: [],
  },
  {
    code: "TKPI17-H003", name: "Stroberi, Segar", category: "BUAH", source: "TKPI", sourceYear: 2017,
    bddPct: 96, rawToCookedFactor: 1.0, energi: 32, protein: 0.8, lemak: 0.5, karbohidrat: 8.3, serat: 2.0,
    kalsium: 28, fosfor: 27, besi: 0.8, natrium: 1, kalium: 153, zinc: 0.1, vitA: 6, vitB1: 0.02, vitB2: 0.03, vitB3: 0.4, vitC: 60,
    notes: "TKPI 2017", urts: [],
  },
  {
    code: "TKPI17-H004", name: "Sawo, Segar", category: "BUAH", source: "TKPI", sourceYear: 2017,
    bddPct: 79, rawToCookedFactor: 1.0, energi: 92, protein: 0.5, lemak: 1.1, karbohidrat: 22.4, serat: 5.3,
    kalsium: 25, fosfor: 12, besi: 1.0, natrium: 12, kalium: 193, zinc: 0.1, vitA: 60, vitB1: 0.01, vitB2: 0.02, vitB3: 0.2, vitC: 21,
    notes: "TKPI 2017", urts: [],
  },
  {
    code: "TKPI19-J001", name: "Mayones (Kemasan / Sachet)", category: "MINYAK_LEMAK", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 680, protein: 1.0, lemak: 74.8, karbohidrat: 0.6, serat: 0,
    kalsium: 8, fosfor: 21, besi: 0.2, natrium: 635, kalium: 20, zinc: 0.2, vitA: 45, vitB1: 0.01, vitB2: 0.03, vitB3: 0, vitC: 0,
    notes: "TKPI 2019 — Acuan mayones sachet burger/salad", urts: [{ unitName: "sachet", gramsPerUnit: 12 }],
  },
  {
    code: "TKPI19-S001", name: "Yoghurt Plain / Susu Fermentasi", category: "SUSU", source: "TKPI", sourceYear: 2019,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 52, protein: 3.3, lemak: 2.5, karbohidrat: 4.0, serat: 0,
    kalsium: 120, fosfor: 90, besi: 0.1, natrium: 45, kalium: 155, zinc: 0.6, vitA: 22, vitB1: 0.04, vitB2: 0.15, vitB3: 0.1, vitC: 1,
    notes: "TKPI 2019", urts: [{ unitName: "cup 100ml", gramsPerUnit: 100 }],
  },
  {
    code: "TKPI17-S002", name: "Susu Bubuk Full Cream", category: "SUSU", source: "TKPI", sourceYear: 2017,
    bddPct: 100, rawToCookedFactor: 1.0, energi: 513, protein: 24.6, lemak: 30.0, karbohidrat: 36.2, serat: 0,
    kalsium: 904, fosfor: 694, besi: 0.6, natrium: 380, kalium: 1330, zinc: 3.3, vitA: 471, vitB1: 0.29, vitB2: 1.20, vitB3: 0.6, vitC: 6,
    notes: "TKPI 2017", urts: [{ unitName: "sdm", gramsPerUnit: 10 }],
  },
];

async function main() {
  console.log("Seeding AppGizi database (4 SPPG Asli + Master TKPI/DKBM/ING)...");

  // 0. Bersihkan SPPG & akun dummy lama jika ada
  await prisma.sppg.deleteMany({
    where: { code: { in: ["SPPG-BDG-01", "SPPG-JKT-01", "SPPG-SBY-01"] } },
  });
  await prisma.user.deleteMany({
    where: { email: { in: ["kepala.bdg@appgizi.id", "gizi.bdg@appgizi.id", "dapur.sukajadi@appgizi.id"] } },
  });

  // 1. Seed 2 Kategori Porsi Utama (Porsi Besar & Porsi Kecil — Standar Juknis BGN)
  const targetGroupMap = new Map<string, { id: string } & TargetGroupRef>();
  for (const tg of TARGET_GROUPS) {
    const saved = await prisma.targetGroup.upsert({
      where: { code: tg.code },
      update: tg,
      create: tg,
    });
    targetGroupMap.set(saved.code, saved);
  }

  // Migrasi aman data lama (KitchenDailyLog & MenuCycleItem) dari kelompok jenjang ke PORSI_BESAR / PORSI_KECIL
  const porsiBesarId = targetGroupMap.get("PORSI_BESAR")!.id;
  const porsiKecilId = targetGroupMap.get("PORSI_KECIL")!.id;
  const legacyTargets = await prisma.targetGroup.findMany({
    where: { code: { notIn: ["PORSI_BESAR", "PORSI_KECIL"] } },
  });
  if (legacyTargets.length > 0) {
    const smallCodes = new Set(["BALITA", "PAUD_TK", "SD_1_3"]);
    const legacySmallIds = legacyTargets.filter((t) => smallCodes.has(t.code)).map((t) => t.id);
    const legacyLargeIds = legacyTargets.filter((t) => !smallCodes.has(t.code)).map((t) => t.id);

    if (legacySmallIds.length > 0) {
      await prisma.kitchenDailyLog.updateMany({
        where: { targetGroupId: { in: legacySmallIds } },
        data: { targetGroupId: porsiKecilId },
      });
      await prisma.menuCycleItem.updateMany({
        where: { targetGroupId: { in: legacySmallIds } },
        data: { targetGroupId: porsiKecilId },
      });
    }
    if (legacyLargeIds.length > 0) {
      await prisma.kitchenDailyLog.updateMany({
        where: { targetGroupId: { in: legacyLargeIds } },
        data: { targetGroupId: porsiBesarId },
      });
      await prisma.menuCycleItem.updateMany({
        where: { targetGroupId: { in: legacyLargeIds } },
        data: { targetGroupId: porsiBesarId },
      });
    }
    await prisma.targetGroup.deleteMany({
      where: { code: { notIn: ["PORSI_BESAR", "PORSI_KECIL"] } },
    });
  }
  console.log("✓ 2 kategori porsi Juknis BGN siap (Porsi Besar & Porsi Kecil)");

  // 2. Seed Food Items (TKPI 2017 / TKPI 2019 / DKBM / ING) + URT
  const foodMap = new Map<string, FoodNutrientSource & { id: string }>();
  for (const f of FOOD_ITEMS) {
    const { urts, sourceYear, ...foodData } = f;
    const resolvedYear = sourceYear ?? (f.source === "TKPI" ? 2019 : null);
    const saved = await prisma.foodItem.upsert({
      where: { code: f.code },
      update: { ...foodData, sourceYear: resolvedYear },
      create: {
        ...foodData,
        sourceYear: resolvedYear,
        urtConversions: urts.length > 0 ? { create: urts } : undefined,
      },
    });
    const urtCount = await prisma.foodUrt.count({ where: { foodItemId: saved.id } });
    if (urtCount === 0 && urts.length > 0) {
      await prisma.foodUrt.createMany({
        data: urts.map((u) => ({ foodItemId: saved.id, ...u })),
      });
    }
    foodMap.set(saved.code, saved);
  }
  console.log(`✓ ${FOOD_ITEMS.length} bahan pangan TKPI 2017/2019, DKBM & ING + satuan URT siap`);

  // 3. Seed 4 Real SPPG & Kitchen Units dengan Kop Resmi MBG BGN
  const sppgData = [
    {
      code: "SPPG-CPK-02",
      finDapurId: "D004",
      finKode: "CPK02",
      name: "SPPG CIPAKU 02",
      region: "Kec. Paseh, Kab. Bandung, Jawa Barat",
      address: "Jalan batu jengkol, RT 01 RW 14 Desa Cipaku Kecamatan Paseh Kabupaten Bandung Jawa Barat 40383",
      phone: "08812273962",
      email: "sppgcipaku2@gmail.com",
      headName: "Kepala SPPG Cipaku 02",
      nutritionistName: "Ahli Gizi SPPG Cipaku 02",
      letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
    },
    {
      code: "SPPG-CPJ-02",
      finDapurId: "D001",
      finKode: "CPJ02",
      name: "SPPG BANDUNG PACET CIPEUJEUH 02",
      region: "Kec. Ciparay, Kab. Bandung, Jawa Barat",
      address: "Kp. Butul Girang Rt 01/ Rw 05, Kelurahan Cipeujeuh, Kecamatan Ciparay, Kabupaten Bandung, 40385",
      phone: "085862809160",
      email: "sppgcipeujeuh02@gmail.com",
      headName: "Kepala SPPG Cipeujeuh 02",
      nutritionistName: "Ahli Gizi SPPG Cipeujeuh 02",
      letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
    },
    {
      code: "SPPG-MKS-01",
      finDapurId: "D002",
      finKode: "MKS01",
      name: "SPPG BANDUNG PACET MEKARSARI 1",
      region: "Kec. Pacet, Kab. Bandung, Jawa Barat",
      address: "Kp. Sukanagara RT 004 RW 006 Desa. Mekarsari, Kec. Pacet, Kab. Bandung, Jawa Barat 40385",
      phone: null as string | null,
      email: null as string | null,
      headName: "Kepala SPPG Mekarsari 1",
      nutritionistName: "Ahli Gizi SPPG Mekarsari 1",
      letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
    },
    {
      code: "SPPG-SKM-01",
      finDapurId: "D003",
      finKode: "SKM01",
      name: "SPPG SUKAMUKTI 01",
      region: "Kab. Bandung, Jawa Barat",
      address: "Desa Sukamukti, Kabupaten Bandung, Jawa Barat",
      phone: null as string | null,
      email: null as string | null,
      headName: "Kepala SPPG Sukamukti",
      nutritionistName: "Ahli Gizi SPPG Sukamukti",
      letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
    },
    {
      code: "SPPG-SNT-01",
      finDapurId: "D005",
      finKode: "SNT01",
      name: "SPPG SANTOSA",
      region: "Kab. Bandung, Jawa Barat",
      address: "Unit Dapur SPPG Santosa",
      phone: null as string | null,
      email: null as string | null,
      headName: "Kepala SPPG Santosa",
      nutritionistName: "Ahli Gizi SPPG Santosa",
      letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
    },
  ];

  const sppgMap = new Map<string, { id: string; code: string; name: string }>();
  for (const s of sppgData) {
    const saved = await prisma.sppg.upsert({
      where: { code: s.code },
      update: {
        name: s.name,
        region: s.region,
        address: s.address,
        phone: s.phone,
        email: s.email,
        letterheadNote: s.letterheadNote,
        finDapurId: s.finDapurId,
        finKode: s.finKode,
      },
      create: s,
    });
    sppgMap.set(saved.code, saved);
  }

  const kitchenData = [
    { code: "DPR-CIPAKU-2", sppgCode: "SPPG-CPK-02", name: "Dapur Cipaku 2", address: "Unit Dapur SPPG Cipaku 2", picName: "Koordinator Dapur Cipaku 2", dailyCapacity: 2800 },
    { code: "DPR-CIPEUJEUH-2", sppgCode: "SPPG-CPJ-02", name: "Dapur Cipeujeuh 2", address: "Unit Dapur SPPG Cipeujeuh 2", picName: "Koordinator Dapur Cipeujeuh 2", dailyCapacity: 2800 },
    { code: "DPR-MEKARSARI", sppgCode: "SPPG-MKS-01", name: "Dapur Mekarsari", address: "Unit Dapur SPPG Mekarsari", picName: "Koordinator Dapur Mekarsari", dailyCapacity: 2800 },
    { code: "DPR-SUKAMUKTI", sppgCode: "SPPG-SKM-01", name: "Dapur Sukamukti", address: "Unit Dapur SPPG Sukamukti", picName: "Koordinator Dapur Sukamukti", dailyCapacity: 2500 },
    { code: "DPR-SANTOSA", sppgCode: "SPPG-SNT-01", name: "Dapur Santosa", address: "Unit Dapur SPPG Santosa", picName: "Koordinator Dapur Santosa", dailyCapacity: 2500 },
  ];

  const kitchenMap = new Map<string, { id: string; code: string; sppgId: string }>();
  for (const k of kitchenData) {
    const sppg = sppgMap.get(k.sppgCode)!;
    const saved = await prisma.kitchen.upsert({
      where: { code: k.code },
      update: {},
      create: { code: k.code, name: k.name, address: k.address, picName: k.picName, dailyCapacity: k.dailyCapacity, sppgId: sppg.id },
    });
    kitchenMap.set(saved.code, saved);
  }
  console.log("✓ 5 SPPG & 5 Dapur Asli siap (Cipeujeuh 02, Mekarsari 1, Sukamukti 01, Cipaku 02, Santosa)");

  // 4. Seed RBAC Users untuk Modul Gizi & Lintas Modul.
  // Seed ini ikut berjalan di build produksi dan repo-nya publik, jadi akun demo
  // TIDAK dibuat kecuali SEED_DEMO_PASSWORD diatur (minimal 12 karakter).
  // Akun yang sudah ada tidak diubah.
  const demoPassword = process.env.SEED_DEMO_PASSWORD || "";
  const seedDemo = demoPassword.length >= 12;
  const passwordHash = seedDemo ? await bcrypt.hash(demoPassword, 10) : "";
  const demoUsers: {
    email: string;
    name: string;
    role: UserRole;
    sppgCode?: string;
    kitchenCode?: string;
  }[] = [
    { email: "admin@appgizi.id", name: "Yusron — Admin Pusat", role: "ADMIN_PUSAT" },
    { email: "pic.cipaku@appgizi.id", name: "PIC Dapur Cipaku 2", role: "PIC_DAPUR", sppgCode: "SPPG-CPK-02" },
    { email: "ag.cipaku@appgizi.id", name: "Ahli Gizi Cipaku 2", role: "AHLI_GIZI", sppgCode: "SPPG-CPK-02" },
    { email: "ag.cipeujeuh@appgizi.id", name: "Ahli Gizi Cipeujeuh 2", role: "AHLI_GIZI", sppgCode: "SPPG-CPJ-02" },
    { email: "ag.mekarsari@appgizi.id", name: "Ahli Gizi Mekarsari", role: "AHLI_GIZI", sppgCode: "SPPG-MKS-01" },
    { email: "ag.sukamukti@appgizi.id", name: "Ahli Gizi Sukamukti", role: "AHLI_GIZI", sppgCode: "SPPG-SKM-01" },
    { email: "dapur.cipaku@appgizi.id", name: "Operator Dapur Cipaku 2", role: "OPERATOR_DAPUR", sppgCode: "SPPG-CPK-02", kitchenCode: "DPR-CIPAKU-2" },
    { email: "auditor@appgizi.id", name: "Auditor Pusat", role: "AUDITOR" },
  ];

  for (const u of seedDemo ? demoUsers : []) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        name: u.name,
        passwordHash,
        role: u.role,
        sppgId: u.sppgCode ? sppgMap.get(u.sppgCode)!.id : null,
        kitchenId: u.kitchenCode ? kitchenMap.get(u.kitchenCode)!.id : null,
      },
    });
  }
  console.log(seedDemo ? `✓ ${demoUsers.length} akun demo siap` : "• Akun demo dilewati (SEED_DEMO_PASSWORD tidak diatur)");

  // 5. Seed Standard Recipes (Paket Menu Lengkap MBG Siap Pakai)
  const recipesSeed: {
    code: string;
    name: string;
    componentType: ComponentType;
    cookingMethod: CookingMethod;
    oilAbsorptionPct: number;
    yieldPortions: number;
    description: string;
    ingredients: { foodCode: string; inputMode: WeightInputMode; quantity: number; notes?: string }[];
  }[] = [
    {
      code: "RCP-MBG-01",
      name: "Paket A: Nasi Putih, Ayam Kecap, Tempe Bacem, Sayur Sop, Pisang & Susu UHT",
      componentType: "MENU_LENGKAP",
      cookingMethod: "TUMIS",
      oilAbsorptionPct: 3,
      yieldPortions: 1,
      description: "Menu seimbang makan siang MBG kaya protein hewani & nabati, kalsium dari susu UHT, dan serat sayur sop.",
      ingredients: [
        { foodCode: "TKPI-A002", inputMode: "BERAT_BERSIH", quantity: 150, notes: "Makanan pokok (1.5 centong)" },
        { foodCode: "TKPI-E001", inputMode: "BERAT_BERSIH", quantity: 55, notes: "Lauk hewani ayam kecap" },
        { foodCode: "TKPI-C001", inputMode: "BERAT_BERSIH", quantity: 40, notes: "Lauk nabati tempe bacem" },
        { foodCode: "TKPI-D002", inputMode: "BERAT_KOTOR", quantity: 35, notes: "Wortel sop" },
        { foodCode: "TKPI-D003", inputMode: "BERAT_KOTOR", quantity: 30, notes: "Buncis sop" },
        { foodCode: "TKPI-D007", inputMode: "BERAT_KOTOR", quantity: 25, notes: "Kol sop" },
        { foodCode: "TKPI-H001", inputMode: "BERAT_KOTOR", quantity: 90, notes: "Buah pisang ambon" },
        { foodCode: "ING-S001", inputMode: "BERAT_BERSIH", quantity: 125, notes: "Susu UHT 125ml" },
        { foodCode: "TKPI-K001", inputMode: "BERAT_BERSIH", quantity: 8, notes: "Kecap manis" },
      ],
    },
    {
      code: "RCP-MBG-02",
      name: "Paket B: Nasi Putih, Ikan Kembung Balado, Tahu Kukus, Tumis Bayam Wortel & Jeruk",
      componentType: "MENU_LENGKAP",
      cookingMethod: "TUMIS",
      oilAbsorptionPct: 4,
      yieldPortions: 1,
      description: "Menu tinggi Omega-3 dan Zat Besi (Fe) dengan ikan kembung dan sayur bayam segar.",
      ingredients: [
        { foodCode: "TKPI-A002", inputMode: "BERAT_BERSIH", quantity: 160, notes: "Makanan pokok" },
        { foodCode: "TKPI-G001", inputMode: "BERAT_KOTOR", quantity: 85, notes: "Ikan kembung balado" },
        { foodCode: "TKPI-C002", inputMode: "BERAT_BERSIH", quantity: 50, notes: "Tahu putih kukus" },
        { foodCode: "TKPI-D001", inputMode: "BERAT_KOTOR", quantity: 60, notes: "Bayam segar" },
        { foodCode: "TKPI-D002", inputMode: "BERAT_KOTOR", quantity: 35, notes: "Wortel" },
        { foodCode: "TKPI-H002", inputMode: "BERAT_KOTOR", quantity: 110, notes: "Jeruk manis 1 buah" },
        { foodCode: "ING-S001", inputMode: "BERAT_BERSIH", quantity: 125, notes: "Susu UHT 125ml" },
        { foodCode: "TKPI-J001", inputMode: "BERAT_BERSIH", quantity: 6, notes: "Minyak tumis balado" },
      ],
    },
    {
      code: "RCP-MBG-03",
      name: "Paket C: Nasi Putih, Telur Semur + Hati Ayam, Tempe Orek, Capcay Brokoli & Pepaya",
      componentType: "MENU_LENGKAP",
      cookingMethod: "TUMIS",
      oilAbsorptionPct: 3,
      yieldPortions: 1,
      description: "Menu unggulan pencegah anemia (tinggi Fe, Vitamin A & Vitamin C dari pepaya + brokoli).",
      ingredients: [
        { foodCode: "TKPI-A002", inputMode: "BERAT_BERSIH", quantity: 150, notes: "Nasi putih" },
        { foodCode: "TKPI-F001", inputMode: "BERAT_KOTOR", quantity: 55, notes: "Telur ayam 1 butir" },
        { foodCode: "TKPI-E004", inputMode: "BERAT_BERSIH", quantity: 25, notes: "Hati ayam semur" },
        { foodCode: "TKPI-C001", inputMode: "BERAT_BERSIH", quantity: 40, notes: "Tempe orek" },
        { foodCode: "TKPI-D004", inputMode: "BERAT_KOTOR", quantity: 45, notes: "Brokoli capcay" },
        { foodCode: "TKPI-D002", inputMode: "BERAT_KOTOR", quantity: 30, notes: "Wortel capcay" },
        { foodCode: "TKPI-H003", inputMode: "BERAT_KOTOR", quantity: 100, notes: "Pepaya potong" },
        { foodCode: "ING-S001", inputMode: "BERAT_BERSIH", quantity: 125, notes: "Susu UHT 125ml" },
      ],
    },
    {
      code: "RCP-MBG-04",
      name: "Paket D: Nasi Putih, Daging Sapi Lada Hitam, Tahu Bacem, Tumis Sawi Tauge & Melon",
      componentType: "MENU_LENGKAP",
      cookingMethod: "TUMIS",
      oilAbsorptionPct: 3,
      yieldPortions: 1,
      description: "Menu padat energi & zinc dari daging sapi has dalam untuk pertumbuhan remaja & anak sekolah.",
      ingredients: [
        { foodCode: "TKPI-A002", inputMode: "BERAT_BERSIH", quantity: 165, notes: "Nasi putih" },
        { foodCode: "TKPI-E005", inputMode: "BERAT_BERSIH", quantity: 55, notes: "Daging sapi has dalam" },
        { foodCode: "TKPI-C002", inputMode: "BERAT_BERSIH", quantity: 50, notes: "Tahu putih" },
        { foodCode: "TKPI-D006", inputMode: "BERAT_KOTOR", quantity: 50, notes: "Sawi hijau" },
        { foodCode: "TKPI-D010", inputMode: "BERAT_BERSIH", quantity: 30, notes: "Tauge segar" },
        { foodCode: "TKPI-H005", inputMode: "BERAT_BERSIH", quantity: 100, notes: "Melon potong bersih" },
        { foodCode: "ING-S001", inputMode: "BERAT_BERSIH", quantity: 125, notes: "Susu UHT 125ml" },
      ],
    },
    {
      code: "RCP-MBG-05",
      name: "Paket E: Nasi Putih, Ikan Patin Fillet Asam Manis, Tempe Goreng, Sayur Bening Kelor & Semangka",
      componentType: "MENU_LENGKAP",
      cookingMethod: "TUMIS",
      oilAbsorptionPct: 4,
      yieldPortions: 1,
      description: "Menu berbasis pangan lokal dengan daun kelor tinggi kalsium & serat.",
      ingredients: [
        { foodCode: "TKPI-A002", inputMode: "BERAT_BERSIH", quantity: 155, notes: "Nasi putih" },
        { foodCode: "TKPI-G004", inputMode: "BERAT_BERSIH", quantity: 65, notes: "Fillet ikan patin" },
        { foodCode: "TKPI-C001", inputMode: "BERAT_BERSIH", quantity: 45, notes: "Tempe kedelai" },
        { foodCode: "TKPI-D012", inputMode: "BERAT_KOTOR", quantity: 40, notes: "Daun kelor segar" },
        { foodCode: "TKPI-A004", inputMode: "BERAT_KOTOR", quantity: 35, notes: "Jagung manis pipil" },
        { foodCode: "TKPI-H004", inputMode: "BERAT_BERSIH", quantity: 100, notes: "Semangka potong bersih" },
        { foodCode: "ING-S001", inputMode: "BERAT_BERSIH", quantity: 125, notes: "Susu UHT 125ml" },
      ],
    },
  ];

  const recipeMap = new Map<string, { id: string; code: string; name: string }>();
  for (const r of recipesSeed) {
    const existing = await prisma.recipe.findUnique({ where: { code: r.code } });
    if (existing) {
      recipeMap.set(existing.code, existing);
      continue;
    }
    const created = await prisma.recipe.create({
      data: {
        code: r.code,
        name: r.name,
        componentType: r.componentType,
        cookingMethod: r.cookingMethod,
        oilAbsorptionPct: r.oilAbsorptionPct,
        yieldPortions: r.yieldPortions,
        description: r.description,
        ingredients: {
          create: r.ingredients.map((ing) => ({
            foodItemId: foodMap.get(ing.foodCode)!.id,
            inputMode: ing.inputMode,
            quantity: ing.quantity,
            notes: ing.notes,
          })),
        },
      },
    });
    recipeMap.set(created.code, created);
  }
  console.log(`✓ ${recipesSeed.length} resep paket menu standar MBG siap`);

  // 6. Seed Sample 10-Day Menu Cycle for SPPG Cipaku 2
  const sppgCpk = sppgMap.get("SPPG-CPK-02")!;
  const existingCycle = await prisma.menuCycle.findFirst({
    where: { sppgId: sppgCpk.id, name: "Siklus Menu 10 Hari — Desember 2026" },
  });
  if (!existingCycle) {
    const recipeCodes = ["RCP-MBG-01", "RCP-MBG-02", "RCP-MBG-03", "RCP-MBG-04", "RCP-MBG-05"];
    const cycleItems: {
      dayNumber: number;
      mealTime: MealTime;
      targetGroupId: string;
      recipeId: string;
      portionMultiplier: number;
    }[] = [];

    for (let day = 1; day <= 10; day++) {
      const rCode = recipeCodes[(day - 1) % recipeCodes.length];
      const recipe = recipeMap.get(rCode)!;
      cycleItems.push(
        { dayNumber: day, mealTime: "MAKAN_SIANG", targetGroupId: targetGroupMap.get("PORSI_KECIL")!.id, recipeId: recipe.id, portionMultiplier: 0.8 },
        { dayNumber: day, mealTime: "MAKAN_SIANG", targetGroupId: targetGroupMap.get("PORSI_BESAR")!.id, recipeId: recipe.id, portionMultiplier: 1.0 }
      );
    }

    await prisma.menuCycle.create({
      data: {
        sppgId: sppgCpk.id,
        name: "Siklus Menu 10 Hari — Desember 2026",
        cycleDays: 10,
        startDate: new Date("2026-12-01T00:00:00Z"),
        endDate: new Date("2026-12-31T00:00:00Z"),
        notes: "Referensi siklus menu standar SPPG Cipaku 2",
        items: { create: cycleItems },
      },
    });
    console.log("✓ Siklus menu 10 hari SPPG Cipaku 2 siap");
  }

  console.log("Seeding selesai! Silakan konfirmasi menu harian dapur melalui halaman Menu Drive & Konfirmasi AG.");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
