"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert, Lock, CheckCircle2, LogOut } from "lucide-react";

export default function GantiSandiPage() {
  const router = useRouter();
  const [userEmail, setUserEmail] = useState("");
  const [userName, setUserName] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.user) {
          router.replace("/login");
          return;
        }
        setUserEmail(data.user.email || "");
        setUserName(data.user.name || "");
        if (!data.user.mustChangePassword) {
          router.replace("/");
        }
      })
      .catch(() => {});
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (newPassword.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword === currentPassword) {
      setError("Kata sandi baru harus berbeda dari kata sandi awal.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: userName || undefined,
          currentPassword,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal mengganti kata sandi.");
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Koneksi ke server gagal.");
      setLoading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#f7f8f5] p-6">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#dfe5de] shadow-sm p-7 sm:p-9">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700">
          <ShieldAlert className="h-4 w-4" />
          Keamanan Login Pertama
        </div>
        <h1 className="mt-2 text-2xl font-bold text-[#14211b]">Wajib Ganti Kata Sandi</h1>
        <p className="mt-1.5 text-sm text-[#52635b]">
          Sebelum masuk ke aplikasi{userEmail ? ` (${userEmail})` : ""}, ganti kata sandi awal Anda dengan kata sandi pribadi minimal 8 karakter.
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="current-password" className="block text-xs font-semibold text-[#14211b] mb-1.5">
              Kata Sandi Saat Ini (Sandi Awal)
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="current-password"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                placeholder="Masukkan kata sandi awal"
              />
            </div>
          </div>

          <div>
            <label htmlFor="new-password" className="block text-xs font-semibold text-[#14211b] mb-1.5">
              Kata Sandi Baru (Minimal 8 Karakter)
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                placeholder="Minimal 8 karakter"
              />
            </div>
          </div>

          <div>
            <label htmlFor="confirm-password" className="block text-xs font-semibold text-[#14211b] mb-1.5">
              Ulangi Kata Sandi Baru
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="confirm-password"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                placeholder="Ketik ulang kata sandi baru"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            {loading ? "Menyimpan..." : "Simpan Kata Sandi Baru & Masuk"}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-[#dfe5de] flex justify-center">
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52635b] hover:text-red-700 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar dan ganti akun
          </button>
        </div>
      </div>
    </div>
  );
}
