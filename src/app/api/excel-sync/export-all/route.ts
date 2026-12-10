import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Sinkronisasi Excel hanya dapat diakses oleh Admin Pusat" }, { status: 403 });
  }

  const sppgId = scopeSppgFilter(user);

  const [sppgs, foods, logs] = await Promise.all([
    prisma.sppg.findMany({
      where: sppgId ? { id: sppgId } : undefined,
      include: { kitchens: { orderBy: { code: "asc" } } },
      orderBy: { code: "asc" },
    }),
    prisma.foodItem.findMany({ orderBy: [{ source: "asc" }, { name: "asc" }] }),
    prisma.kitchenDailyLog.findMany({
      where: sppgId ? { kitchen: { sppgId } } : undefined,
      include: { kitchen: { include: { sppg: true } }, targetGroup: true },
      orderBy: { logDate: "desc" },
      take: 500,
    }),
  ]);

  const wb = new ExcelJS.Workbook();
  wb.creator = "AppGizi SPPG";
  const fill: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F5132" } };
  const font: Partial<ExcelJS.Font> = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };

  // Sheet 1: SPPG & Dapur
  const s1 = wb.addWorksheet("SPPG_dan_Dapur");
  const h1 = s1.addRow([
    "Kode SPPG", "Nama SPPG", "Wilayah", "Alamat SPPG", "Kepala SPPG", "Ahli Gizi PJ",
    "Kode Dapur", "Nama Dapur", "PIC Dapur", "Kapasitas Porsi/Hari",
  ]);
  h1.eachCell((c) => { c.fill = fill; c.font = font; });
  for (const s of sppgs) {
    if (s.kitchens.length === 0) {
      s1.addRow([s.code, s.name, s.region, s.address, s.headName, s.nutritionistName, "", "", "", ""]);
    } else {
      for (const k of s.kitchens) {
        s1.addRow([s.code, s.name, s.region, s.address, s.headName, s.nutritionistName, k.code, k.name, k.picName, k.dailyCapacity]);
      }
    }
  }
  s1.columns.forEach((col) => { col.width = 22; });

  // Sheet 2: Master Bahan Pangan
  const s2 = wb.addWorksheet("Master_Bahan_TKPI");
  const h2 = s2.addRow([
    "Kode Bahan", "Nama Bahan Pangan", "Kategori", "Sumber", "BDD (%)", "Fk",
    "Energi (kkal)", "Protein (g)", "Lemak (g)", "Karbohidrat (g)", "Serat (g)",
    "Kalsium (mg)", "Zat Besi (mg)", "Natrium (mg)", "Zinc (mg)", "Vitamin A (mcg)", "Vitamin C (mg)",
  ]);
  h2.eachCell((c) => { c.fill = fill; c.font = font; });
  for (const f of foods) {
    s2.addRow([
      f.code, f.name, f.category, f.source, f.bddPct, f.rawToCookedFactor,
      f.energi, f.protein, f.lemak, f.karbohidrat, f.serat,
      f.kalsium, f.besi, f.natrium, f.zinc, f.vitA, f.vitC,
    ]);
  }
  s2.columns.forEach((col, i) => { col.width = i === 1 ? 32 : 15; });

  // Sheet 3: Log Gizi Harian Dapur
  const s3 = wb.addWorksheet("Log_Gizi_Harian");
  const h3 = s3.addRow([
    "Tanggal", "Kode Dapur", "Nama Dapur", "SPPG", "Kelompok Sasaran",
    "Nama Menu", "Porsi Rencana", "Porsi Aktual", "Energi (kkal)", "Protein (g)",
    "Lemak (g)", "Karbohidrat (g)", "Serat (g)", "Kalsium (mg)", "Zat Besi (mg)",
    "% AKG Energi", "% AKG Protein", "Kepatuhan", "Status", "Catatan",
  ]);
  h3.eachCell((c) => { c.fill = fill; c.font = font; });
  for (const l of logs) {
    s3.addRow([
      l.logDate.toISOString().slice(0, 10),
      l.kitchen.code,
      l.kitchen.name,
      l.kitchen.sppg.name,
      l.targetGroup.code,
      l.menuTitle,
      l.portionsPlanned,
      l.portionsActual,
      l.snapEnergi,
      l.snapProtein,
      l.snapLemak,
      l.snapKarbo,
      l.snapSerat,
      l.snapKalsium,
      l.snapBesi,
      l.pctAkgEnergi,
      l.pctAkgProtein,
      l.complianceStatus,
      l.status,
      l.notes || "",
    ]);
  }
  s3.columns.forEach((col, i) => { col.width = i === 5 ? 38 : 16; });

  const buffer = await wb.xlsx.writeBuffer();
  const today = new Date().toISOString().slice(0, 10);
  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="AppGizi_FullSync_${today}.xlsx"`,
    },
  });
}
