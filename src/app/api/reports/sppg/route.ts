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
      items: true,
    },
    orderBy: [{ logDate: "asc" }, { kitchen: { code: "asc" } }],
  });

  const avg = (nums: number[]) => (nums.length ? round1(nums.reduce((a, b) => a + b, 0) / nums.length) : 0);

  const summary = {
    totalLogs: logs.length,
    verifiedLogs: logs.filter((l) => l.status === "VERIFIED").length,
    totalPortionsPlanned: logs.reduce((a, l) => a + l.portionsPlanned, 0),
    totalPortionsActual: logs.reduce((a, l) => a + l.portionsActual, 0),
    compliantCount: logs.filter((l) => l.complianceStatus === "MEMENUHI").length,
    complianceRate: logs.length
      ? round1((logs.filter((l) => l.complianceStatus === "MEMENUHI").length / logs.length) * 100)
      : 0,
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
    avgVitC: avg(logs.map((l) => l.snapVitC)),
    avgPctAkgEnergi: avg(logs.map((l) => l.pctAkgEnergi)),
    avgPctAkgProtein: avg(logs.map((l) => l.pctAkgProtein)),
    avgPctAkgLemak: avg(logs.map((l) => l.pctAkgLemak)),
    avgPctAkgKarbo: avg(logs.map((l) => l.pctAkgKarbo)),
  };

  // Breakdown per kitchen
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
      avgPctEnergi: avg(kLogs.map((l) => l.pctAkgEnergi)),
      avgPctProtein: avg(kLogs.map((l) => l.pctAkgProtein)),
      complianceRate: kLogs.length
        ? round1((kLogs.filter((l) => l.complianceStatus === "MEMENUHI").length / kLogs.length) * 100)
        : 0,
    };
  });

  // Breakdown per target group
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
    targetEnergi: avg(gLogs.map((l) => l.snapTargetEnergi)),
    avgPctEnergi: avg(gLogs.map((l) => l.pctAkgEnergi)),
    avgProtein: avg(gLogs.map((l) => l.snapProtein)),
    targetProtein: avg(gLogs.map((l) => l.snapTargetProtein)),
    avgPctProtein: avg(gLogs.map((l) => l.pctAkgProtein)),
    avgSerat: avg(gLogs.map((l) => l.snapSerat)),
    avgBesi: avg(gLogs.map((l) => l.snapBesi)),
    avgKalsium: avg(gLogs.map((l) => l.snapKalsium)),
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
