import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { round1 } from "@/lib/nutrition-engine";
import { COMPLIANCE_LABELS, LOG_STATUS_LABELS, MEAL_TIME_SHORT_LABELS } from "@/lib/constants";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const sppgId = scopeSppgFilter(user, searchParams.get("sppgId"));
  const startDate = searchParams.get("startDate") || "2026-12-01";
  const endDate = searchParams.get("endDate") || "2026-12-31";
  const onlyVerified = searchParams.get("onlyVerified") === "true";

  const sppg = sppgId
    ? await prisma.sppg.findUnique({
        where: { id: sppgId },
        include: { kitchens: { orderBy: { code: "asc" } } },
      })
    : await prisma.sppg.findFirst({
        orderBy: { code: "asc" },
        include: { kitchens: { orderBy: { code: "asc" } } },
      });

  if (!sppg) {
    return NextResponse.json({ error: "SPPG tidak ditemukan" }, { status: 404 });
  }

  const logs = await prisma.kitchenDailyLog.findMany({
    where: {
      kitchen: { sppgId: sppg.id },
      logDate: {
        gte: new Date(`${startDate}T00:00:00Z`),
        lte: new Date(`${endDate}T23:59:59Z`),
      },
      ...(onlyVerified ? { status: "VERIFIED" } : {}),
    },
    include: {
      kitchen: true,
      targetGroup: true,
      verifiedBy: { select: { name: true } },
      items: true,
    },
    orderBy: [{ logDate: "asc" }, { kitchen: { code: "asc" } }],
  });

  const avg = (nums: number[]) => (nums.length ? round1(nums.reduce((a, b) => a + b, 0) / nums.length) : 0);

  const wb = new ExcelJS.Workbook();
  wb.creator = "AppGizi SPPG";
  wb.created = new Date();

  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F5132" },
  };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
  const borderThin: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FFD1D5DB" } },
    left: { style: "thin", color: { argb: "FFD1D5DB" } },
    bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
    right: { style: "thin", color: { argb: "FFD1D5DB" } },
  };

  // === SHEET 1: RINGKASAN SPPG ===
  const s1 = wb.addWorksheet("Ringkasan SPPG");
  s1.mergeCells("A1:H1");
  s1.getCell("A1").value = `LAPORAN PERIODIK PEMENUHAN GIZI — ${sppg.name.toUpperCase()}`;
  s1.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF0F5132" } };

  s1.mergeCells("A2:H2");
  s1.getCell("A2").value = `${sppg.address} | Kode: ${sppg.code} | Periode: ${startDate} s.d. ${endDate}`;
  s1.getCell("A2").font = { italic: true, size: 10, color: { argb: "FF4B5563" } };

  s1.addRow([]);
  s1.addRow(["Kepala SPPG", sppg.headName, "", "Ahli Gizi PJ", sppg.nutritionistName]);
  s1.addRow([
    "Total Catatan Produksi",
    logs.length,
    "",
    "Total Porsi Tersaji",
    logs.reduce((a, l) => a + l.portionsActual, 0),
  ]);
  s1.addRow([
    "Rata-rata % AKG Energi",
    `${avg(logs.map((l) => l.pctAkgEnergi))}%`,
    "",
    "Rata-rata % AKG Protein",
    `${avg(logs.map((l) => l.pctAkgProtein))}%`,
  ]);
  s1.addRow([
    "Tingkat Kepatuhan Standar",
    `${logs.length ? round1((logs.filter((l) => l.complianceStatus === "MEMENUHI").length / logs.length) * 100) : 0}%`,
    "",
    "Filter Status",
    onlyVerified ? "Hanya Terverifikasi" : "Semua Catatan",
  ]);
  s1.addRow([]);

  const kHeader = s1.addRow([
    "Kode Dapur",
    "Nama Dapur",
    "Penanggung Jawab",
    "Jumlah Log",
    "Total Porsi Aktual",
    "Rata-rata Energi (kkal)",
    "Rata-rata % AKG Energi",
    "Rata-rata % AKG Protein",
  ]);
  kHeader.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.border = borderThin;
  });

  for (const k of sppg.kitchens) {
    const kLogs = logs.filter((l) => l.kitchenId === k.id);
    const row = s1.addRow([
      k.code,
      k.name,
      k.picName,
      kLogs.length,
      kLogs.reduce((a, l) => a + l.portionsActual, 0),
      avg(kLogs.map((l) => l.snapEnergi)),
      `${avg(kLogs.map((l) => l.pctAkgEnergi))}%`,
      `${avg(kLogs.map((l) => l.pctAkgProtein))}%`,
    ]);
    row.eachCell((cell) => {
      cell.border = borderThin;
    });
  }

  s1.columns = [
    { width: 22 }, { width: 26 }, { width: 22 }, { width: 16 },
    { width: 20 }, { width: 22 }, { width: 22 }, { width: 22 },
  ];

  // === SHEET 2: LOG GIZI HARIAN ===
  const s2 = wb.addWorksheet("Log Gizi Harian");
  const s2Header = s2.addRow([
    "Tanggal", "Dapur", "Waktu Makan", "Kelompok Sasaran", "Menu",
    "Porsi Rencana", "Porsi Aktual",
    "Energi (kkal)", "Target Energi", "% AKG Energi",
    "Protein (g)", "Target Protein", "% AKG Protein",
    "Lemak (g)", "Karbo (g)", "Serat (g)",
    "Kalsium (mg)", "Zat Besi (mg)", "Natrium (mg)", "Zinc (mg)", "Vit A (mcg)", "Vit C (mg)",
    "Kepatuhan", "Status Verifikasi",
  ]);
  s2Header.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.border = borderThin;
  });

  for (const l of logs) {
    const row = s2.addRow([
      l.logDate.toISOString().slice(0, 10),
      l.kitchen.name,
      MEAL_TIME_SHORT_LABELS[l.mealTime] || l.mealTime,
      l.targetGroup.name,
      l.menuTitle,
      l.portionsPlanned,
      l.portionsActual,
      l.snapEnergi,
      l.snapTargetEnergi,
      `${l.pctAkgEnergi}%`,
      l.snapProtein,
      l.snapTargetProtein,
      `${l.pctAkgProtein}%`,
      l.snapLemak,
      l.snapKarbo,
      l.snapSerat,
      l.snapKalsium,
      l.snapBesi,
      l.snapNatrium,
      l.snapZinc,
      l.snapVitA,
      l.snapVitC,
      COMPLIANCE_LABELS[l.complianceStatus] || l.complianceStatus,
      LOG_STATUS_LABELS[l.status] || l.status,
    ]);
    row.eachCell((cell) => {
      cell.border = borderThin;
    });
  }
  s2.columns.forEach((col, i) => {
    col.width = i === 4 ? 42 : i === 1 || i === 3 ? 22 : 14;
  });

  // === SHEET 3: RINCIAN BAHAN & BDD ===
  const s3 = wb.addWorksheet("Rincian Bahan & BDD");
  const s3Header = s3.addRow([
    "Tanggal", "Dapur", "Kelompok Sasaran", "Bahan Pangan", "Sumber",
    "Mode Input", "Jumlah Input", "BDD (%)", "Gram Efektif BDD", "Serapan Minyak (g)",
    "Energi (kkal)", "Protein (g)", "Lemak (g)", "Karbo (g)", "Serat (g)", "Fe (mg)", "Kalsium (mg)",
  ]);
  s3Header.eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.border = borderThin;
  });

  for (const l of logs) {
    for (const item of l.items) {
      const row = s3.addRow([
        l.logDate.toISOString().slice(0, 10),
        l.kitchen.name,
        l.targetGroup.name,
        item.foodNameSnap,
        item.foodSourceSnap,
        item.inputMode,
        item.urtUnitName ? `${item.quantity} ${item.urtUnitName}` : `${item.quantity} g`,
        item.bddPctSnap,
        item.effectiveGrams,
        item.oilAbsorptionGrams,
        item.energi,
        item.protein,
        item.lemak,
        item.karbohidrat,
        item.serat,
        item.besi,
        item.kalsium,
      ]);
      row.eachCell((cell) => {
        cell.border = borderThin;
      });
    }
  }
  s3.columns.forEach((col, i) => {
    col.width = i === 3 ? 32 : i === 1 || i === 2 ? 22 : 15;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const filename = `Laporan_Gizi_${sppg.code}_${startDate}_sd_${endDate}.xlsx`;

  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
