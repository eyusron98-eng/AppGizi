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
  UserCog,
  CheckCircle2,
  AlertCircle,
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

const NAV_ITEMS: {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  id: string;
  adminOnly?: boolean;
}[] = [
  { href: "/", label: "Dashboard Analitik", icon: LayoutDashboard, id: "nav-dashboard" },
  { href: "/drive-sync", label: "Menu Drive & Konfirmasi AG", icon: FolderSync, id: "nav-drive-sync" },
  { href: "/calculator", label: "Kalkulator Gizi & Resep", icon: Calculator, id: "nav-calculator" },
  { href: "/kitchen-logs", label: "Pencatatan Dapur", icon: ChefHat, id: "nav-kitchen-logs" },
  { href: "/menu-cycles", label: "Siklus Menu MBG", icon: CalendarRange, id: "nav-menu-cycles" },
  { href: "/foods", label: "Database TKPI / DKBM", icon: Database, id: "nav-foods", adminOnly: true },
  { href: "/excel-sync", label: "Sinkronisasi Excel", icon: ArrowLeftRight, id: "nav-excel-sync", adminOnly: true },
  { href: "/reports", label: "Handbook & Laporan SPPG", icon: FileSpreadsheet, id: "nav-reports" },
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

  // Account Settings modal state (Ganti Nama & Password untuk semua akun)
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileFeedback, setProfileFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user) setUser(data.user);
      })
      .catch(() => {});
  }, []);

  function openProfileModal() {
    if (!user) return;
    setProfileName(user.name);
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setProfileFeedback(null);
    setShowProfileModal(true);
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileFeedback(null);

    if (profileName.trim().length < 2) {
      setProfileFeedback({ type: "err", text: "Nama minimal 2 karakter." });
      return;
    }
    if (newPassword && newPassword.length < 6) {
      setProfileFeedback({ type: "err", text: "Kata sandi baru minimal 6 karakter." });
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setProfileFeedback({ type: "err", text: "Konfirmasi kata sandi baru tidak cocok." });
      return;
    }

    setSavingProfile(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileName.trim(),
          currentPassword,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileFeedback({ type: "err", text: data.error || "Gagal menyimpan perubahan akun." });
      } else {
        if (data.user) setUser(data.user);
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setProfileFeedback({
          type: "ok",
          text: data.passwordChanged
            ? "Nama dan kata sandi akun berhasil diperbarui!"
            : "Nama akun berhasil diperbarui!",
        });
      }
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const visibleNavItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === "ADMIN_PUSAT"
  );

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
        className={`no-print fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] flex flex-col bg-[#0f291e] text-[#e7efe9] transition-transform duration-200 lg:static lg:w-68 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 sm:py-5 border-b border-white/10">
          <Link href="/" className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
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
            className="lg:hidden p-2 rounded-lg text-emerald-200 hover:bg-white/10"
            aria-label="Tutup menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 sm:py-4 space-y-1">
          {visibleNavItems.map((item) => {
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
        <div className="border-t border-white/10 p-4 pb-6 lg:pb-4">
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
              <div className="mt-3 grid grid-cols-2 gap-1.5">
                <button
                  id="btn-account-settings"
                  type="button"
                  onClick={openProfileModal}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/25 py-2 px-2 text-xs font-semibold text-emerald-100 transition-colors cursor-pointer"
                >
                  <UserCog className="h-3.5 w-3.5 shrink-0" />
                  Akun Saya
                </button>
                <button
                  id="btn-logout"
                  type="button"
                  onClick={handleLogout}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/15 py-2 px-2 text-xs font-medium text-emerald-100 transition-colors cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 shrink-0" />
                  Keluar
                </button>
              </div>
            </div>
          ) : (
            <div className="h-20 rounded-xl bg-white/5 animate-pulse" />
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print sticky top-0 z-30 border-b border-[#dfe5de] bg-white/95 backdrop-blur-md">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4 px-3.5 sm:px-6 lg:px-8 py-3 sm:py-4">
            <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden p-2 rounded-xl border border-[#dfe5de] text-[#14211b] hover:bg-[#f1f4ee] shrink-0 mt-0.5 sm:mt-0"
                aria-label="Buka navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-xl font-bold tracking-tight text-[#14211b] leading-snug">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-[11px] sm:text-sm text-[#52635b] line-clamp-2 sm:line-clamp-1 mt-0.5">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            {actions && (
              <div className="flex flex-wrap items-center gap-2 shrink-0 pl-11 sm:pl-0">
                {actions}
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-3.5 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Modal Pengaturan Akun (Ganti Nama & Kata Sandi — Semua Role) */}
      {showProfileModal && user && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white rounded-2xl border border-[#dfe5de] max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#14211b]">Pengaturan Akun Saya</h3>
                <p className="text-xs text-[#52635b]">
                  {user.email} • {ROLE_LABELS[user.role] || user.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1.5 rounded-lg hover:bg-[#f1f4ee] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {profileFeedback && (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-center gap-2 ${
                  profileFeedback.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-red-50 border-red-200 text-red-700"
                }`}
              >
                {profileFeedback.type === "ok" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{profileFeedback.text}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#52635b] mb-1">
                Nama Lengkap
              </label>
              <input
                id="input-profile-name"
                type="text"
                required
                minLength={2}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-sm font-medium focus:border-emerald-700 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="border-t border-[#eef1ec] pt-3 space-y-2.5">
              <div className="text-xs font-bold text-[#14211b]">
                Ganti Kata Sandi <span className="font-normal text-[#52635b]">(kosongkan jika tidak ingin mengubah)</span>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                  Kata Sandi Saat Ini
                </label>
                <input
                  id="input-current-password"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Masukkan kata sandi lama..."
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                    Kata Sandi Baru
                  </label>
                  <input
                    id="input-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#52635b] mb-1">
                    Konfirmasi Sandi Baru
                  </label>
                  <input
                    id="input-confirm-password"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ulangi sandi baru"
                    className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] px-3 py-2 text-xs focus:border-emerald-700 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
              <button
                id="btn-save-profile"
                type="submit"
                disabled={savingProfile}
                className="rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 px-4 py-2 text-xs font-bold text-white cursor-pointer"
              >
                {savingProfile ? "Menyimpan..." : "Simpan Perubahan"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
