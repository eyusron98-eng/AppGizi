import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getSessionUser } from "@/lib/auth";
import { autoMapHeaders, extractCellText, type SyncEntityType } from "@/lib/excel-sync";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Sinkronisasi Excel hanya dapat diakses oleh Admin Pusat" }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const entityType = (formData.get("type") as SyncEntityType) || "foods";
    const requestedSheet = formData.get("sheetName") as string | null;

    if (!file) {
      return NextResponse.json({ error: "File Excel (.xlsx) wajib diunggah" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(arrayBuffer);

    const sheetNames = wb.worksheets.map((ws) => ws.name);
    if (sheetNames.length === 0) {
      return NextResponse.json({ error: "File Excel tidak memiliki worksheet" }, { status: 400 });
    }

    const activeSheet =
      (requestedSheet && wb.getWorksheet(requestedSheet)) || wb.worksheets[0];

    // Cari baris header pertama yang memiliki minimal 2 sel terisi
    let headerRowNumber = 1;
    let headers: string[] = [];

    for (let r = 1; r <= Math.min(15, activeSheet.rowCount); r++) {
      const row = activeSheet.getRow(r);
      const vals: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
        const text = extractCellText(cell.value);
        if (text) vals[colNumber - 1] = text;
      });
      const nonEmpty = vals.filter(Boolean);
      if (nonEmpty.length >= 2) {
        headerRowNumber = r;
        headers = vals.map((v, idx) => v || `Kolom_${idx + 1}`);
        break;
      }
    }

    if (headers.length === 0) {
      return NextResponse.json({ error: "Baris header tidak ditemukan di sheet ini" }, { status: 400 });
    }

    const previewRows: Record<string, string>[] = [];
    let totalRows = 0;

    for (let r = headerRowNumber + 1; r <= activeSheet.rowCount; r++) {
      const row = activeSheet.getRow(r);
      const record: Record<string, string> = {};
      let hasData = false;
      headers.forEach((h, idx) => {
        if (!h) return;
        const text = extractCellText(row.getCell(idx + 1).value);
        record[h] = text;
        if (text) hasData = true;
      });
      if (hasData) {
        totalRows++;
        if (previewRows.length < 8) {
          previewRows.push(record);
        }
      }
    }

    const cleanHeaders = headers.filter(Boolean);
    const suggestedMapping = autoMapHeaders(entityType, cleanHeaders);

    return NextResponse.json({
      fileName: file.name,
      sheetNames,
      activeSheet: activeSheet.name,
      headerRowNumber,
      headers: cleanHeaders,
      suggestedMapping,
      previewRows,
      totalRows,
    });
  } catch (error) {
    console.error("Inspect Excel error:", error);
    return NextResponse.json(
      { error: "Gagal membaca file Excel. Pastikan format file adalah .xlsx yang valid." },
      { status: 400 }
    );
  }
}
