/**
 * AppGizi Nutrition Calculation Engine
 * Berbasis standar TKPI Kemenkes, DKBM, Pedoman Konversi Mentah-Matang & Serapan Minyak
 * (Studi Diet Total Kemenkes), serta AKG Permenkes No. 28/2019 & Standar Gizi MBG BGN.
 */

export type WeightInputMode = "BERAT_KOTOR" | "BERAT_BERSIH" | "BERAT_MATANG" | "URT";
export type MealTime = "MAKAN_PAGI" | "MAKAN_SIANG" | "SELINGAN";
export type ComplianceStatus = "MEMENUHI" | "MENDEKATI" | "KURANG" | "BERLEBIH";

export interface NutrientProfile {
  energi: number; // kkal
  protein: number; // g
  lemak: number; // g
  karbohidrat: number; // g
  serat: number; // g
  kalsium: number; // mg
  besi: number; // mg
  natrium: number; // mg
  zinc: number; // mg
  vitA: number; // mcg
  vitC: number; // mg
}

export interface FoodNutrientSource extends NutrientProfile {
  id: string;
  code?: string;
  name: string;
  category?: string;
  source: string;
  bddPct: number; // 0-100
  rawToCookedFactor: number; // Berat Mentah Bersih = Berat Matang * Fk
}

export interface CalculationIngredientInput {
  food: FoodNutrientSource;
  inputMode: WeightInputMode;
  quantity: number;
  urtUnitName?: string | null;
  urtGramsPerUnit?: number | null;
  componentType?: string;
  oilAbsorptionPct?: number; // opsional per bahan atau di level resep
  isSubstituted?: boolean;
  notes?: string | null;
}

export interface CalculatedIngredientResult {
  foodId: string;
  foodName: string;
  foodSource: string;
  componentType: string;
  inputMode: WeightInputMode;
  quantity: number;
  urtUnitName: string | null;
  bddPct: number;
  rawToCookedFactor: number;
  effectiveGrams: number; // gram BDD per porsi
  oilAbsorptionGrams: number; // gram minyak terserap per porsi
  formulaSummary: string;
  nutrients: NutrientProfile;
  isSubstituted: boolean;
  notes: string | null;
}

export interface TargetGroupRef {
  id?: string;
  code: string;
  name: string;
  akgEnergi: number;
  akgProtein: number;
  akgLemak: number;
  akgKarbo: number;
  akgSerat: number;
  akgKalsium: number;
  akgBesi: number;
  akgNatrium: number;
  akgZinc: number;
  akgVitA: number;
  akgVitC: number;
  morningPct: number;
  lunchPct: number;
  snackPct: number;
}

export interface AkgComparison {
  mealPctAllocation: number;
  targets: NutrientProfile;
  percentages: NutrientProfile; // % terhadap target waktu makan (100% = tepat sesuai target makan)
  dailyPercentages: NutrientProfile; // % terhadap AKG harian penuh
  complianceStatus: ComplianceStatus;
  warnings: string[];
}

export interface FullNutritionCalculation {
  yieldPortions: number;
  portionMultiplier: number;
  recipeOilAbsorptionPct: number;
  items: CalculatedIngredientResult[];
  totalBatch: NutrientProfile;
  perPortion: NutrientProfile;
  akgComparison?: AkgComparison;
}

// Referensi TKPI Minyak Kelapa Sawit per 100g (BDD 100%): Energi 884 kkal, Lemak 100g
const OIL_ENERGY_PER_100G = 884;
const OIL_FAT_PER_100G = 100;

export function emptyNutrients(): NutrientProfile {
  return {
    energi: 0,
    protein: 0,
    lemak: 0,
    karbohidrat: 0,
    serat: 0,
    kalsium: 0,
    besi: 0,
    natrium: 0,
    zinc: 0,
    vitA: 0,
    vitC: 0,
  };
}

export function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function round1(val: number): number {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

export function addNutrients(a: NutrientProfile, b: NutrientProfile): NutrientProfile {
  return {
    energi: round2(a.energi + b.energi),
    protein: round2(a.protein + b.protein),
    lemak: round2(a.lemak + b.lemak),
    karbohidrat: round2(a.karbohidrat + b.karbohidrat),
    serat: round2(a.serat + b.serat),
    kalsium: round2(a.kalsium + b.kalsium),
    besi: round2(a.besi + b.besi),
    natrium: round2(a.natrium + b.natrium),
    zinc: round2(a.zinc + b.zinc),
    vitA: round2(a.vitA + b.vitA),
    vitC: round2(a.vitC + b.vitC),
  };
}

export function scaleNutrients(n: NutrientProfile, factor: number): NutrientProfile {
  return {
    energi: round2(n.energi * factor),
    protein: round2(n.protein * factor),
    lemak: round2(n.lemak * factor),
    karbohidrat: round2(n.karbohidrat * factor),
    serat: round2(n.serat * factor),
    kalsium: round2(n.kalsium * factor),
    besi: round2(n.besi * factor),
    natrium: round2(n.natrium * factor),
    zinc: round2(n.zinc * factor),
    vitA: round2(n.vitA * factor),
    vitC: round2(n.vitC * factor),
  };
}

/**
 * Menghitung berat efektif (gram BDD) berdasarkan mode input & menyajikan penjelasan rumus transparan.
 */
export function computeEffectiveGrams(input: CalculationIngredientInput): {
  effectiveGrams: number;
  formulaText: string;
} {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const bdd = Math.max(0, Math.min(100, Number(input.food.bddPct) || 100));
  const fk = Math.max(0.01, Number(input.food.rawToCookedFactor) || 1.0);

  switch (input.inputMode) {
    case "BERAT_KOTOR": {
      const effectiveGrams = round2(qty * (bdd / 100));
      return {
        effectiveGrams,
        formulaText: `${qty} g kotor × BDD ${bdd}% = ${effectiveGrams} g BDD`,
      };
    }
    case "BERAT_BERSIH": {
      const effectiveGrams = round2(qty);
      return {
        effectiveGrams,
        formulaText: `${qty} g berat bersih (BDD 100% langsung) = ${effectiveGrams} g`,
      };
    }
    case "BERAT_MATANG": {
      const effectiveGrams = round2(qty * fk);
      return {
        effectiveGrams,
        formulaText: `${qty} g matang × Fk ${fk} = ${effectiveGrams} g setara mentah BDD`,
      };
    }
    case "URT": {
      const gramsPerUnit = Math.max(0, Number(input.urtGramsPerUnit) || 100);
      const rawGrams = qty * gramsPerUnit;
      const effectiveGrams = round2(rawGrams * (bdd / 100));
      const unitLabel = input.urtUnitName || "satuan";
      return {
        effectiveGrams,
        formulaText:
          bdd < 100
            ? `${qty} ${unitLabel} × ${gramsPerUnit} g × BDD ${bdd}% = ${effectiveGrams} g BDD`
            : `${qty} ${unitLabel} × ${gramsPerUnit} g = ${effectiveGrams} g`,
      };
    }
    default: {
      const effectiveGrams = round2(qty);
      return { effectiveGrams, formulaText: `${qty} g` };
    }
  }
}

export function getMealAllocationPct(target: TargetGroupRef, mealTime: MealTime): number {
  if (mealTime === "MAKAN_PAGI") return target.morningPct || 25;
  if (mealTime === "SELINGAN") return target.snackPct || 15;
  return target.lunchPct || 35;
}

export function evaluateAkgCompliance(
  perPortion: NutrientProfile,
  targetGroup: TargetGroupRef,
  mealTime: MealTime
): AkgComparison {
  const mealPctAllocation = getMealAllocationPct(targetGroup, mealTime);
  const ratio = mealPctAllocation / 100;

  const targets: NutrientProfile = {
    energi: round1(targetGroup.akgEnergi * ratio),
    protein: round1(targetGroup.akgProtein * ratio),
    lemak: round1(targetGroup.akgLemak * ratio),
    karbohidrat: round1(targetGroup.akgKarbo * ratio),
    serat: round1(targetGroup.akgSerat * ratio),
    kalsium: round1(targetGroup.akgKalsium * ratio),
    besi: round1(targetGroup.akgBesi * ratio),
    natrium: round1(targetGroup.akgNatrium * ratio),
    zinc: round1(targetGroup.akgZinc * ratio),
    vitA: round1(targetGroup.akgVitA * ratio),
    vitC: round1(targetGroup.akgVitC * ratio),
  };

  const pctOf = (actual: number, target: number) =>
    target > 0 ? round1((actual / target) * 100) : 0;

  const percentages: NutrientProfile = {
    energi: pctOf(perPortion.energi, targets.energi),
    protein: pctOf(perPortion.protein, targets.protein),
    lemak: pctOf(perPortion.lemak, targets.lemak),
    karbohidrat: pctOf(perPortion.karbohidrat, targets.karbohidrat),
    serat: pctOf(perPortion.serat, targets.serat),
    kalsium: pctOf(perPortion.kalsium, targets.kalsium),
    besi: pctOf(perPortion.besi, targets.besi),
    natrium: pctOf(perPortion.natrium, targets.natrium),
    zinc: pctOf(perPortion.zinc, targets.zinc),
    vitA: pctOf(perPortion.vitA, targets.vitA),
    vitC: pctOf(perPortion.vitC, targets.vitC),
  };

  const dailyPercentages: NutrientProfile = {
    energi: pctOf(perPortion.energi, targetGroup.akgEnergi),
    protein: pctOf(perPortion.protein, targetGroup.akgProtein),
    lemak: pctOf(perPortion.lemak, targetGroup.akgLemak),
    karbohidrat: pctOf(perPortion.karbohidrat, targetGroup.akgKarbo),
    serat: pctOf(perPortion.serat, targetGroup.akgSerat),
    kalsium: pctOf(perPortion.kalsium, targetGroup.akgKalsium),
    besi: pctOf(perPortion.besi, targetGroup.akgBesi),
    natrium: pctOf(perPortion.natrium, targetGroup.akgNatrium),
    zinc: pctOf(perPortion.zinc, targetGroup.akgZinc),
    vitA: pctOf(perPortion.vitA, targetGroup.akgVitA),
    vitC: pctOf(perPortion.vitC, targetGroup.akgVitC),
  };

  const warnings: string[] = [];
  if (percentages.energi < 80) {
    warnings.push(`Energi kurang (${percentages.energi}% dari target ${targets.energi} kkal)`);
  } else if (percentages.energi > 120) {
    warnings.push(`Energi berlebih (${percentages.energi}% dari target ${targets.energi} kkal)`);
  }

  if (percentages.protein < 80) {
    warnings.push(`Protein kurang (${percentages.protein}% dari target ${targets.protein} g)`);
  }
  if (percentages.lemak > 125) {
    warnings.push(`Lemak tinggi (${percentages.lemak}% dari target ${targets.lemak} g)`);
  }
  if (percentages.natrium > 115) {
    warnings.push(`Natrium melebihi anjuran (${percentages.natrium}% dari batas ${targets.natrium} mg)`);
  }
  if (percentages.serat < 70) {
    warnings.push(`Serat rendah (${percentages.serat}% dari target ${targets.serat} g)`);
  }

  // Penentuan status kepatuhan utama berdasarkan Energi (rentang 90-115%) dan Protein (minimal >=90%)
  let complianceStatus: ComplianceStatus = "MEMENUHI";
  if (percentages.energi < 80 || percentages.protein < 80) {
    complianceStatus = "KURANG";
  } else if (percentages.energi > 125) {
    complianceStatus = "BERLEBIH";
  } else if (percentages.energi < 90 || percentages.protein < 90 || percentages.energi > 115) {
    complianceStatus = "MENDEKATI";
  }

  return {
    mealPctAllocation,
    targets,
    percentages,
    dailyPercentages,
    complianceStatus,
    warnings,
  };
}

/**
 * Mesin hitung gizi utama untuk satu resep atau satu paket menu harian.
 */
export function calculateMenuNutrition(params: {
  ingredients: CalculationIngredientInput[];
  yieldPortions?: number;
  portionMultiplier?: number;
  recipeOilAbsorptionPct?: number;
  targetGroup?: TargetGroupRef | null;
  mealTime?: MealTime;
}): FullNutritionCalculation {
  const yieldPortions = Math.max(0.01, Number(params.yieldPortions) || 1);
  const portionMultiplier = Math.max(0.05, Number(params.portionMultiplier) || 1);
  const recipeOilAbsorptionPct = Math.max(0, Number(params.recipeOilAbsorptionPct) || 0);
  const factorToPortion = portionMultiplier / yieldPortions;

  let totalBatch = emptyNutrients();
  const items: CalculatedIngredientResult[] = [];

  for (const ing of params.ingredients) {
    const { effectiveGrams: batchEffectiveGrams, formulaText } = computeEffectiveGrams(ing);
    const oilPct = ing.oilAbsorptionPct !== undefined ? Math.max(0, ing.oilAbsorptionPct) : recipeOilAbsorptionPct;

    // Jangan tambahkan serapan minyak pada buah segar, susu/minuman, nasi kukus, minyak, atau kemasan siap santap
    const lowerName = ing.food.name.toLowerCase();
    const nonAbsorbingCategories = new Set(["BUAH", "SUSU", "MINYAK_LEMAK", "KEMASAN_ING"]);
    const skipOilAbsorption =
      (ing.food.category && nonAbsorbingCategories.has(ing.food.category)) ||
      lowerName.includes("minyak") ||
      lowerName.includes("susu") ||
      lowerName.includes("nasi putih") ||
      lowerName.includes("air") ||
      lowerName.includes("pisang") ||
      lowerName.includes("jeruk") ||
      lowerName.includes("pepaya") ||
      lowerName.includes("semangka") ||
      lowerName.includes("melon") ||
      lowerName.includes("apel");

    const batchOilGrams = skipOilAbsorption ? 0 : round2(batchEffectiveGrams * (oilPct / 100));
    const oilEnergiBatch = (batchOilGrams / 100) * OIL_ENERGY_PER_100G;
    const oilLemakBatch = (batchOilGrams / 100) * OIL_FAT_PER_100G;

    const batchNutrients: NutrientProfile = {
      energi: round2((batchEffectiveGrams / 100) * ing.food.energi + oilEnergiBatch),
      protein: round2((batchEffectiveGrams / 100) * ing.food.protein),
      lemak: round2((batchEffectiveGrams / 100) * ing.food.lemak + oilLemakBatch),
      karbohidrat: round2((batchEffectiveGrams / 100) * ing.food.karbohidrat),
      serat: round2((batchEffectiveGrams / 100) * ing.food.serat),
      kalsium: round2((batchEffectiveGrams / 100) * ing.food.kalsium),
      besi: round2((batchEffectiveGrams / 100) * ing.food.besi),
      natrium: round2((batchEffectiveGrams / 100) * ing.food.natrium),
      zinc: round2((batchEffectiveGrams / 100) * ing.food.zinc),
      vitA: round2((batchEffectiveGrams / 100) * ing.food.vitA),
      vitC: round2((batchEffectiveGrams / 100) * ing.food.vitC),
    };

    totalBatch = addNutrients(totalBatch, batchNutrients);

    const perPortionNutrients = scaleNutrients(batchNutrients, factorToPortion);
    const effectiveGramsPerPortion = round2(batchEffectiveGrams * factorToPortion);
    const oilGramsPerPortion = round2(batchOilGrams * factorToPortion);

    const oilFormula =
      oilGramsPerPortion > 0
        ? ` + serapan minyak ${oilPct}% (${oilGramsPerPortion} g → +${round1((oilGramsPerPortion / 100) * OIL_ENERGY_PER_100G)} kkal)`
        : "";

    items.push({
      foodId: ing.food.id,
      foodName: ing.food.name,
      foodSource: ing.food.source,
      componentType: ing.componentType || "MENU_LENGKAP",
      inputMode: ing.inputMode,
      quantity: round2(ing.quantity * factorToPortion),
      urtUnitName: ing.urtUnitName || null,
      bddPct: ing.food.bddPct,
      rawToCookedFactor: ing.food.rawToCookedFactor,
      effectiveGrams: effectiveGramsPerPortion,
      oilAbsorptionGrams: oilGramsPerPortion,
      formulaSummary: `${formulaText}${oilFormula}`,
      nutrients: perPortionNutrients,
      isSubstituted: Boolean(ing.isSubstituted),
      notes: ing.notes || null,
    });
  }

  const perPortion = scaleNutrients(totalBatch, factorToPortion);
  const akgComparison = params.targetGroup
    ? evaluateAkgCompliance(perPortion, params.targetGroup, params.mealTime || "MAKAN_SIANG")
    : undefined;

  return {
    yieldPortions,
    portionMultiplier,
    recipeOilAbsorptionPct,
    items,
    totalBatch,
    perPortion,
    akgComparison,
  };
}
