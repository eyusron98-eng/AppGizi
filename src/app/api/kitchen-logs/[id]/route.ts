import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  canEditOrDeleteVerifiedLogs,
  canVerifyKitchenLogs,
  getSessionUser,
} from "@/lib/auth";
import { calculateMenuNutrition, type WeightInputMode } from "@/lib/nutrition-engine";

const patchItemSchema = z.object({
  foodItemId: z.string().min(1),
  inputMode: z.enum(["BERAT_KOTOR", "BERAT_BERSIH", "BERAT_MATANG", "URT"]).default("BERAT_BERSIH"),
  quantity: z.coerce.number().positive(),
  urtUnitName: z.string().nullable().optional(),
  urtGramsPerUnit: z.coerce.number().positive().nullable().optional(),
  componentType: z.string().default("MENU_LENGKAP"),
  isSubstituted: z.boolean().default(false),
  notes: z.string().nullable().optional(),
});

const patchSchema = z.object({
  status: z.enum(["DRAFT", "SUBMITTED", "VERIFIED", "REJECTED"]).optional(),
  verificationNotes: z.string().optional(),
  logDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  targetGroupId: z.string().min(1).optional(),
  menuTitle: z.string().min(2).optional(),
  menuDescription: z.string().max(1200).nullable().optional(),
  specialNotes: z.string().max(1200).nullable().optional(),
  photoUrl: z.string().max(700000).nullable().optional(),
  portionsPlanned: z.coerce.number().int().min(1).optional(),
  portionsActual: z.coerce.number().int().min(1).optional(),
  oilAbsorptionPct: z.coerce.number().min(0).max(50).optional(),
  notes: z.string().optional(),
  items: z.array(patchItemSchema).min(1).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const existing = await prisma.kitchenDailyLog.findUnique({
    where: { id },
    include: { kitchen: true, targetGroup: true, items: true },
  });
  if (!existing) {
    return NextResponse.json({ error: "Catatan dapur tidak ditemukan" }, { status: 404 });
  }
  if (user.role === "AUDITOR") {
    return NextResponse.json({ error: "Auditor hanya memiliki akses baca" }, { status: 403 });
  }
  if (user.sppgId && user.role !== "ADMIN_PUSAT" && existing.kitchen.sppgId !== user.sppgId) {
    return NextResponse.json({ error: "Akses ditolak untuk SPPG lain" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Payload tidak valid" },
        { status: 400 }
      );
    }

    const d = parsed.data;

    // Jika catatan sudah VERIFIED, hanya Admin Pusat dan Ahli Gizi (AG) yang boleh mengedit
    if (existing.status === "VERIFIED" && !canEditOrDeleteVerifiedLogs(user.role)) {
      return NextResponse.json(
        { error: "Catatan gizi yang sudah terverifikasi hanya dapat diedit oleh Admin Pusat atau Ahli Gizi (AG)" },
        { status: 403 }
      );
    }

    if ((d.status === "VERIFIED" || d.status === "REJECTED") && !canVerifyKitchenLogs(user.role)) {
      return NextResponse.json(
        { error: "Hanya Ahli Gizi, Kepala SPPG, atau Admin Pusat yang dapat memverifikasi catatan" },
        { status: 403 }
      );
    }

    const nextTargetGroupId = d.targetGroupId || existing.targetGroupId;
    const needsRecalc = Boolean(d.items) || Boolean(d.targetGroupId && d.targetGroupId !== existing.targetGroupId);

    if (needsRecalc) {
      const targetGroup = await prisma.targetGroup.findUnique({
        where: { id: nextTargetGroupId },
      });
      if (!targetGroup) {
        return NextResponse.json({ error: "Kelompok sasaran tidak ditemukan" }, { status: 400 });
      }

      // Gunakan item baru jika dikirim, atau hitung ulang dari item yang sudah tersimpan saat sasaran diganti
      const sourceItems = d.items
        ? d.items
        : existing.items.map((it) => ({
            foodItemId: it.foodItemId,
            inputMode: it.inputMode as WeightInputMode,
            quantity: it.quantity,
            urtUnitName: it.urtUnitName,
            urtGramsPerUnit: null as number | null,
            componentType: it.componentType,
            isSubstituted: it.isSubstituted,
            notes: it.notes,
          }));

      const foodIds = [...new Set(sourceItems.map((i) => i.foodItemId))];
      const foods = await prisma.foodItem.findMany({ where: { id: { in: foodIds } } });
      const foodMap = new Map(foods.map((f) => [f.id, f]));

      const calcInputs = sourceItems
        .map((it) => {
          const food = foodMap.get(it.foodItemId);
          if (!food) return null;
          return {
            food,
            inputMode: it.inputMode as WeightInputMode,
            quantity: it.quantity,
            urtUnitName: it.urtUnitName,
            urtGramsPerUnit: it.urtGramsPerUnit,
            componentType: it.componentType,
            isSubstituted: it.isSubstituted,
            notes: it.notes,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (calcInputs.length === 0) {
        return NextResponse.json(
          { error: "Minimal 1 bahan valid dari database TKPI/DKBM diperlukan" },
          { status: 400 }
        );
      }

      const calc = calculateMenuNutrition({
        ingredients: calcInputs,
        yieldPortions: 1,
        portionMultiplier: 1,
        recipeOilAbsorptionPct: d.oilAbsorptionPct ?? 0,
        targetGroup,
      });

      const updated = await prisma.$transaction(async (tx) => {
        if (d.items) {
          await tx.kitchenDailyLogItem.deleteMany({ where: { dailyLogId: id } });
        }

        return tx.kitchenDailyLog.update({
          where: { id },
          data: {
            ...(d.logDate ? { logDate: new Date(`${d.logDate}T00:00:00Z`) } : {}),
            targetGroupId: targetGroup.id,
            ...(d.menuTitle !== undefined ? { menuTitle: d.menuTitle } : {}),
            ...(d.menuDescription !== undefined ? { menuDescription: d.menuDescription?.trim() || null } : {}),
            ...(d.specialNotes !== undefined ? { specialNotes: d.specialNotes?.trim() || null } : {}),
            ...(d.photoUrl !== undefined ? { photoUrl: d.photoUrl || null } : {}),
            ...(d.portionsPlanned !== undefined ? { portionsPlanned: d.portionsPlanned } : {}),
            ...(d.portionsActual !== undefined ? { portionsActual: d.portionsActual } : {}),
            ...(d.notes !== undefined ? { notes: d.notes } : {}),
            ...(d.status ? { status: d.status } : {}),
            verificationNotes:
              d.verificationNotes !== undefined
                ? d.verificationNotes
                : existing.status === "VERIFIED"
                ? `Diperbarui oleh ${user.name} (${user.role === "ADMIN_PUSAT" ? "Admin Pusat" : "Ahli Gizi"})`
                : existing.verificationNotes,
            ...(d.status === "VERIFIED" || d.status === "REJECTED" || existing.status === "VERIFIED"
              ? { verifiedById: user.userId, verifiedAt: new Date() }
              : {}),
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
            ...(d.items
              ? {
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
                }
              : {}),
          },
          include: {
            kitchen: { include: { sppg: true } },
            targetGroup: true,
            createdBy: { select: { id: true, name: true, role: true } },
            verifiedBy: { select: { id: true, name: true, role: true } },
            items: true,
          },
        });
      });

      return NextResponse.json({ log: updated });
    }

    // Update metadata / status saja tanpa mengubah item/sasaran
    const updated = await prisma.kitchenDailyLog.update({
      where: { id },
      data: {
        ...(d.logDate ? { logDate: new Date(`${d.logDate}T00:00:00Z`) } : {}),
        ...(d.menuTitle !== undefined ? { menuTitle: d.menuTitle } : {}),
        ...(d.menuDescription !== undefined ? { menuDescription: d.menuDescription?.trim() || null } : {}),
        ...(d.specialNotes !== undefined ? { specialNotes: d.specialNotes?.trim() || null } : {}),
        ...(d.photoUrl !== undefined ? { photoUrl: d.photoUrl || null } : {}),
        ...(d.portionsPlanned !== undefined ? { portionsPlanned: d.portionsPlanned } : {}),
        ...(d.portionsActual !== undefined ? { portionsActual: d.portionsActual } : {}),
        ...(d.status ? { status: d.status } : {}),
        ...(d.verificationNotes !== undefined ? { verificationNotes: d.verificationNotes } : {}),
        ...(d.notes !== undefined ? { notes: d.notes } : {}),
        ...(d.status === "VERIFIED" || d.status === "REJECTED"
          ? { verifiedById: user.userId, verifiedAt: new Date() }
          : {}),
      },
      include: {
        kitchen: { include: { sppg: true } },
        targetGroup: true,
        createdBy: { select: { id: true, name: true, role: true } },
        verifiedBy: { select: { id: true, name: true, role: true } },
        items: true,
      },
    });

    return NextResponse.json({ log: updated });
  } catch (error) {
    console.error("PATCH kitchen-logs/[id] error:", error);
    return NextResponse.json({ error: "Gagal memperbarui catatan" }, { status: 400 });
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await context.params;
  const existing = await prisma.kitchenDailyLog.findUnique({
    where: { id },
    include: { kitchen: true },
  });
  if (!existing) return NextResponse.json({ error: "Catatan tidak ditemukan" }, { status: 404 });

  if (user.sppgId && user.role !== "ADMIN_PUSAT" && existing.kitchen.sppgId !== user.sppgId) {
    return NextResponse.json({ error: "Akses ditolak untuk SPPG lain" }, { status: 403 });
  }

  // Catatan terverifikasi dapat dihapus oleh Admin Pusat dan Ahli Gizi (AG)
  if (existing.status === "VERIFIED" && !canEditOrDeleteVerifiedLogs(user.role)) {
    return NextResponse.json(
      { error: "Catatan gizi yang sudah terverifikasi hanya dapat dihapus oleh Admin Pusat atau Ahli Gizi (AG)" },
      { status: 403 }
    );
  }

  // Auditor tidak boleh menghapus log apa pun
  if (user.role === "AUDITOR") {
    return NextResponse.json({ error: "Auditor hanya memiliki akses baca" }, { status: 403 });
  }

  await prisma.kitchenDailyLog.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
