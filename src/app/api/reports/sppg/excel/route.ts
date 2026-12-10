import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { round1 } from "@/lib/nutrition-engine";
import { LOG_STATUS_LABELS } from "@/lib/constants";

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
      items: { orderBy: { energi: "desc" } },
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

  // === SHEET 1: RINGKASAN SPPG (TANPA TARGET, GIZI LENGKAP) ===
  const s1 = wb.addWorksheet("Ringkasan SPPG");
  s1.mergeCells("A1:K1");
  s1.getCell("A1").value = `LAPORAN PERIODIK KANDUNGAN GIZI MENU — ${sppg.name.toUpperCase()}`;
  s1.getCell("A1").font = { bold: true, size: 14, color: { argb: "FF0F5132" } };

  s1.mergeCells("A2:K2");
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
    "Rata-rata Energi (kkal)",
    avg(logs.map((l) => l.snapEnergi)),
    "",
    "Rata-rata Protein (g)",
    avg(logs.map((l) => l.snapProtein)),
    "",
    "Rata-rata Lemak (g)",
    avg(logs.map((l) => l.snapLemak)),
  ]);
  s1.addRow([
    "Rata-rata Karbohidrat (g)",
    avg(logs.map((l) => l.snapKarbo)),
    "",
    "Rata-rata Serat (g)",
    avg(logs.map((l) => l.snapSerat)),
    "",
    "Filter Status",
    onlyVerified ? "Hanya Terverifikasi" : "Semua Catatan",
  ]);
  s1.addRow([
    "Rata-rata Vit A (mcg)",
    avg(logs.map((l) => l.snapVitA)),
    "",
    "Rata-rata Vit B1/B2/B3 (mg)",
    `${avg(logs.map((l) => l.snapVitB1))} / ${avg(logs.map((l) => l.snapVitB2))} / ${avg(logs.map((l) => l.snapVitB3))}`,
    "",
    "Rata-rata Vit C (mg)",
    avg(logs.map((l) => l.snapVitC)),
  ]);
  s1.addRow([]);

  const kHeader = s1.addRow([
    "Kode Dapur",
    "Nama Dapur",
    "Penanggung Jawab",
    "Jumlah Menu",
    "Total Porsi Aktual",
    "Energi (kkal)",
    "Protein (g)",
    "Lemak (g)",
    "Karbohidrat (g)",
    "Serat (g)",
    "Vit C (mg)",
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
      avg(kLogs.map((l) => l.snapProtein)),
      avg(kLogs.map((l) => l.snapLemak)),
      avg(kLogs.map((l) => l.snapKarbo)),
      avg(kLogs.map((l) => l.snapSerat)),
      avg(kLogs.map((l) => l.snapVitC)),
    ]);
    row.eachCell((cell) => {
      cell.border = borderThin;
    });
  }

  s1.columns = [
    { width: 22 }, { width: 26 }, { width: 22 }, { width: 15 },
    { width: 18 }, { width: 15 }, { width: 14 }, { width: 14 },
    { width: 16 }, { width: 14 }, { width: 14 },
  ];

  // === SHEET 2: LOG GIZI HARIAN (TANPA TARGET, GIZI LENGKAP + VITAMIN) ===
  const s2 = wb.addWorksheet("Log Gizi Harian");
  const s2Header = s2.addRow([
    "Tanggal", "Dapur", "Kelompok Porsi", "Menu", "Deskripsi Menu", "Catatan Khusus (Alergi/Balita)",
    "Porsi Rencana", "Porsi Aktual",
    "Energi (kkal)", "Protein (g)", "Lemak (g)", "Karbohidrat (g)", "Serat (g)",
    "Kalsium (mg)", "Zat Besi (mg)", "Natrium (mg)", "Zinc (mg)",
    "Vit A (mcg)", "Vit B1 (mg)", "Vit B2 (mg)", "Vit B3 (mg)", "Vit C (mg)",
    "Status Verifikasi",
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
      l.targetGroup.name,
      l.menuTitle,
      l.menuDescription || "-",
      l.specialNotes || "-",
      l.portionsPlanned,
      l.portionsActual,
      l.snapEnergi,
      l.snapProtein,
      l.snapLemak,
      l.snapKarbo,
      l.snapSerat,
      l.snapKalsium,
      l.snapBesi,
      l.snapNatrium,
      l.snapZinc,
      l.snapVitA,
      l.snapVitB1,
      l.snapVitB2,
      l.snapVitB3,
      l.snapVitC,
      LOG_STATUS_LABELS[l.status] || l.status,
    ]);
    row.eachCell((cell) => {
      cell.border = borderThin;
    });
  }
  s2.columns.forEach((col, i) => {
    col.width = i === 3 ? 38 : i === 4 || i === 5 ? 30 : i === 1 || i === 2 ? 22 : 14;
  });

  // === SHEET 3: RINCIAN BAHAN & BDD ===
  const s3 = wb.addWorksheet("Rincian Bahan & BDD");
  const s3Header = s3.addRow([
    "Tanggal", "Dapur", "Menu", "Kelompok Porsi", "Bahan Pangan", "Sumber",
    "Mode Input", "Jumlah Input", "BDD (%)", "Gram Efektif BDD",
    "Energi (kkal)", "Protein (g)", "Lemak (g)", "Karbo (g)", "Serat (g)",
    "Kalsium (mg)", "Fe (mg)", "Vit A (mcg)", "Vit B1 (mg)", "Vit B2 (mg)", "Vit B3 (mg)", "Vit C (mg)",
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
        l.menuTitle,
        l.targetGroup.name,
        item.foodNameSnap,
        item.foodSourceSnap,
        item.inputMode,
        item.urtUnitName ? `${item.quantity} ${item.urtUnitName}` : `${item.quantity} g`,
        item.bddPctSnap,
        item.effectiveGrams,
        item.energi,
        item.protein,
        item.lemak,
        item.karbohidrat,
        item.serat,
        item.kalsium,
        item.besi,
        item.vitA,
        item.vitB1,
        item.vitB2,
        item.vitB3,
        item.vitC,
      ]);
      row.eachCell((cell) => {
        cell.border = borderThin;
      });
    }
  }
  s3.columns.forEach((col, i) => {
    col.width = i === 2 || i === 4 ? 32 : i === 1 || i === 3 ? 22 : 14;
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
