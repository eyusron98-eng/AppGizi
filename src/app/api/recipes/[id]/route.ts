import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canManageFoodAndRecipes, getSessionUser } from "@/lib/auth";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!canManageFoodAndRecipes(user.role)) {
    return NextResponse.json({ error: "Akses ditolak" }, { status: 403 });
  }

  const { id } = await context.params;
  await prisma.recipe.update({
    where: { id },
    data: { isActive: false },
  });
  return NextResponse.json({ ok: true });
}
