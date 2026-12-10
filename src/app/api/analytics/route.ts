import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser, scopeSppgFilter } from "@/lib/auth";
import { round1 } from "@/lib/nutrition-engine";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const sppgId = scopeSppgFilter(user, searchParams.get("sppgId"));
  const kitchenId =
    user.role === "OPERATOR_DAPUR" && user.kitchenId
      ? user.kitchenId
      : searchParams.get("kitchenId") || undefined;
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");

  const logs = await prisma.kitchenDailyLog.findMany({
    where: {
      ...(kitchenId ? { kitchenId } : {}),
      ...(sppgId ? { kitchen: { sppgId } } : {}),
      ...(startDate || endDate
        ? {
            logDate: {
              ...(startDate ? { gte: new Date(`${startDate}T00:00:00Z`) } : {}),
              ...(endDate ? { lte: new Date(`${endDate}T23:59:59Z`) } : {}),
            },
          }
        : {}),
    },
    include: {
      kitchen: { include: { sppg: true } },
      targetGroup: true,
    },
    orderBy: { logDate: "asc" },
  });

  const [sppgCount, kitchenCount, foodCount, recipeCount] = await Promise.all([
    prisma.sppg.count({ where: sppgId ? { id: sppgId } : undefined }),
    prisma.kitchen.count({ where: sppgId ? { sppgId } : undefined }),
    prisma.foodItem.count(),
    prisma.recipe.count({ where: { isActive: true } }),
  ]);

  const totalLogs = logs.length;
  const verifiedLogs = logs.filter((l) => l.status === "VERIFIED").length;
  const pendingLogs = logs.filter((l) => l.status === "SUBMITTED").length;
  const totalPortions = logs.reduce((acc, l) => acc + l.portionsActual, 0);
  const compliantLogs = logs.filter((l) => l.complianceStatus === "MEMENUHI").length;

  const avg = (arr: number[]) => (arr.length ? round1(arr.reduce((a, b) => a + b, 0) / arr.length) : 0);

  const avgPctEnergi = avg(logs.map((l) => l.pctAkgEnergi));
  const avgPctProtein = avg(logs.map((l) => l.pctAkgProtein));
  const avgPctLemak = avg(logs.map((l) => l.pctAkgLemak));
  const avgPctKarbo = avg(logs.map((l) => l.pctAkgKarbo));
  const avgEnergi = avg(logs.map((l) => l.snapEnergi));
  const avgProtein = avg(logs.map((l) => l.snapProtein));
  const avgLemak = avg(logs.map((l) => l.snapLemak));
  const avgKarbo = avg(logs.map((l) => l.snapKarbo));
  const avgSerat = avg(logs.map((l) => l.snapSerat));
  const avgKalsium = avg(logs.map((l) => l.snapKalsium));
  const avgBesi = avg(logs.map((l) => l.snapBesi));
  const avgNatrium = avg(logs.map((l) => l.snapNatrium));
  const avgZinc = avg(logs.map((l) => l.snapZinc));
  const avgVitA = avg(logs.map((l) => l.snapVitA));
  const avgVitB1 = avg(logs.map((l) => l.snapVitB1));
  const avgVitB2 = avg(logs.map((l) => l.snapVitB2));
  const avgVitB3 = avg(logs.map((l) => l.snapVitB3));
  const avgVitC = avg(logs.map((l) => l.snapVitC));
  const complianceRate = totalLogs ? round1((compliantLogs / totalLogs) * 100) : 0;

  // Daily trend series
  const dailyMap = new Map<
    string,
    { date: string; portions: number; energiPcts: number[]; proteinPcts: number[]; count: number }
  >();
  for (const log of logs) {
    const key = log.logDate.toISOString().slice(0, 10);
    const entry = dailyMap.get(key) || {
      date: key,
      portions: 0,
      energiPcts: [],
      proteinPcts: [],
      count: 0,
    };
    entry.portions += log.portionsActual;
    entry.energiPcts.push(log.pctAkgEnergi);
    entry.proteinPcts.push(log.pctAkgProtein);
    entry.count += 1;
    dailyMap.set(key, entry);
  }

  const dailyTrend = Array.from(dailyMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({
      date: d.date,
      label: d.date.slice(5), // MM-DD
      portions: d.portions,
      avgPctEnergi: avg(d.energiPcts),
      avgPctProtein: avg(d.proteinPcts),
      logsCount: d.count,
    }));

  // Per-SPPG comparison
  const sppgMap = new Map<
    string,
    {
      sppgId: string;
      sppgCode: string;
      sppgName: string;
      portions: number;
      energiPcts: number[];
      proteinPcts: number[];
      compliant: number;
      total: number;
    }
  >();
  for (const log of logs) {
    const sppg = log.kitchen.sppg;
    const entry = sppgMap.get(sppg.id) || {
      sppgId: sppg.id,
      sppgCode: sppg.code,
      sppgName: sppg.name,
      portions: 0,
      energiPcts: [],
      proteinPcts: [],
      compliant: 0,
      total: 0,
    };
    entry.portions += log.portionsActual;
    entry.energiPcts.push(log.pctAkgEnergi);
    entry.proteinPcts.push(log.pctAkgProtein);
    entry.total += 1;
    if (log.complianceStatus === "MEMENUHI") entry.compliant += 1;
    sppgMap.set(sppg.id, entry);
  }

  const sppgComparison = Array.from(sppgMap.values()).map((s) => ({
    sppgId: s.sppgId,
    sppgCode: s.sppgCode,
    sppgName: s.sppgName,
    portions: s.portions,
    avgPctEnergi: avg(s.energiPcts),
    avgPctProtein: avg(s.proteinPcts),
    complianceRate: s.total ? round1((s.compliant / s.total) * 100) : 0,
    logsCount: s.total,
  }));

  // Compliance distribution
  const complianceDistribution = [
    { status: "MEMENUHI", label: "Memenuhi", count: logs.filter((l) => l.complianceStatus === "MEMENUHI").length },
    { status: "MENDEKATI", label: "Mendekati", count: logs.filter((l) => l.complianceStatus === "MENDEKATI").length },
    { status: "KURANG", label: "Kurang (Defisit)", count: logs.filter((l) => l.complianceStatus === "KURANG").length },
    { status: "BERLEBIH", label: "Berlebih", count: logs.filter((l) => l.complianceStatus === "BERLEBIH").length },
  ];

  // Deficit / attention alerts
  const alerts = logs
    .filter((l) => l.complianceStatus === "KURANG" || l.complianceStatus === "BERLEBIH")
    .slice(-6)
    .reverse()
    .map((l) => ({
      id: l.id,
      date: l.logDate.toISOString().slice(0, 10),
      sppgName: l.kitchen.sppg.name,
      kitchenName: l.kitchen.name,
      targetGroup: l.targetGroup.name,
      menuTitle: l.menuTitle,
      complianceStatus: l.complianceStatus,
      pctAkgEnergi: l.pctAkgEnergi,
      pctAkgProtein: l.pctAkgProtein,
      notes: l.notes,
    }));

  return NextResponse.json({
    kpi: {
      sppgCount,
      kitchenCount,
      foodCount,
      recipeCount,
      totalLogs,
      verifiedLogs,
      pendingLogs,
      totalPortions,
      complianceRate,
      avgPctEnergi,
      avgPctProtein,
      avgPctLemak,
      avgPctKarbo,
      avgEnergi,
      avgProtein,
      avgLemak,
      avgKarbo,
      avgSerat,
      avgKalsium,
      avgBesi,
      avgNatrium,
      avgZinc,
      avgVitA,
      avgVitB1,
      avgVitB2,
      avgVitB3,
      avgVitC,
    },
    dailyTrend,
    sppgComparison,
    complianceDistribution,
    alerts,
  });
}
