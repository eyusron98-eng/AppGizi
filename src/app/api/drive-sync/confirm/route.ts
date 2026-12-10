import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canVerifyKitchenLogs, getSessionUser } from "@/lib/auth";
import { calculateMenuNutrition, type MealTime, type WeightInputMode } from "@/lib/nutrition-engine";

const confirmItemSchema = z.object({
  foodItemId: z.string().min(1),
  inputMode: z.enum(["BERAT_KOTOR", "BERAT_BERSIH", "BERAT_MATANG", "URT"]).default("BERAT_BERSIH"),
  gramsBesar: z.coerce.number().min(0),
  gramsKecil: z.coerce.number().min(0),
  gramsBalita: z.coerce.number().min(0).optional().default(0),
  allocationTag: z.enum(["REGULER", "KHUSUS_SD", "KHUSUS_BALITA", "KHUSUS_ALERGI"]).optional().default("REGULER"),
  menuGroup: z.string().default("Menu Harian"),
  bahanRaw: z.string().default(""),
  notes: z.string().nullable().optional(),
});

const confirmSchema = z.object({
  kitchenId: z.string().min(1),
  logDate: z.string().min(8),
  mealTime: z.enum(["MAKAN_PAGI", "MAKAN_SIANG", "SELINGAN"]).default("MAKAN_SIANG"),
  menuTitle: z.string().min(2),
  menuDescription: z.string().max(1200).nullable().optional(),
  specialNotes: z.string().max(1200).nullable().optional(),
  photoUrl: z.string().max(700000).nullable().optional(),
  photoUrlBesar: z.string().max(700000).nullable().optional(),
  photoUrlKecil: z.string().max(700000).nullable().optional(),
  photoUrlBalita: z.string().max(700000).nullable().optional(),
  spreadsheetName: z.string().default(""),
  sheetName: z.string().default(""),
  saveBesar: z.boolean().default(true),
  saveKecil: z.boolean().default(true),
  saveBalita: z.boolean().optional().default(false),
  targetGroupBesarId: z.string().min(1),
  targetGroupKecilId: z.string().min(1),
  portionsBesar: z.coerce.number().int().min(1),
  portionsKecil: z.coerce.number().int().min(1),
  portionsBalita: z.coerce.number().int().min(0).optional().default(0),
  agNotes: z.string().optional(),
  items: z.array(confirmItemSchema).min(1, "Minimal 1 bahan yang terpetakan ke TKPI/DKBM diperlukan"),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canVerifyKitchenLogs(user.role)) {
    return NextResponse.json(
      { error: "Konfirmasi gizi hanya dapat dilakukan oleh Ahli Gizi (AG), Kepala SPPG, atau Admin Pusat" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data konfirmasi tidak valid" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const kitchen = await prisma.kitchen.findUnique({ where: { id: d.kitchenId } });
    if (!kitchen) {
      return NextResponse.json({ error: "Dapur tidak ditemukan" }, { status: 404 });
    }
    if (user.role !== "ADMIN_PUSAT" && user.sppgId && kitchen.sppgId !== user.sppgId) {
      return NextResponse.json(
        { error: "Anda hanya dapat mengonfirmasi menu untuk dapur SPPG Anda sendiri" },
        { status: 403 }
      );
    }

    const foodIds = [...new Set(d.items.map((i) => i.foodItemId))];
    const [foods, tgBesar, tgKecil] = await Promise.all([
      prisma.foodItem.findMany({ where: { id: { in: foodIds } } }),
      prisma.targetGroup.findUnique({ where: { id: d.targetGroupBesarId } }),
      prisma.targetGroup.findUnique({ where: { id: d.targetGroupKecilId } }),
    ]);

    const foodMap = new Map(foods.map((f) => [f.id, f]));
    const createdLogs: { id: string; label: string; energi: number; protein: number; compliance: string }[] = [];

    const saveVariant = async (
      variantLabel: "Porsi Besar" | "Porsi Kecil" | "Porsi Kecil - Balita",
      targetGroup: NonNullable<typeof tgBesar>,
      portions: number,
      variantPhotoUrl: string | null,
      filterFn: (it: z.infer<typeof confirmItemSchema>) => boolean,
      getGrams: (it: z.infer<typeof confirmItemSchema>) => number
    ) => {
      const activeItems = d.items
        .filter(filterFn)
        .map((it) => ({ ...it, qty: getGrams(it), food: foodMap.get(it.foodItemId) }))
        .filter((it) => it.food && it.qty > 0);

      if (activeItems.length === 0) return;

      const calc = calculateMenuNutrition({
        ingredients: activeItems.map((it) => ({
          food: it.food!,
          inputMode: it.inputMode as WeightInputMode,
          quantity: it.qty,
          componentType: it.menuGroup,
          notes: it.notes || `Sumber sheet: ${it.bahanRaw}`,
        })),
        yieldPortions: 1,
        portionMultiplier: 1,
        recipeOilAbsorptionPct: 0, // minyak sudah tercatat langsung dari item spreadsheet dapur
        targetGroup,
        mealTime: d.mealTime as MealTime,
      });

      // Cegah duplikasi jika AG mengonfirmasi ulang tanggal & varian porsi yang sama
      const targetDate = new Date(`${d.logDate}T00:00:00Z`);
      await prisma.kitchenDailyLog.deleteMany({
        where: {
          kitchenId: d.kitchenId,
          logDate: targetDate,
          mealTime: d.mealTime,
          menuTitle: { startsWith: `[${variantLabel}]` },
        },
      });

      const saved = await prisma.kitchenDailyLog.create({
        data: {
          kitchenId: d.kitchenId,
          logDate: targetDate,
          mealTime: d.mealTime,
          targetGroupId: targetGroup.id,
          menuTitle: `[${variantLabel}] ${d.menuTitle}`,
          menuDescription: d.menuDescription?.trim() || null,
          specialNotes: d.specialNotes?.trim() || null,
          photoUrl: variantPhotoUrl,
          portionsPlanned: portions,
          portionsActual: portions,
          status: "VERIFIED",
          notes: `Ditarik dari Google Drive: "${d.spreadsheetName}" (Tab: ${d.sheetName}). ${d.agNotes || ""}`.trim(),
          verificationNotes: `Dikonfirmasi langsung oleh AG (${user.name}) dari Spreadsheet Menu Dapur.`,
          createdById: user.userId,
          verifiedById: user.userId,
          verifiedAt: new Date(),
          snapEnergi: calc.perPortion.energi,
          snapProtein: calc.perPortion.protein,
          snapLemak: calc.perPortion.lemak,
          snapKarbo: calc.perPortion.karbohidrat,
          snapSerat: calc.perPortion.serat,
          snapKalsium: calc.perPortion.kalsium,
          snapBesi: calc.perPortion.besi,
          snapNatrium: calc.perPortion.natrium,
          snapZinc: calc.perPortion.zinc,
          snapVitA: calc.perPortion.vitA,
          snapVitB1: calc.perPortion.vitB1 ?? 0,
          snapVitB2: calc.perPortion.vitB2 ?? 0,
          snapVitB3: calc.perPortion.vitB3 ?? 0,
          snapVitC: calc.perPortion.vitC,
          snapTargetEnergi: calc.akgComparison!.targets.energi,
          snapTargetProtein: calc.akgComparison!.targets.protein,
          snapTargetLemak: calc.akgComparison!.targets.lemak,
          snapTargetKarbo: calc.akgComparison!.targets.karbohidrat,
          snapTargetSerat: calc.akgComparison!.targets.serat,
          pctAkgEnergi: calc.akgComparison!.percentages.energi,
          pctAkgProtein: calc.akgComparison!.percentages.protein,
          pctAkgLemak: calc.akgComparison!.percentages.lemak,
          pctAkgKarbo: calc.akgComparison!.percentages.karbohidrat,
          complianceStatus: calc.akgComparison!.complianceStatus,
          items: {
            create: calc.items.map((ci) => ({
              foodItemId: ci.foodId,
              foodNameSnap: ci.foodName,
              foodSourceSnap: ci.foodSource,
              componentType: ci.componentType,
              inputMode: ci.inputMode,
              quantity: ci.quantity,
              urtUnitName: ci.urtUnitName,
              effectiveGrams: ci.effectiveGrams,
              bddPctSnap: ci.bddPct,
              rawToCookedSnap: ci.rawToCookedFactor,
              oilAbsorptionGrams: ci.oilAbsorptionGrams,
              isSubstituted: false,
              notes: ci.notes,
              energi: ci.nutrients.energi,
              protein: ci.nutrients.protein,
              lemak: ci.nutrients.lemak,
              karbohidrat: ci.nutrients.karbohidrat,
              serat: ci.nutrients.serat,
              kalsium: ci.nutrients.kalsium,
              besi: ci.nutrients.besi,
              natrium: ci.nutrients.natrium,
              zinc: ci.nutrients.zinc,
              vitA: ci.nutrients.vitA,
              vitB1: ci.nutrients.vitB1 ?? 0,
              vitB2: ci.nutrients.vitB2 ?? 0,
              vitB3: ci.nutrients.vitB3 ?? 0,
              vitC: ci.nutrients.vitC,
            })),
          },
        },
      });

      createdLogs.push({
        id: saved.id,
        label: variantLabel,
        energi: saved.snapEnergi,
        protein: saved.snapProtein,
        compliance: saved.complianceStatus,
      });
    };

    if (d.saveBesar && tgBesar) {
      await saveVariant(
        "Porsi Besar",
        tgBesar,
        d.portionsBesar,
        d.photoUrlBesar || d.photoUrl || null,
        (it) => it.allocationTag === "REGULER",
        (it) => it.gramsBesar
      );
    }
    if (d.saveKecil && tgKecil) {
      await saveVariant(
        "Porsi Kecil",
        tgKecil,
        d.portionsKecil,
        d.photoUrlKecil || d.photoUrl || null,
        (it) => it.allocationTag === "REGULER" || it.allocationTag === "KHUSUS_SD",
        (it) => it.gramsKecil
      );
    }
    if (d.saveBalita && d.portionsBalita > 0 && tgKecil) {
      await saveVariant(
        "Porsi Kecil - Balita",
        tgKecil,
        d.portionsBalita,
        d.photoUrlBalita || d.photoUrlKecil || d.photoUrl || null,
        (it) => it.allocationTag === "REGULER" || it.allocationTag === "KHUSUS_BALITA",
        (it) => (it.gramsBalita > 0 ? it.gramsBalita : it.gramsKecil)
      );
    }

    return NextResponse.json({ createdLogs }, { status: 201 });
  } catch (error) {
    console.error("Confirm Drive log error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal menyimpan konfirmasi AG" },
      { status: 500 }
    );
  }
}
