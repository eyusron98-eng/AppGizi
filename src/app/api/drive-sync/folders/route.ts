import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import {
  assertValidDriveId,
  DEFAULT_DRIVE_ROOT_FOLDER_ID,
  runGdriveJson,
} from "@/lib/google-cli";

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
    const rootId = assertValidDriveId(
      searchParams.get("rootId") || DEFAULT_DRIVE_ROOT_FOLDER_ID
    );

    const [entries, kitchens] = await Promise.all([
      runGdriveJson<DriveEntry[]>(["readonly", "ls", rootId, "--max", "50"]),
      prisma.kitchen.findMany({
        include: { sppg: { select: { id: true, code: true, name: true } } },
        orderBy: { name: "asc" },
      }),
    ]);

    const folders = entries
      .filter((e) => e.mimeType === "application/vnd.google-apps.folder")
      .map((folder) => {
        const norm = folder.name.toLowerCase();
        const matchedKitchen = kitchens.find((k) => {
          const cleanName = k.name.toLowerCase().replace(/^dapur\s+/i, "").trim();
          return norm.includes(cleanName) || cleanName.includes(norm.replace(/dapur|menu|-/gi, "").trim());
        });
        return {
          id: folder.id,
          name: folder.name,
          modifiedTime: folder.modifiedTime || null,
          isKitchenFolder: norm.includes("dapur") || Boolean(matchedKitchen),
          matchedKitchen: matchedKitchen
            ? {
                id: matchedKitchen.id,
                code: matchedKitchen.code,
                name: matchedKitchen.name,
                sppgName: matchedKitchen.sppg.name,
              }
            : null,
        };
      })
      .sort((a, b) => Number(b.isKitchenFolder) - Number(a.isKitchenFolder) || a.name.localeCompare(b.name));

    return NextResponse.json({
      rootFolderId: rootId,
      folders,
      kitchens: kitchens.map((k) => ({
        id: k.id,
        code: k.code,
        name: k.name,
        sppgName: k.sppg.name,
      })),
    });
  } catch (error) {
    console.error("Drive folders error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Gagal membaca folder Google Drive" },
      { status: 500 }
    );
  }
}
