import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  assertValidDriveId,
  listSpreadsheetTabs,
  readSpreadsheetRangesBatch,
} from "@/lib/google-cli";
import {
  isDailyMenuTab,
  parseKitchenMenuSheet,
  type FoodCandidate,
} from "@/lib/drive-menu-parser";
import { calculateMenuNutrition, type WeightInputMode } from "@/lib/nutrition-engine";

const bulkVerifySchema = z.object({
  spreadsheetId: z.string().min(5),
  spreadsheetName: z.string().default(""),
  kitchenId: z.string().min(1),
  cutoffDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal batas harus YYYY-MM-DD"),
  targetGroupBesarId: z.string().optional(),
  targetGroupKecilId: z.string().optional(),
  overwriteExisting: z.boolean().default(false),
});

/**
 * Verifikasi otomatis seluruh tab menu harian yang sudah terlewat periodenya (tanggal <= cutoffDate)
 * dari 1 spreadsheet Google Drive dapur sekaligus menggunakan batchGet.
 * Khusus Admin Pusat.
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json(
      { error: "Verifikasi otomatis periode terlewat hanya dapat dilakukan oleh Admin Pusat" },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const parsedReq = bulkVerifySchema.safeParse(body);
    if (!parsedReq.success) {
      return NextResponse.json(
        { error: parsedReq.error.issues[0]?.message || "Parameter verifikasi massal tidak valid" },
        { status: 400 }
      );
    }

    const {
      spreadsheetId: rawId,
      spreadsheetName,
      kitchenId,
      cutoffDate,
      targetGroupBesarId,
      targetGroupKecilId,
      overwriteExisting,
    } = parsedReq.data;

    const spreadsheetId = assertValidDriveId(rawId);

    // 1. Cek akses dapur (RBAC: Kepala SPPG / AG hanya untuk SPPG sendiri)
    const kitchen = await prisma.kitchen.findUnique({ where: { id: kitchenId } });
    if (!kitchen) {
      return NextResponse.json({ error: "Dapur tidak ditemukan" }, { status: 404 });
    }
    if (user.role !== "ADMIN_PUSAT" && user.sppgId && kitchen.sppgId !== user.sppgId) {
      return NextResponse.json({ error: "Tidak memiliki izin untuk dapur ini" }, { status: 403 });
    }

    // 2. Ambil daftar tab harian, master bahan pangan, dan target group paralel
    const [allTabs, rawFoods, targetGroups, existingLogs] = await Promise.all([
      listSpreadsheetTabs(spreadsheetId),
      prisma.foodItem.findMany({
        include: { urtConversions: { select: { unitName: true, gramsPerUnit: true } } },
      }),
      prisma.targetGroup.findMany({ orderBy: { sortOrder: "asc" } }),
      prisma.kitchenDailyLog.findMany({
        where: { kitchenId },
        select: { id: true, logDate: true, menuTitle: true },
      }),
    ]);

    const dailyTabs = allTabs.filter((t) => isDailyMenuTab(t.title));
    if (dailyTabs.length === 0) {
      return NextResponse.json({
        spreadsheetName,
        totalDailyTabs: 0,
        verifiedDays: 0,
        createdLogs: 0,
        skippedDuplicate: 0,
        skippedFuture: 0,
        skippedEmpty: 0,
      });
    }

    const tgBesar =
      (targetGroupBesarId && targetGroups.find((g) => g.id === targetGroupBesarId)) ||
      targetGroups.find((g) => g.code === "PORSI_BESAR") ||
      targetGroups[0];
    const tgKecil =
      (targetGroupKecilId && targetGroups.find((g) => g.id === targetGroupKecilId)) ||
      targetGroups.find((g) => g.code === "PORSI_KECIL") ||
      targetGroups[targetGroups.length - 1];

    const foodCandidates: FoodCandidate[] = rawFoods.map((f) => ({
      ...f,
      urtConversions: f.urtConversions,
    }));
    const foodMap = new Map(rawFoods.map((f) => [f.id, f]));

    // Indeks log yang sudah ada: key = "YYYY-MM-DD|Porsi Besar" atau "YYYY-MM-DD|Porsi Kecil"
    const existingSet = new Set<string>();
    for (const l of existingLogs) {
      const iso = l.logDate.toISOString().slice(0, 10);
      if (l.menuTitle.startsWith("[Porsi Besar]")) existingSet.add(`${iso}|Porsi Besar`);
      if (l.menuTitle.startsWith("[Porsi Kecil]")) existingSet.add(`${iso}|Porsi Kecil`);
    }

    // 3. Baca seluruh tab harian sekaligus via 1 HTTP request batchGet
    const ranges = dailyTabs.map((t) => `'${t.title.replace(/'/g, "''")}'!A1:O65`);
    const allTabRows = await readSpreadsheetRangesBatch(spreadsheetId, ranges);

    let verifiedDays = 0;
    let createdLogs = 0;
    let skippedDuplicate = 0;
    let skippedFuture = 0;
    let skippedEmpty = 0;

    for (let idx = 0; idx < dailyTabs.length; idx++) {
      const tab = dailyTabs[idx];
      const rows = allTabRows[idx] || [];
      if (rows.length < 5) {
        skippedEmpty++;
        continue;
      }

      const parsedSheet = parseKitchenMenuSheet({
        sheetName: tab.title,
        spreadsheetTitle: spreadsheetName,
        rows,
        foods: foodCandidates,
      });

      // Lewati tanggal mendatang (setelah cutoffDate)
      if (parsedSheet.inferredDate > cutoffDate) {
        skippedFuture++;
        continue;
      }

      const allergyItems = parsedSheet.ingredients.filter((it) => it.allocationTag === "KHUSUS_ALERGI");
      const specialNotesAuto =
        allergyItems.length > 0
          ? `Substitusi Khusus Alergi: ${allergyItems.map((a) => a.bahanRaw).join(", ")}`
          : null;

      // Bahan utama + bumbu wajib (Minyak, Tepung, dll). Bumbu pelengkap opsional tidak dimasukkan otomatis
      const matchedItems = parsedSheet.ingredients.filter(
        (it) =>
          it.matchedFoodId &&
          foodMap.has(it.matchedFoodId) &&
          it.allocationTag !== "KHUSUS_ALERGI" &&
          (!it.isSeasoning || it.isMandatorySeasoning)
      );
      if (matchedItems.length === 0) {
        skippedEmpty++;
        continue;
      }

      const targetDate = new Date(`${parsedSheet.inferredDate}T00:00:00Z`);
      let savedAnyForDay = false;
      let duplicateForDay = 0;

      const saveVariant = async (
        variantLabel: "Porsi Besar" | "Porsi Kecil",
        targetGroup: typeof tgBesar,
        portions: number,
        getGrams: (it: (typeof matchedItems)[number]) => number
      ) => {
        const dupKey = `${parsedSheet.inferredDate}|${variantLabel}`;
        if (!overwriteExisting && existingSet.has(dupKey)) {
          duplicateForDay++;
          return;
        }

        const activeItems = matchedItems
          .map((it) => ({
            ...it,
            qty: getGrams(it),
            food: foodMap.get(it.matchedFoodId!),
          }))
          .filter((it) => it.food && it.qty > 0);

        if (activeItems.length === 0) return;

        const calc = calculateMenuNutrition({
          ingredients: activeItems.map((it) => ({
            food: it.food!,
            inputMode: it.suggestedInputMode as WeightInputMode,
            quantity: it.qty,
            componentType: it.menuGroup,
            notes: it.agNote || `Sumber sheet: ${it.bahanRaw}`,
          })),
          yieldPortions: 1,
          portionMultiplier: 1,
          recipeOilAbsorptionPct: 0,
          targetGroup,
        });

        if (overwriteExisting) {
          await prisma.kitchenDailyLog.deleteMany({
            where: {
              kitchenId,
              logDate: targetDate,
              menuTitle: { startsWith: `[${variantLabel}]` },
            },
          });
        }

        const safePortions = Math.max(1, portions || 100);
        await prisma.kitchenDailyLog.create({
          data: {
            kitchenId,
            logDate: targetDate,
            mealTime: "MAKAN_SIANG",
            targetGroupId: targetGroup.id,
            menuTitle: `[${variantLabel}] ${parsedSheet.menuTitleSummary}`,
            specialNotes: specialNotesAuto,
            portionsPlanned: safePortions,
            portionsActual: safePortions,
            status: "VERIFIED",
            notes: `Verifikasi otomatis periode terlewat dari Google Drive: "${spreadsheetName}" (Tab: ${tab.title}).`,
            verificationNotes: `Terverifikasi massal oleh ${user.name} (Standar Juknis BGN 1× makan/hari).`,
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

        existingSet.add(dupKey);
        createdLogs++;
        savedAnyForDay = true;
      };

      await saveVariant(
        "Porsi Besar",
        tgBesar,
        parsedSheet.porsiBesar.totalPorsi,
        (it) => it.gramsBesar
      );
      await saveVariant(
        "Porsi Kecil",
        tgKecil,
        parsedSheet.porsiKecil.totalPorsi,
        (it) => it.gramsKecil
      );

      if (savedAnyForDay) {
        verifiedDays++;
      } else if (duplicateForDay > 0) {
        skippedDuplicate++;
      } else {
        skippedEmpty++;
      }
    }

    return NextResponse.json({
      spreadsheetName,
      totalDailyTabs: dailyTabs.length,
      verifiedDays,
      createdLogs,
      skippedDuplicate,
      skippedFuture,
      skippedEmpty,
    });
  } catch (error) {
    console.error("Bulk verify drive spreadsheet error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Gagal melakukan verifikasi massal spreadsheet menu",
      },
      { status: 500 }
    );
  }
}
