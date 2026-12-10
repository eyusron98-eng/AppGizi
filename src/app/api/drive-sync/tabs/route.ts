import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { assertValidDriveId, runGsheetsJson } from "@/lib/google-cli";
import { inferDateFromSheetAndTitle, isDailyMenuTab } from "@/lib/drive-menu-parser";

interface SheetTab {
  id: number;
  title: string;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const spreadsheetId = assertValidDriveId(searchParams.get("spreadsheetId") || "");
    const kitchenId = searchParams.get("kitchenId") || "";
    const spreadsheetTitle = searchParams.get("spreadsheetTitle") || "";

    const rawTabs = await runGsheetsJson<SheetTab[]>([
      "readonly",
      "list-sheets",
      spreadsheetId,
    ]);

    // Ambil tanggal-tanggal yang sudah dikonfirmasi (VERIFIED) di dapur ini
    const confirmedDateMap = new Map<string, number>();
    if (kitchenId) {
      const existingLogs = await prisma.kitchenDailyLog.findMany({
        where: { kitchenId, status: "VERIFIED" },
        select: { logDate: true },
      });
      for (const l of existingLogs) {
        const key = l.logDate.toISOString().slice(0, 10);
        confirmedDateMap.set(key, (confirmedDateMap.get(key) || 0) + 1);
      }
    }

    const tabs = rawTabs.map((t) => {
      const isDaily = isDailyMenuTab(t.title);
      const inferredDate = isDaily ? inferDateFromSheetAndTitle(t.title, spreadsheetTitle) : null;
      const confirmedLogsCount = inferredDate ? confirmedDateMap.get(inferredDate) || 0 : 0;
      return {
        id: t.id,
        title: t.title,
        isDailyMenuTab: isDaily,
        inferredDate,
        isConfirmed: confirmedLogsCount > 0,
        confirmedLogsCount,
      };
    });

    return NextResponse.json({ tabs });
  } catch (error) {
    console.error("Sheets tabs error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal membaca daftar tab spreadsheet" },
      { status: 500 }
    );
  }
}
