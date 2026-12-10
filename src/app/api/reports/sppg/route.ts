import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { round1 } from "@/lib/nutrition-engine";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const requestedSppgId = searchParams.get("sppgId");
  const sppgId = scopeSppgFilter(user, requestedSppgId);
  const startDate = searchParams.get("startDate") || "2026-12-01";
  const endDate = searchParams.get("endDate") || "2026-12-31";
  const onlyVerified = searchParams.get("onlyVerified") === "true";

  const sppg = sppgId
    ? await prisma.sppg.findUnique({
        where: { id: sppgId },
        include: { kitchens: { orderBy: { code: "asc" } } },
      })
    : await prisma.sppg.findFirst({
        orderBy: { code: "asc" },
        include: { kitchens: { orderBy: { code: "asc" } } },
      });

  if (!sppg) {
    return NextResponse.json({ error: "SPPG tidak ditemukan" }, { status: 404 });
  }

  const logs = await prisma.kitchenDailyLog.findMany({
    where: {
      kitchen: { sppgId: sppg.id },
      logDate: {
        gte: new Date(`${startDate}T00:00:00Z`),
        lte: new Date(`${endDate}T23:59:59Z`),
      },
      ...(onlyVerified ? { status: "VERIFIED" } : {}),
    },
    include: {
      kitchen: true,
      targetGroup: true,
      verifiedBy: { select: { name: true } },
      createdBy: { select: { name: true } },
      items: { orderBy: { energi: "desc" } },
    },
    orderBy: [{ logDate: "asc" }, { kitchen: { code: "asc" } }],
  });

  const avg = (nums: number[]) => (nums.length ? round1(nums.reduce((a, b) => a + b, 0) / nums.length) : 0);

  const summary = {
    totalLogs: logs.length,
    verifiedLogs: logs.filter((l) => l.status === "VERIFIED").length,
    totalPortionsPlanned: logs.reduce((a, l) => a + l.portionsPlanned, 0),
    totalPortionsActual: logs.reduce((a, l) => a + l.portionsActual, 0),
    avgEnergi: avg(logs.map((l) => l.snapEnergi)),
    avgProtein: avg(logs.map((l) => l.snapProtein)),
    avgLemak: avg(logs.map((l) => l.snapLemak)),
    avgKarbo: avg(logs.map((l) => l.snapKarbo)),
    avgSerat: avg(logs.map((l) => l.snapSerat)),
    avgKalsium: avg(logs.map((l) => l.snapKalsium)),
    avgBesi: avg(logs.map((l) => l.snapBesi)),
    avgNatrium: avg(logs.map((l) => l.snapNatrium)),
    avgZinc: avg(logs.map((l) => l.snapZinc)),
    avgVitA: avg(logs.map((l) => l.snapVitA)),
    avgVitB1: avg(logs.map((l) => l.snapVitB1)),
    avgVitB2: avg(logs.map((l) => l.snapVitB2)),
    avgVitB3: avg(logs.map((l) => l.snapVitB3)),
    avgVitC: avg(logs.map((l) => l.snapVitC)),
  };

  // Breakdown per kitchen (fokus nilai gizi aktual tanpa target)
  const byKitchen = sppg.kitchens.map((k) => {
    const kLogs = logs.filter((l) => l.kitchenId === k.id);
    return {
      kitchenId: k.id,
      code: k.code,
      name: k.name,
      picName: k.picName,
      logsCount: kLogs.length,
      portionsActual: kLogs.reduce((a, l) => a + l.portionsActual, 0),
      avgEnergi: avg(kLogs.map((l) => l.snapEnergi)),
      avgProtein: avg(kLogs.map((l) => l.snapProtein)),
      avgLemak: avg(kLogs.map((l) => l.snapLemak)),
      avgKarbo: avg(kLogs.map((l) => l.snapKarbo)),
      avgSerat: avg(kLogs.map((l) => l.snapSerat)),
      avgKalsium: avg(kLogs.map((l) => l.snapKalsium)),
      avgBesi: avg(kLogs.map((l) => l.snapBesi)),
      avgVitA: avg(kLogs.map((l) => l.snapVitA)),
      avgVitB1: avg(kLogs.map((l) => l.snapVitB1)),
      avgVitB2: avg(kLogs.map((l) => l.snapVitB2)),
      avgVitB3: avg(kLogs.map((l) => l.snapVitB3)),
      avgVitC: avg(kLogs.map((l) => l.snapVitC)),
    };
  });

  // Breakdown per target group (Porsi Besar / Porsi Kecil) tanpa target
  const tgMap = new Map<string, typeof logs>();
  for (const log of logs) {
    const arr = tgMap.get(log.targetGroup.name) || [];
    arr.push(log);
    tgMap.set(log.targetGroup.name, arr);
  }
  const byTargetGroup = Array.from(tgMap.entries()).map(([groupName, gLogs]) => ({
    groupName,
    logsCount: gLogs.length,
    portionsActual: gLogs.reduce((a, l) => a + l.portionsActual, 0),
    avgEnergi: avg(gLogs.map((l) => l.snapEnergi)),
    avgProtein: avg(gLogs.map((l) => l.snapProtein)),
    avgLemak: avg(gLogs.map((l) => l.snapLemak)),
    avgKarbo: avg(gLogs.map((l) => l.snapKarbo)),
    avgSerat: avg(gLogs.map((l) => l.snapSerat)),
    avgBesi: avg(gLogs.map((l) => l.snapBesi)),
    avgKalsium: avg(gLogs.map((l) => l.snapKalsium)),
    avgNatrium: avg(gLogs.map((l) => l.snapNatrium)),
    avgZinc: avg(gLogs.map((l) => l.snapZinc)),
    avgVitA: avg(gLogs.map((l) => l.snapVitA)),
    avgVitB1: avg(gLogs.map((l) => l.snapVitB1)),
    avgVitB2: avg(gLogs.map((l) => l.snapVitB2)),
    avgVitB3: avg(gLogs.map((l) => l.snapVitB3)),
    avgVitC: avg(gLogs.map((l) => l.snapVitC)),
  }));

  return NextResponse.json({
    sppg,
    period: { startDate, endDate, onlyVerified },
    generatedAt: new Date().toISOString(),
    summary,
    byKitchen,
    byTargetGroup,
    logs,
  });
}
