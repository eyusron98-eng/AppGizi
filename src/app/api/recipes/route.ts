import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageFoodAndRecipes, getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { calculateMenuNutrition } from "@/lib/nutrition-engine";

const createRecipeSchema = z.object({
  code: z.string().min(2).optional(),
  name: z.string().min(3, "Nama resep minimal 3 karakter"),
  componentType: z.enum([
    "MAKANAN_POKOK", "LAUK_HEWANI", "LAUK_NABATI",
    "SAYUR", "BUAH", "SUSU_MINUMAN", "MENU_LENGKAP",
  ]).default("MENU_LENGKAP"),
  cookingMethod: z.enum([
    "KUKUS_REBUS", "TUMIS", "GORENG", "PANGGANG", "SEGAR", "LAINNYA",
  ]).default("KUKUS_REBUS"),
  oilAbsorptionPct: z.coerce.number().min(0).max(40).default(0),
  yieldPortions: z.coerce.number().positive().default(1),
  description: z.string().optional(),
  ingredients: z
    .array(
      z.object({
        foodItemId: z.string().min(1),
        inputMode: z.enum(["BERAT_KOTOR", "BERAT_BERSIH", "BERAT_MATANG", "URT"]).default("BERAT_KOTOR"),
        quantity: z.coerce.number().positive(),
        urtId: z.string().nullable().optional(),
        urtUnitName: z.string().nullable().optional(),
        urtGramsPerUnit: z.coerce.number().nullable().optional(),
        notes: z.string().nullable().optional(),
      })
    )
    .min(1, "Minimal 1 bahan makanan diperlukan"),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const lingkupSppg = scopeSppgFilter(user);

  const recipes = await prisma.recipe.findMany({
    where: {
      isActive: true,
      ...(lingkupSppg ? { OR: [{ sppgId: null }, { sppgId: lingkupSppg }] } : {}),
    },
    include: {
      sppg: { select: { id: true, name: true } },
      ingredients: {
        include: {
          foodItem: { include: { urtConversions: true } },
          urt: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const enriched = recipes.map((r) => {
    const calc = calculateMenuNutrition({
      ingredients: r.ingredients.map((ing) => ({
        food: ing.foodItem,
        inputMode: ing.inputMode,
        quantity: ing.quantity,
        urtUnitName: ing.urtUnitName || ing.urt?.unitName || null,
        urtGramsPerUnit: ing.urtGramsPerUnit || ing.urt?.gramsPerUnit || null,
        componentType: r.componentType,
        notes: ing.notes,
      })),
      yieldPortions: r.yieldPortions,
      recipeOilAbsorptionPct: r.oilAbsorptionPct,
    });
    return {
      ...r,
      computed: calc,
    };
  });

  return NextResponse.json({ recipes: enriched });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageFoodAndRecipes(user.role)) {
    return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
  }
  if (user.role !== "ADMIN_PUSAT" && !user.sppgId) {
    // Tanpa SPPG, resep akan tersimpan sebagai resep umum yang terlihat semua dapur.
    return NextResponse.json({ error: "Akun Anda belum terhubung ke SPPG" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createRecipeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data resep tidak valid" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const code = d.code?.toUpperCase().trim() || `RCP-${Date.now().toString().slice(-6)}`;

    const recipe = await prisma.recipe.create({
      data: {
        code,
        name: d.name.trim(),
        componentType: d.componentType,
        cookingMethod: d.cookingMethod,
        oilAbsorptionPct: d.oilAbsorptionPct,
        yieldPortions: d.yieldPortions,
        description: d.description || null,
        sppgId: user.role === "ADMIN_PUSAT" ? null : user.sppgId,
        ingredients: {
          create: d.ingredients.map((ing) => ({
            foodItemId: ing.foodItemId,
            inputMode: ing.inputMode,
            quantity: ing.quantity,
            urtId: ing.urtId || null,
            urtUnitName: ing.urtUnitName || null,
            urtGramsPerUnit: ing.urtGramsPerUnit || null,
            notes: ing.notes || null,
          })),
        },
      },
      include: {
        ingredients: { include: { foodItem: true, urt: true } },
      },
    });

    return NextResponse.json({ recipe }, { status: 201 });
  } catch (error: unknown) {
    const msg = error instanceof Error && error.message.includes("Unique")
      ? "Kode resep sudah digunakan"
      : "Gagal menyimpan resep";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
