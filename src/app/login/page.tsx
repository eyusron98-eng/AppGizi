"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Lock, User, ArrowRight, CheckCircle2 } from "lucide-react";

const DEMO_ACCOUNTS = [
  { label: "Admin Pusat", identifier: "admin@appgizi.id", desc: "Gizi + Keuangan + Mode Uji" },
  { label: "PIC Dapur", identifier: "pic.cipaku@appgizi.id", desc: "Gizi + Keuangan Cipaku 02" },
  { label: "Ahli Gizi (AG)", identifier: "ag.cipaku@appgizi.id", desc: "Khusus Modul Gizi" },
  { label: "Operator Dapur", identifier: "dapur.cipaku@appgizi.id", desc: "Khusus Pencatatan Dapur" },
  { label: "Auditor", identifier: "auditor@appgizi.id", desc: "Read-only Gizi & Keuangan" },
];

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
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
        body: JSON.stringify({ identifier, email: identifier, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Gagal login");
        setLoading(false);
        return;
      }
      router.push(data.landingPath || "/");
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
            <img src="/icon.svg" alt="AppGizi & Keuangan MBG" className="h-11 w-11 rounded-xl" />
            <div>
              <div className="text-xl font-bold tracking-tight">Portal SPPG MBG</div>
              <div className="text-xs text-emerald-300/90 font-medium">
                Terpadu: Modul Gizi (TKPI/AKG) &amp; Modul Keuangan MBG
              </div>
            </div>
          </div>

          <div className="mt-14 max-w-lg">
            <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight text-white">
              Satu pintu untuk operasional Gizi dan Keuangan setiap dapur SPPG.
            </h1>
            <p className="mt-4 text-sm sm:text-base text-emerald-100/80 leading-relaxed">
              Setiap akun otomatis diarahkan ke ruang kerja sesuai perannya — Ahli Gizi, Operator Dapur, Akuntan, Aslap, Asisten, PIC Dapur, Yayasan, Auditor, hingga Admin Pusat.
            </p>

            <ul className="mt-8 space-y-3.5 text-sm text-emerald-100/90">
              {[
                "Modul Gizi: Kalkulator TKPI/DKBM, Siklus Menu, Pencatatan Dapur & Laporan AKG",
                "Modul Keuangan MBG: Rencana Ops, Pengajuan, Persetujuan, Realisasi Massal & Buku Kas",
                "Dokumen & Pelaporan PPK: Berita Acara, Kwitansi Harian, POP, & LPDH (.xlsx)",
                "Cepat dengan PostgreSQL + sinkron bukti & TTD Google Drive",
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
          <span>Gizi (TKPI • AKG) • Keuangan MBG (LPDH PPK)</span>
          <span>1 Link • Multi-SPPG RBAC</span>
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
            Masuk dengan <strong>Email</strong> (akun Gizi) atau <strong>Username</strong> (akun Keuangan MBG).
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#14211b] mb-1.5">
                Email atau Username
              </label>
              <div className="relative">
                <User className="h-4 w-4 text-[#52635b] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="text"
                  autoComplete="username"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-xl border border-[#dfe5de] bg-[#f9faf8] pl-10 pr-4 py-2.5 text-sm focus:border-emerald-700 focus:bg-white focus:outline-none"
                  placeholder="contoh: eriyus6, akuntan1, atau ag.cipaku@appgizi.id"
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
                  autoComplete="current-password"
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
            <div className="text-xs font-semibold text-[#52635b] mb-2">
              Akun Demo Gizi (sandi: <span className="font-num text-[#14211b]">password123</span>) — atau gunakan username &amp; sandi asli Keuangan MBG Anda.
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.identifier}
                  type="button"
                  onClick={() => {
                    setIdentifier(acc.identifier);
                    setPassword("password123");
                  }}
                  className={`text-left rounded-xl border px-3 py-2 transition-colors cursor-pointer ${
                    identifier === acc.identifier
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
