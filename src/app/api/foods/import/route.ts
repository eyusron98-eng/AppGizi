import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import type { FoodCategory, FoodSource } from "@prisma/client";

const VALID_CATEGORIES = new Set<string>([
  "SEREALIA", "UMBI", "KACANG", "SAYUR", "BUAH",
  "HEWANI_DAGING", "HEWANI_IKAN", "HEWANI_TELUR", "SUSU",
  "MINYAK_LEMAK", "GULA_BUMBU", "KEMASAN_ING", "LAINNYA",
]);

const VALID_SOURCES = new Set<string>(["TKPI", "DKBM", "CUSTOM_ING", "FATSECRET"]);

/**
 * Bulk import CSV bahan pangan (TKPI / DKBM / Custom ING)
 * Header CSV: code,name,category,source,bddPct,rawToCookedFactor,energi,protein,lemak,karbohidrat,serat,kalsium,besi,natrium,zinc,vitA,vitC
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Pengelolaan Database TKPI / DKBM hanya dapat dilakukan oleh Admin Pusat" }, { status: 403 });
  }

  try {
    const { csvText } = (await request.json()) as { csvText?: string };
    if (!csvText || !csvText.trim()) {
      return NextResponse.json({ error: "Konten CSV kosong" }, { status: 400 });
    }

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length < 2) {
      return NextResponse.json({ error: "CSV harus berisi baris header dan minimal 1 baris data" }, { status: 400 });
    }

    const sep = lines[0].includes(";") ? ";" : ",";
    let imported = 0;
    const errors: string[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
      if (cols.length < 10) {
        errors.push(`Baris ${i + 1}: kolom kurang dari 10`);
        continue;
      }

      const [
        rawCode, name, rawCat, rawSrc, bddStr, fkStr,
        energiStr, proteinStr, lemakStr, karboStr,
        seratStr = "0", kalsiumStr = "0", besiStr = "0",
        natriumStr = "0", zincStr = "0", vitAStr = "0", vitCStr = "0",
      ] = cols;

      if (!name) {
        errors.push(`Baris ${i + 1}: nama bahan kosong`);
        continue;
      }

      const code = (rawCode || `IMP-${Date.now()}-${i}`).toUpperCase();
      const category = (VALID_CATEGORIES.has(rawCat?.toUpperCase()) ? rawCat.toUpperCase() : "LAINNYA") as FoodCategory;
      const source = (VALID_SOURCES.has(rawSrc?.toUpperCase()) ? rawSrc.toUpperCase() : "TKPI") as FoodSource;
      const num = (v: string, fallback = 0) => {
        const parsed = parseFloat(v.replace(",", "."));
        return Number.isFinite(parsed) ? parsed : fallback;
      };

      const data = {
        name,
        category,
        source,
        sppgId: user.role === "ADMIN_PUSAT" ? null : user.sppgId,
        bddPct: num(bddStr, 100),
        rawToCookedFactor: num(fkStr, 1.0),
        energi: num(energiStr, 0),
        protein: num(proteinStr, 0),
        lemak: num(lemakStr, 0),
        karbohidrat: num(karboStr, 0),
        serat: num(seratStr, 0),
        kalsium: num(kalsiumStr, 0),
        besi: num(besiStr, 0),
        natrium: num(natriumStr, 0),
        zinc: num(zincStr, 0),
        vitA: num(vitAStr, 0),
        vitC: num(vitCStr, 0),
      };

      await prisma.foodItem.upsert({
        where: { code },
        update: data,
        create: { code, ...data },
      });
      imported++;
    }

    return NextResponse.json({ imported, errors });
  } catch (err) {
    console.error("CSV import error:", err);
    return NextResponse.json({ error: "Gagal memproses import CSV" }, { status: 500 });
  }
}
