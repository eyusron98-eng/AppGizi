import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { canManageFoodAndRecipes, getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { calculateMenuNutrition } from "@/lib/nutrition-engine";

const createCycleSchema = z.object({
  sppgId: z.string().min(1),
  name: z.string().min(3),
  cycleDays: z.coerce.number().int().min(5).max(31).default(10),
  startDate: z.string().min(8),
  endDate: z.string().optional().nullable(),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        dayNumber: z.coerce.number().int().min(1).max(31),
        mealTime: z.enum(["MAKAN_PAGI", "MAKAN_SIANG", "SELINGAN"]).default("MAKAN_SIANG"),
        targetGroupId: z.string().min(1),
        recipeId: z.string().min(1),
        portionMultiplier: z.coerce.number().positive().default(1.0),
      })
    )
    .min(1, "Minimal 1 jadwal menu diperlukan"),
});

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const sppgId = scopeSppgFilter(user, searchParams.get("sppgId"));

  const cycles = await prisma.menuCycle.findMany({
    where: {
      isActive: true,
      ...(sppgId ? { sppgId } : {}),
    },
    include: {
      sppg: { select: { id: true, code: true, name: true } },
      items: {
        include: {
          targetGroup: true,
          recipe: {
            include: {
              ingredients: { include: { foodItem: true, urt: true } },
            },
          },
        },
        orderBy: [{ dayNumber: "asc" }, { mealTime: "asc" }],
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const enriched = cycles.map((cycle) => ({
    ...cycle,
    items: cycle.items.map((item) => {
      const calc = calculateMenuNutrition({
        ingredients: item.recipe.ingredients.map((ing) => ({
          food: ing.foodItem,
          inputMode: ing.inputMode,
          quantity: ing.quantity,
          urtUnitName: ing.urtUnitName || ing.urt?.unitName || null,
          urtGramsPerUnit: ing.urtGramsPerUnit || ing.urt?.gramsPerUnit || null,
          componentType: item.recipe.componentType,
          notes: ing.notes,
        })),
        yieldPortions: item.recipe.yieldPortions,
        portionMultiplier: item.portionMultiplier,
        recipeOilAbsorptionPct: item.recipe.oilAbsorptionPct,
        targetGroup: item.targetGroup,
        mealTime: item.mealTime,
      });
      return {
        ...item,
        computed: calc,
      };
    }),
  }));

  return NextResponse.json({ cycles: enriched });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageFoodAndRecipes(user.role)) {
    return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createCycleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Data siklus menu tidak valid" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    if (user.sppgId && user.role !== "ADMIN_PUSAT" && d.sppgId !== user.sppgId) {
      return NextResponse.json({ error: "Tidak dapat membuat siklus menu untuk SPPG lain" }, { status: 403 });
    }

    const cycle = await prisma.menuCycle.create({
      data: {
        sppgId: d.sppgId,
        name: d.name.trim(),
        cycleDays: d.cycleDays,
        startDate: new Date(d.startDate),
        endDate: d.endDate ? new Date(d.endDate) : null,
        notes: d.notes || null,
        items: {
          create: d.items,
        },
      },
      include: {
        sppg: { select: { id: true, name: true } },
        items: true,
      },
    });

    return NextResponse.json({ cycle }, { status: 201 });
  } catch (error) {
    console.error("Create menu cycle error:", error);
    return NextResponse.json({ error: "Gagal menyimpan siklus menu" }, { status: 400 });
  }
}
