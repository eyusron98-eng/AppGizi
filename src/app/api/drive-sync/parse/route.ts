import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { assertValidDriveId, runGsheetsJson } from "@/lib/google-cli";
import { parseKitchenMenuSheet } from "@/lib/drive-menu-parser";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const spreadsheetId = assertValidDriveId(searchParams.get("spreadsheetId") || "");
    const sheetName = (searchParams.get("sheetName") || "").trim();
    const spreadsheetTitle = (searchParams.get("spreadsheetTitle") || "").trim();

    if (!sheetName) {
      return NextResponse.json({ error: "Nama tab wajib dipilih" }, { status: 400 });
    }

    const escapedTab = sheetName.replace(/'/g, "''");
    const range = `'${escapedTab}'!A1:P70`;

    const [rows, foods] = await Promise.all([
      runGsheetsJson<string[][]>(["readonly", "read", spreadsheetId, range]),
      prisma.foodItem.findMany({
        include: { urtConversions: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const parsed = parseKitchenMenuSheet({
      sheetName,
      spreadsheetTitle,
      rows: Array.isArray(rows) ? rows : [],
      foods,
    });

    return NextResponse.json({ parsed });
  } catch (error) {
    console.error("Parse sheet error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal membaca dan memparsing tab menu" },
      { status: 500 }
    );
  }
}
