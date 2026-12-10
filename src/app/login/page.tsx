"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, Mail, ArrowRight, CheckCircle2 } from "lucide-react";

const DEMO_ACCOUNTS = [
  { label: "Admin Pusat", email: "admin@appgizi.id", desc: "Akses 4 SPPG & Master" },
  { label: "Kepala SPPG", email: "kepala.cipaku@appgizi.id", desc: "SPPG Cipaku 2" },
  { label: "Ahli Gizi (AG)", email: "ag.cipaku@appgizi.id", desc: "Konfirmasi Menu Cipaku 2" },
  { label: "Ahli Gizi (AG)", email: "ag.mekarsari@appgizi.id", desc: "Konfirmasi Menu Mekarsari" },
  { label: "Operator Dapur", email: "dapur.cipaku@appgizi.id", desc: "Dapur Cipaku 2" },
  { label: "Auditor", email: "auditor@appgizi.id", desc: "Read-only Laporan" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("admin@appgizi.id");
  const [password, setPassword] = useState("password123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal login");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Koneksi ke server gagal");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#f7f8f5]">
      {/* Left Brand Panel */}
      <div className="lg:col-span-6 bg-[#0f291e] text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            <img src="/icon.svg" alt="AppGizi SPPG" className="h-11 w-11 rounded-xl" />
            <div>
              <div className="text-xl font-bold tracking-tight">AppGizi SPPG</div>
              <div className="text-xs text-emerald-300/90 font-medium">
                Sistem Pencatatan, Perhitungan & Pelaporan Gizi Multi-SPPG
              </div>
            </div>
          </div>

          <div className="mt-14 max-w-lg">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight text-white">
              Akurasi gizi di setiap dapur, transparansi laporan di setiap SPPG.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-emerald-100/80 leading-relaxed">
              Dirancang khusus untuk operasional Satuan Pelayanan Pemenuhan Gizi (SPPG) dengan standar perhitungan TKPI Kemenkes, DKBM, faktor konversi BDD &amp; serapan minyak, serta pembanding AKG Permenkes No. 28/2019.
            </p>

            <ul className="mt-8 space-y-3.5 text-sm text-emerald-100/90">
              {[
                "Kalkulator gizi transparan (Berat Kotor BDD, Matang Fk, URT, & Serapan Minyak)",
                "Siklus menu standar untuk 8 kelompok sasaran MBG (PAUD, SD, SMP/SMA, Bumil, Busui, Balita)",
                "Pencatatan harian dapur mobile-friendly dengan verifikasi Ahli Gizi",
                "Export Laporan Periodik SPPG siap cetak (PDF) & multi-sheet Excel (.xlsx)",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-white/10 text-xs text-emerald-200/60 flex flex-wrap justify-between gap-2">
          <span>Standar: TKPI Kemenkes • DKBM • Permenkes No. 28/2019</span>
          <span>PWA Ready • Multi-SPPG RBAC</span>
        </div>
      </div>

      {/* Right Login Form */}
      <div className="lg:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white rounded-2xl border border-[#dfe5de] shadow-sm p-7 sm:p-9">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-800">
            <ShieldCheck className="h-4 w-4" />
            Masuk ke Ruang Kerja
          </div>
          <h2 className="mt-2 text-2xl font-bold text-[#14211b]">Selamat Datang Kembali</h2>
          <p className="mt-1 text-sm text-[#52635b]">
            Gunakan akun SPPG atau dapur Anda untuk melanjutkan.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#14211b] mb-1.5">
                Alamat Email
              </label>
              <div className="relative">
                <Mail className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                  placeholder="nama@appgizi.id"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#14211b] mb-1.5">
                Kata Sandi
              </label>
              <div className="relative">
                <Lock className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                  placeholder="••••••••"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <button
              id="btn-login-submit"
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] disabled:opacity-60 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer"
            >
              {loading ? "Memverifikasi..." : "Masuk ke Aplikasi"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {/* Quick Role Switcher for Testing */}
          <div className="mt-7 pt-6 border-t border-[#dfe5de]">
            <div className="text-xs font-semibold text-[#52635b] mb-2.5">
              Akun Demo Uji Coba (Kata sandi: <span className="font-num text-[#14211b]">password123</span>)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  onClick={() => {
                    setEmail(acc.email);
                    setPassword("password123");
                  }}
                  className={`text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer ${
                    email === acc.email
                      ? "border-emerald-700 bg-emerald-50/70"
                      : "border-[#dfe5de] hover:bg-[#f7f8f5]"
                  }`}
                >
                  <div className="text-xs font-bold text-[#14211b]">{acc.label}</div>
                  <div className="text-[11px] text-[#52635b] truncate">{acc.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
