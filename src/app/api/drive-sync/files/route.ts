import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { assertValidDriveId, runGdriveJson } from "@/lib/google-cli";

interface DriveEntry {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const folderId = assertValidDriveId(searchParams.get("folderId") || "");

    const entries = await runGdriveJson<DriveEntry[]>([
      "readonly",
      "ls",
      folderId,
      "--max",
      "60",
    ]);

    const spreadsheets = entries
      .filter((e) => e.mimeType === "application/vnd.google-apps.spreadsheet")
      .sort((a, b) => (b.modifiedTime || "").localeCompare(a.modifiedTime || ""))
      .map((s) => ({
        id: s.id,
        name: s.name.trim(),
        modifiedTime: s.modifiedTime || null,
        webUrl: `https://docs.google.com/spreadsheets/d/${s.id}/edit`,
      }));

    return NextResponse.json({ spreadsheets });
  } catch (error) {
    console.error("Drive files error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal membaca daftar spreadsheet di folder dapur" },
      { status: 500 }
    );
  }
}
