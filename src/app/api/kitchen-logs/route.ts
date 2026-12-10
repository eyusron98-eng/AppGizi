import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canCreateKitchenLogs, getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { calculateMenuNutrition } from "@/lib/nutrition-engine";
import type { LogStatus } from "@prisma/client";

const createLogSchema = z.object({
  kitchenId: z.string().min(1),
  logDate: z.string().min(8),
  mealTime: z.enum(["MAKAN_PAGI", "MAKAN_SIANG", "SELINGAN"]).default("MAKAN_SIANG"),
  targetGroupId: z.string().min(1),
  menuTitle: z.string().min(3),
  menuDescription: z.string().max(1200).nullable().optional(),
  specialNotes: z.string().max(1200).nullable().optional(),
  photoUrl: z.string().max(700000).nullable().optional(),
  portionsPlanned: z.coerce.number().int().min(1),
  portionsActual: z.coerce.number().int().min(1),
  oilAbsorptionPct: z.coerce.number().min(0).max(40).default(0),
  submitImmediately: z.boolean().default(true),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        foodItemId: z.string().min(1),
        componentType: z.string().default("MENU_LENGKAP"),
        inputMode: z.enum(["BERAT_KOTOR", "BERAT_BERSIH", "BERAT_MATANG", "URT"]).default("BERAT_KOTOR"),
        quantity: z.coerce.number().positive(),
        urtUnitName: z.string().nullable().optional(),
        urtGramsPerUnit: z.coerce.number().nullable().optional(),
        isSubstituted: z.boolean().default(false),
        notes: z.string().nullable().optional(),
      })
    )
    .min(1, "Minimal 1 bahan pangan harus dicatat"),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const sppgId = scopeSppgFilter(user, searchParams.get("sppgId"));
  const kitchenId =
    user.role === "OPERATOR_DAPUR" && user.kitchenId
      ? user.kitchenId
      : searchParams.get("kitchenId") || undefined;
  const status = searchParams.get("status") as LogStatus | null;
  const targetGroupId = searchParams.get("targetGroupId") || undefined;
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");

  const logs = await prisma.kitchenDailyLog.findMany({
    where: {
      ...(kitchenId ? { kitchenId } : {}),
      ...(sppgId ? { kitchen: { sppgId } } : {}),
      ...(status ? { status } : {}),
      ...(targetGroupId ? { targetGroupId } : {}),
      ...(startDate || endDate
        ? {
            logDate: {
              ...(startDate ? { gte: new Date(`${startDate}T00:00:00Z`) } : {}),
              ...(endDate ? { lte: new Date(`${endDate}T23:59:59Z`) } : {}),
            },
          }
        : {}),
    },
    include: {
      kitchen: {
        include: { sppg: { select: { id: true, code: true, name: true } } },
      },
      targetGroup: true,
      createdBy: { select: { id: true, name: true, role: true } },
      verifiedBy: { select: { id: true, name: true, role: true } },
      items: true,
    },
    orderBy: [{ logDate: "desc" }, { createdAt: "desc" }],
    take: 200,
  });

  return NextResponse.json({ logs });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canCreateKitchenLogs(user.role)) {
    return NextResponse.json({ error: "Role Anda hanya memiliki akses baca" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createLogSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data pencatatan dapur tidak valid" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const kitchen = await prisma.kitchen.findUnique({ where: { id: d.kitchenId } });
    if (!kitchen) {
      return NextResponse.json({ error: "Dapur tidak ditemukan" }, { status: 404 });
    }
    if (user.role === "OPERATOR_DAPUR" && user.kitchenId && user.kitchenId !== kitchen.id) {
      return NextResponse.json({ error: "Anda hanya dapat mencatat untuk dapur Anda sendiri" }, { status: 403 });
    }
    if (user.sppgId && user.role !== "ADMIN_PUSAT" && kitchen.sppgId !== user.sppgId) {
      return NextResponse.json({ error: "Dapur bukan bagian dari SPPG Anda" }, { status: 403 });
    }

    const targetGroup = await prisma.targetGroup.findUnique({ where: { id: d.targetGroupId } });
    if (!targetGroup) {
      return NextResponse.json({ error: "Kelompok sasaran tidak ditemukan" }, { status: 404 });
    }

    const foodIds = [...new Set(d.items.map((i) => i.foodItemId))];
    const foods = await prisma.foodItem.findMany({ where: { id: { in: foodIds } } });
    const foodMap = new Map(foods.map((f) => [f.id, f]));

    const calcInputs = d.items.map((item) => {
      const food = foodMap.get(item.foodItemId);
      if (!food) throw new Error(`Bahan pangan tidak ditemukan (${item.foodItemId})`);
      return {
        food,
        inputMode: item.inputMode,
        quantity: item.quantity,
        urtUnitName: item.urtUnitName || null,
        urtGramsPerUnit: item.urtGramsPerUnit || null,
        componentType: item.componentType,
        isSubstituted: item.isSubstituted,
        notes: item.notes || null,
      };
    });

    const calc = calculateMenuNutrition({
      ingredients: calcInputs,
      yieldPortions: 1,
      portionMultiplier: 1,
      recipeOilAbsorptionPct: d.oilAbsorptionPct,
      targetGroup,
      mealTime: d.mealTime,
    });

    const status: LogStatus = d.submitImmediately ? "SUBMITTED" : "DRAFT";

    const log = await prisma.kitchenDailyLog.create({
      data: {
        kitchenId: d.kitchenId,
        logDate: new Date(`${d.logDate}T00:00:00Z`),
        mealTime: d.mealTime,
        targetGroupId: d.targetGroupId,
        menuTitle: d.menuTitle.trim(),
        menuDescription: d.menuDescription?.trim() || null,
        specialNotes: d.specialNotes?.trim() || null,
        photoUrl: d.photoUrl || null,
        portionsPlanned: d.portionsPlanned,
        portionsActual: d.portionsActual,
        status,
        notes: d.notes || null,
        createdById: user.userId,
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
            isSubstituted: ci.isSubstituted,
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
      include: {
        kitchen: { include: { sppg: true } },
        targetGroup: true,
        items: true,
      },
    });

    return NextResponse.json({ log }, { status: 201 });
  } catch (error) {
    console.error("Create kitchen log error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal menyimpan catatan dapur" },
      { status: 400 }
    );
  }
}
