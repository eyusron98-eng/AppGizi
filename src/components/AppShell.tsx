"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Calculator,
  ChefHat,
  CalendarRange,
  Database,
  FileSpreadsheet,
  Building2,
  ArrowLeftRight,
  FolderSync,
  LogOut,
  Menu,
  X,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { ROLE_LABELS } from "@/lib/constants";
import type { SessionUser } from "@/lib/auth";

const KEUANGAN_ROLES = new Set([
  "ADMIN_PUSAT",
  "PIC_DAPUR",
  "AUDITOR",
  "YAYASAN",
  "AKUNTAN",
  "ASLAP",
  "ASISTEN_ADMIN",
]);

const NAV_ITEMS = [
  { href: "/", label: "Dashboard Analitik", icon: LayoutDashboard, id: "nav-dashboard" },
  { href: "/drive-sync", label: "Menu Drive & Konfirmasi AG", icon: FolderSync, id: "nav-drive-sync" },
  { href: "/calculator", label: "Kalkulator Gizi & Resep", icon: Calculator, id: "nav-calculator" },
  { href: "/kitchen-logs", label: "Pencatatan Dapur", icon: ChefHat, id: "nav-kitchen-logs" },
  { href: "/menu-cycles", label: "Siklus Menu MBG", icon: CalendarRange, id: "nav-menu-cycles" },
  { href: "/foods", label: "Database TKPI / DKBM", icon: Database, id: "nav-foods" },
  { href: "/excel-sync", label: "Sinkronisasi Excel", icon: ArrowLeftRight, id: "nav-excel-sync" },
  { href: "/reports", label: "Laporan Periodik SPPG", icon: FileSpreadsheet, id: "nav-reports" },
  { href: "/organizations", label: "SPPG, Dapur & Pengguna", icon: Building2, id: "nav-organizations" },
];

export function AppShell({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .catch(() => {});
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-[#f7f8f5] text-[#14211b]">
      {/* Mobile overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden no-print"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-68 flex flex-col bg-[#0f291e] text-[#e7efe9] transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 py-5 border-b border-white/10">
          <Link href="/" className="flex items-center gap-3">
            <img src="/icon.svg" alt="AppGizi" className="h-9 w-9 rounded-xl shadow-sm" />
            <div>
              <div className="text-base font-bold tracking-tight text-white">AppGizi SPPG</div>
              <div className="text-[11px] text-emerald-300/80 font-medium">
                TKPI • DKBM • AKG MBG
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-emerald-200 hover:bg-white/10"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                id={item.id}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-emerald-600/90 text-white shadow-sm"
                    : "text-emerald-100/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {user && KEUANGAN_ROLES.has(user.role) && (
            <div className="pt-3 mt-3 border-t border-white/10">
              <div className="px-3.5 pb-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300/70">
                Modul Terpadu
              </div>
              <Link
                id="nav-keuangan"
                href="/keuangan"
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  pathname.startsWith("/keuangan")
                    ? "bg-amber-500 text-[#0f291e] shadow-sm"
                    : "bg-emerald-800/60 text-emerald-50 hover:bg-emerald-700/80"
                }`}
              >
                <Wallet className="h-4.5 w-4.5 shrink-0" />
                <span>Keuangan MBG</span>
              </Link>
            </div>
          )}
        </nav>

        {/* User Profile Footer */}
        <div className="border-t border-white/10 p-4">
          {user ? (
            <div className="rounded-xl bg-white/5 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{ROLE_LABELS[user.role] || user.role}</span>
              </div>
              <div className="mt-1 text-sm font-semibold text-white truncate">{user.name}</div>
              <div className="text-[11px] text-emerald-200/70 truncate">
                {user.kitchenName
                  ? `${user.sppgName} • ${user.kitchenName}`
                  : user.sppgName || "Manajemen Pusat (Semua SPPG)"}
              </div>
              <button
                id="btn-logout"
                type="button"
                onClick={handleLogout}
                className="mt-3 w-full flex items-center justify-center gap-2 rounded-lg bg-white/10 hover:bg-white/15 py-1.5 text-xs font-medium text-emerald-100 transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Keluar
              </button>
            </div>
          ) : (
            <div className="h-20 rounded-xl bg-white/5 animate-pulse" />
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 border-b border-[#dfe5de] bg-white/90 backdrop-blur-md">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-lg border border-[#dfe5de] text-[#14211b] hover:bg-[#f1f4ee]"
                aria-label="Buka navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#14211b] truncate">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-[#52635b] truncate">{subtitle}</p>
                )}
              </div>
            </div>
            {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
