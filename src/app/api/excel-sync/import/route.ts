import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { canCreateKitchenLogs, canManageFoodAndRecipes, canManageOrganizations, getSessionUser } from "@/lib/auth";
import { extractCellText, parseExcelDate, parseNumericCell, type SyncEntityType } from "@/lib/excel-sync";
import { evaluateAkgCompliance, type MealTime } from "@/lib/nutrition-engine";
import type { FoodCategory, FoodSource } from "@prisma/client";

const VALID_CATEGORIES = new Set<string>([
  "SEREALIA", "UMBI", "KACANG", "SAYUR", "BUAH",
  "HEWANI_DAGING", "HEWANI_IKAN", "HEWANI_TELUR", "SUSU",
  "MINYAK_LEMAK", "GULA_BUMBU", "KEMASAN_ING", "LAINNYA",
]);
const VALID_SOURCES = new Set<string>(["TKPI", "DKBM", "CUSTOM_ING", "FATSECRET"]);

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const entityType = (formData.get("type") as SyncEntityType) || "foods";
    const sheetName = formData.get("sheetName") as string | null;
    const headerRowNumber = Number(formData.get("headerRowNumber") || 1);
    const mappingRaw = formData.get("mapping") as string | null;

    if (!file || !mappingRaw) {
      return NextResponse.json({ error: "File Excel dan pemetaan kolom wajib diisi" }, { status: 400 });
    }

    if (entityType === "foods" && !canManageFoodAndRecipes(user.role)) {
      return NextResponse.json({ error: "Role Anda tidak memiliki izin sinkronisasi Master Bahan" }, { status: 403 });
    }
    if (entityType === "organizations" && !canManageOrganizations(user.role)) {
      return NextResponse.json({ error: "Role Anda tidak memiliki izin sinkronisasi SPPG & Dapur" }, { status: 403 });
    }
    if (entityType === "kitchen_logs" && !canCreateKitchenLogs(user.role)) {
      return NextResponse.json({ error: "Role Anda tidak memiliki izin sinkronisasi Catatan Dapur" }, { status: 403 });
    }

    const mapping = JSON.parse(mappingRaw) as Record<string, string>;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await file.arrayBuffer());
    const ws = (sheetName && wb.getWorksheet(sheetName)) || wb.worksheets[0];
    if (!ws) return NextResponse.json({ error: "Worksheet tidak ditemukan" }, { status: 400 });

    // Build header -> colIndex map
    const headerColMap = new Map<string, number>();
    const hRow = ws.getRow(headerRowNumber);
    hRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const text = extractCellText(cell.value);
      if (text) headerColMap.set(text, colNumber);
    });

    const getVal = (row: ExcelJS.Row, fieldKey: string): unknown => {
      const header = mapping[fieldKey];
      if (!header) return null;
      const col = headerColMap.get(header);
      if (!col) return null;
      const raw: unknown = row.getCell(col).value;
      if (raw && typeof raw === "object" && "result" in (raw as Record<string, unknown>)) {
        return (raw as { result: unknown }).result;
      }
      return raw;
    };

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: string[] = [];

    if (entityType === "foods") {
      for (let r = headerRowNumber + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const name = extractCellText(getVal(row, "name"));
        if (!name) continue;

        const rawCode = extractCellText(getVal(row, "code"));
        const code = (rawCode || `XLS-${Date.now().toString().slice(-5)}-${r}`).toUpperCase();
        const rawCat = extractCellText(getVal(row, "category")).toUpperCase();
        const rawSrc = extractCellText(getVal(row, "source")).toUpperCase();
        const category = (VALID_CATEGORIES.has(rawCat) ? rawCat : "LAINNYA") as FoodCategory;
        const source = (VALID_SOURCES.has(rawSrc) ? rawSrc : "TKPI") as FoodSource;

        const data = {
          name,
          category,
          source,
          sppgId: user.role === "ADMIN_PUSAT" ? null : user.sppgId,
          bddPct: Math.min(100, Math.max(1, parseNumericCell(getVal(row, "bddPct"), 100))),
          rawToCookedFactor: Math.max(0.1, parseNumericCell(getVal(row, "rawToCookedFactor"), 1.0)),
          energi: parseNumericCell(getVal(row, "energi"), 0),
          protein: parseNumericCell(getVal(row, "protein"), 0),
          lemak: parseNumericCell(getVal(row, "lemak"), 0),
          karbohidrat: parseNumericCell(getVal(row, "karbohidrat"), 0),
          serat: parseNumericCell(getVal(row, "serat"), 0),
          kalsium: parseNumericCell(getVal(row, "kalsium"), 0),
          besi: parseNumericCell(getVal(row, "besi"), 0),
          natrium: parseNumericCell(getVal(row, "natrium"), 0),
          zinc: parseNumericCell(getVal(row, "zinc"), 0),
          vitA: parseNumericCell(getVal(row, "vitA"), 0),
          vitC: parseNumericCell(getVal(row, "vitC"), 0),
        };

        const exists = await prisma.foodItem.findUnique({ where: { code } });
        if (exists) {
          await prisma.foodItem.update({ where: { code }, data });
          updated++;
        } else {
          await prisma.foodItem.create({ data: { code, ...data } });
          created++;
        }
      }
    } else if (entityType === "organizations") {
      for (let r = headerRowNumber + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const sppgCode = extractCellText(getVal(row, "sppgCode")).toUpperCase();
        const sppgName = extractCellText(getVal(row, "sppgName"));
        if (!sppgCode || !sppgName) continue;

        const existingSppg = await prisma.sppg.findUnique({ where: { code: sppgCode } });
        const sppgData = {
          name: sppgName,
          region: extractCellText(getVal(row, "region")) || "Indonesia",
          address: extractCellText(getVal(row, "sppgAddress")) || "-",
          headName: extractCellText(getVal(row, "headName")) || "Kepala SPPG",
          nutritionistName: extractCellText(getVal(row, "nutritionistName")) || "Ahli Gizi SPPG",
        };

        const sppg = existingSppg
          ? await prisma.sppg.update({ where: { code: sppgCode }, data: sppgData })
          : await prisma.sppg.create({ data: { code: sppgCode, ...sppgData } });

        if (existingSppg) updated++;
        else created++;

        const kitchenCode = extractCellText(getVal(row, "kitchenCode")).toUpperCase();
        const kitchenName = extractCellText(getVal(row, "kitchenName"));
        if (kitchenCode && kitchenName) {
          const kExists = await prisma.kitchen.findUnique({ where: { code: kitchenCode } });
          const kData = {
            sppgId: sppg.id,
            name: kitchenName,
            address: sppgData.address,
            picName: extractCellText(getVal(row, "kitchenPic")) || "PIC Dapur",
            dailyCapacity: Math.max(50, Math.round(parseNumericCell(getVal(row, "dailyCapacity"), 1000))),
          };
          if (kExists) {
            await prisma.kitchen.update({ where: { code: kitchenCode }, data: kData });
          } else {
            await prisma.kitchen.create({ data: { code: kitchenCode, ...kData } });
          }
        }
      }
    } else if (entityType === "kitchen_logs") {
      const [allKitchens, allTargets] = await Promise.all([
        prisma.kitchen.findMany(),
        prisma.targetGroup.findMany(),
      ]);

      for (let r = headerRowNumber + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const dateStr = parseExcelDate(getVal(row, "logDate"));
        const kitchenKey = extractCellText(getVal(row, "kitchenCodeOrName"));
        const menuTitle = extractCellText(getVal(row, "menuTitle"));
        if (!dateStr && !kitchenKey && !menuTitle) continue;

        if (!dateStr || !kitchenKey || !menuTitle) {
          errors.push(`Baris ${r}: tanggal, dapur, atau nama menu kosong/tidak valid`);
          skipped++;
          continue;
        }

        const kLower = kitchenKey.toLowerCase();
        const kitchen = allKitchens.find(
          (k) => k.code.toLowerCase() === kLower || k.name.toLowerCase().includes(kLower) || kLower.includes(k.name.toLowerCase())
        );
        if (!kitchen) {
          errors.push(`Baris ${r}: Dapur "${kitchenKey}" tidak ditemukan di master`);
          skipped++;
          continue;
        }

        const tgRaw = extractCellText(getVal(row, "targetGroup")).toLowerCase();
        const isSmallLabel =
          tgRaw.includes("kecil") ||
          tgRaw === "pk" ||
          tgRaw.includes("balita") ||
          tgRaw.includes("paud") ||
          tgRaw.includes("tk") ||
          tgRaw.includes("1-3") ||
          tgRaw.includes("1_3");
        const targetGroup =
          allTargets.find(
            (t) =>
              t.code.toLowerCase() === tgRaw ||
              t.name.toLowerCase().includes(tgRaw) ||
              tgRaw.includes(t.code.toLowerCase())
          ) ||
          allTargets.find((t) => t.code === (isSmallLabel ? "PORSI_KECIL" : "PORSI_BESAR")) ||
          allTargets[0];

        const mealRaw = extractCellText(getVal(row, "mealTime")).toUpperCase();
        const mealTime: MealTime = mealRaw.includes("PAGI")
          ? "MAKAN_PAGI"
          : mealRaw.includes("SELING")
          ? "SELINGAN"
          : "MAKAN_SIANG";

        const portionsActual = Math.max(1, Math.round(parseNumericCell(getVal(row, "portionsActual"), 100)));
        const portionsPlanned = Math.max(1, Math.round(parseNumericCell(getVal(row, "portionsPlanned"), portionsActual)));

        const nutrients = {
          energi: parseNumericCell(getVal(row, "energi"), 0),
          protein: parseNumericCell(getVal(row, "protein"), 0),
          lemak: parseNumericCell(getVal(row, "lemak"), 0),
          karbohidrat: parseNumericCell(getVal(row, "karbohidrat"), 0),
          serat: parseNumericCell(getVal(row, "serat"), 0),
          kalsium: parseNumericCell(getVal(row, "kalsium"), 0),
          besi: parseNumericCell(getVal(row, "besi"), 0),
          natrium: 0,
          zinc: 0,
          vitA: 0,
          vitC: 0,
        };

        const cmp = evaluateAkgCompliance(nutrients, targetGroup, mealTime);

        await prisma.kitchenDailyLog.create({
          data: {
            kitchenId: kitchen.id,
            logDate: new Date(`${dateStr}T00:00:00Z`),
            mealTime,
            targetGroupId: targetGroup.id,
            menuTitle,
            portionsPlanned,
            portionsActual,
            status: "SUBMITTED",
            notes: extractCellText(getVal(row, "notes")) || `Disinkronkan dari Excel (${file.name})`,
            createdById: user.userId,
            snapEnergi: nutrients.energi,
            snapProtein: nutrients.protein,
            snapLemak: nutrients.lemak,
            snapKarbo: nutrients.karbohidrat,
            snapSerat: nutrients.serat,
            snapKalsium: nutrients.kalsium,
            snapBesi: nutrients.besi,
            snapTargetEnergi: cmp.targets.energi,
            snapTargetProtein: cmp.targets.protein,
            snapTargetLemak: cmp.targets.lemak,
            snapTargetKarbo: cmp.targets.karbohidrat,
            snapTargetSerat: cmp.targets.serat,
            pctAkgEnergi: cmp.percentages.energi,
            pctAkgProtein: cmp.percentages.protein,
            pctAkgLemak: cmp.percentages.lemak,
            pctAkgKarbo: cmp.percentages.karbohidrat,
            complianceStatus: cmp.complianceStatus,
          },
        });
        created++;
      }
    }

    return NextResponse.json({ created, updated, skipped, errors });
  } catch (error) {
    console.error("Import Excel error:", error);
    return NextResponse.json(
      { error: "Gagal menyinkronkan data Excel ke database" },
      { status: 500 }
    );
  }
}
