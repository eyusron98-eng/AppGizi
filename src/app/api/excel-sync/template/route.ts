import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSessionUser } from "@/lib/auth";
import type { SyncEntityType } from "@/lib/excel-sync";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Sinkronisasi Excel hanya dapat diakses oleh Admin Pusat" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const type = (searchParams.get("type") || "foods") as SyncEntityType;

  const wb = new ExcelJS.Workbook();
  wb.creator = "AppGizi SPPG";

  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0F5132" },
  };
  const headerFont: Partial<ExcelJS.Font> = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };

  if (type === "organizations") {
    const ws = wb.addWorksheet("Template_SPPG_Dapur");
    const hdr = ws.addRow([
      "Kode SPPG", "Nama SPPG", "Wilayah", "Alamat SPPG", "Kepala SPPG", "Ahli Gizi PJ",
      "Kode Dapur", "Nama Dapur", "PIC Dapur", "Kapasitas Porsi/Hari",
    ]);
    hdr.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });
    ws.addRow([
      "SPPG-YGY-01", "SPPG Yogyakarta Sleman", "Kab. Sleman, DIY", "Jl. Kaliurang KM 7, Sleman",
      "Dr. Agus Pratama", "Siti Nurhaliza, S.Gz", "DPR-YGY01-A", "Dapur Depok 01", "Haryanto", 1500,
    ]);
    ws.addRow([
      "SPPG-YGY-01", "SPPG Yogyakarta Sleman", "Kab. Sleman, DIY", "Jl. Kaliurang KM 7, Sleman",
      "Dr. Agus Pratama", "Siti Nurhaliza, S.Gz", "DPR-YGY01-B", "Dapur Mlati 02", "Rini Wulandari", 1200,
    ]);
    ws.columns.forEach((col) => { col.width = 22; });
  } else if (type === "kitchen_logs") {
    const ws = wb.addWorksheet("Template_Log_Dapur");
    const hdr = ws.addRow([
      "Tanggal", "Kode Dapur", "Kelompok Sasaran", "Nama Menu",
      "Porsi Rencana", "Porsi Aktual", "Energi (kkal)", "Protein (g)", "Lemak (g)",
      "Karbohidrat (g)", "Serat (g)", "Kalsium (mg)", "Zat Besi (mg)", "Catatan",
    ]);
    hdr.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });
    ws.addRow([
      "2026-12-10", "DPR-CIPAKU-2", "PORSI_BESAR",
      "Nasi Putih, Ayam Kecap, Tempe Bacem, Sayur Sop, Pisang & Susu UHT",
      850, 845, 640.5, 24.8, 21.4, 86.2, 6.1, 245, 4.2, "Produksi sesuai jadwal",
    ]);
    ws.columns.forEach((col, i) => { col.width = i === 3 ? 42 : 18; });
  } else {
    const ws = wb.addWorksheet("Template_Bahan_TKPI");
    const hdr = ws.addRow([
      "Kode Bahan", "Nama Bahan Pangan", "Kategori", "Sumber", "BDD (%)", "Fk",
      "Energi (kkal)", "Protein (g)", "Lemak (g)", "Karbohidrat (g)", "Serat (g)",
      "Kalsium (mg)", "Zat Besi (mg)", "Natrium (mg)", "Zinc (mg)", "Vitamin A (mcg)", "Vitamin C (mg)",
    ]);
    hdr.eachCell((c) => { c.fill = headerFill; c.font = headerFont; });
    ws.addRow([
      "TKPI-X001", "Ikan Gurame, Segar", "HEWANI_IKAN", "TKPI", 80, 1.3,
      125, 19.0, 5.0, 0, 0, 40, 1.0, 65, 1.1, 15, 0,
    ]);
    ws.addRow([
      "ING-X002", "Roti Gandum Kemasan (ING)", "KEMASAN_ING", "CUSTOM_ING", 100, 1.0,
      250, 9.2, 3.8, 45.0, 6.0, 85, 2.4, 340, 1.4, 0, 0,
    ]);
    ws.columns.forEach((col, i) => { col.width = i === 1 ? 30 : 15; });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Template_AppGizi_${type}.xlsx"`,
    },
  });
}
