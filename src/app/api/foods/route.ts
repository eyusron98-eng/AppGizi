import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import type { FoodCategory, FoodSource } from "@prisma/client";

const createFoodSchema = z.object({
  code: z.string().min(2).optional(),
  name: z.string().min(2, "Nama bahan wajib diisi"),
  category: z.enum([
    "SEREALIA", "UMBI", "KACANG", "SAYUR", "BUAH",
    "HEWANI_DAGING", "HEWANI_IKAN", "HEWANI_TELUR", "SUSU",
    "MINYAK_LEMAK", "GULA_BUMBU", "KEMASAN_ING", "LAINNYA",
  ]),
  source: z.enum(["TKPI", "DKBM", "CUSTOM_ING", "FATSECRET"]).default("CUSTOM_ING"),
  sourceYear: z.coerce.number().int().min(1990).max(2030).nullable().optional(),
  bddPct: z.coerce.number().min(1).max(100).default(100),
  rawToCookedFactor: z.coerce.number().min(0.1).max(5).default(1.0),
  // Opsional: jika input dari label ING kemasan (misal takaran saji 125g/ml), otomatis dikonversi ke per 100g
  servingBasisGrams: z.coerce.number().min(1).default(100),
  energi: z.coerce.number().min(0),
  protein: z.coerce.number().min(0),
  lemak: z.coerce.number().min(0),
  karbohidrat: z.coerce.number().min(0),
  serat: z.coerce.number().min(0).default(0),
  kalsium: z.coerce.number().min(0).default(0),
  fosfor: z.coerce.number().min(0).default(0),
  besi: z.coerce.number().min(0).default(0),
  natrium: z.coerce.number().min(0).default(0),
  kalium: z.coerce.number().min(0).default(0),
  zinc: z.coerce.number().min(0).default(0),
  vitA: z.coerce.number().min(0).default(0),
  vitB1: z.coerce.number().min(0).default(0),
  vitB2: z.coerce.number().min(0).default(0),
  vitB3: z.coerce.number().min(0).default(0),
  vitC: z.coerce.number().min(0).default(0),
  notes: z.string().optional(),
  urts: z
    .array(
      z.object({
        unitName: z.string().min(1),
        gramsPerUnit: z.coerce.number().positive(),
      })
    )
    .optional(),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  // Admin dan auditor pusat melihat semua; akun berlingkup tanpa SPPG hanya melihat data umum.
  const lingkupSppg = scopeSppgFilter(user);

  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim() || "";
  const category = searchParams.get("category") as FoodCategory | null;
  const source = searchParams.get("source") as FoodSource | null;

  const foods = await prisma.foodItem.findMany({
    where: {
      AND: [
        lingkupSppg ? { OR: [{ sppgId: null }, { sppgId: lingkupSppg }] } : {},
        q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { code: { contains: q, mode: "insensitive" } },
              ],
            }
          : {},
        category ? { category } : {},
        source ? { source } : {},
      ],
    },
    include: {
      urtConversions: true,
    },
    orderBy: [{ source: "asc" }, { name: "asc" }],
    take: 400,
  });

  return NextResponse.json({ foods });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "ADMIN_PUSAT") {
    return NextResponse.json({ error: "Pengelolaan Database TKPI / DKBM hanya dapat dilakukan oleh Admin Pusat" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createFoodSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message || "Data bahan tidak valid" }, { status: 400 });
    }

    const d = parsed.data;
    const normFactor = 100 / d.servingBasisGrams;
    const r2 = (v: number) => Math.round(v * normFactor * 100) / 100;
    const code = d.code?.toUpperCase().trim() || `CST-${Date.now().toString().slice(-6)}`;

    const food = await prisma.foodItem.create({
      data: {
        code,
        name: d.name.trim(),
        category: d.category,
        source: d.source,
        sourceYear: d.sourceYear ?? (d.source === "TKPI" ? 2019 : null),
        sppgId: user.role === "ADMIN_PUSAT" ? null : user.sppgId,
        bddPct: d.bddPct,
        rawToCookedFactor: d.rawToCookedFactor,
        energi: r2(d.energi),
        protein: r2(d.protein),
        lemak: r2(d.lemak),
        karbohidrat: r2(d.karbohidrat),
        serat: r2(d.serat),
        kalsium: r2(d.kalsium),
        fosfor: r2(d.fosfor),
        besi: r2(d.besi),
        natrium: r2(d.natrium),
        kalium: r2(d.kalium),
        zinc: r2(d.zinc),
        vitA: r2(d.vitA),
        vitB1: r2(d.vitB1),
        vitB2: r2(d.vitB2),
        vitB3: r2(d.vitB3),
        vitC: r2(d.vitC),
        notes:
          d.servingBasisGrams !== 100
            ? `${d.notes ? d.notes + " | " : ""}Dikonversi otomatis dari takaran saji ${d.servingBasisGrams} g/ml`
            : d.notes || null,
        urtConversions: d.urts && d.urts.length > 0 ? { create: d.urts } : undefined,
      },
      include: { urtConversions: true },
    });

    return NextResponse.json({ food }, { status: 201 });
  } catch (error: unknown) {
    const msg = error instanceof Error && error.message.includes("Unique")
      ? "Kode bahan sudah terdaftar"
      : "Gagal menyimpan bahan pangan";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
