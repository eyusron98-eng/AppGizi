import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { CSV_TEMPLATE_KAMUS_DATA } from "@/lib/nota";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  return new NextResponse(CSV_TEMPLATE_KAMUS_DATA, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="templat-nota-kamus-data.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
