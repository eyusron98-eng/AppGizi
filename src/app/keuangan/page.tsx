"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { SessionUser } from "@/lib/auth";

const KeuanganWorkspace = dynamic(
  () => import("@/components/keuangan/KeuanganWorkspace"),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F2EC] gap-3">
        <div className="h-9 w-9 rounded-full border-3 border-[#E3E0D6] border-t-[#15663E] animate-spin" />
        <div className="text-sm font-medium text-[#6E7B70]">Memuat Modul Keuangan MBG…</div>
      </div>
    ),
  }
);

function mapToFinRole(role: string): string | null {
  switch (role) {
    case "ADMIN_PUSAT":
      return "admin";
    case "PIC_DAPUR":
      return "pic";
    case "YAYASAN":
    case "AUDITOR":
      return "yayasan";
    case "AKUNTAN":
      return "akuntan";
    case "ASLAP":
      return "aslap";
    case "ASISTEN_ADMIN":
      return "asisten";
    default:
      return null;
  }
}

const GIZI_ROLES = new Set(["ADMIN_PUSAT", "PIC_DAPUR", "AHLI_GIZI", "OPERATOR_DAPUR", "AUDITOR"]);

export default function KeuanganPage() {
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.user) {
          router.replace("/login");
          return;
        }
        const finRole = mapToFinRole(data.user.role);
        if (!finRole) {
          router.replace("/");
          return;
        }
        setUser(data.user);
      })
      .catch(() => router.replace("/login"))
      .finally(() => setLoading(false));
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  if (loading || !user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F2EC] gap-3">
        <div className="h-9 w-9 rounded-full border-3 border-[#E3E0D6] border-t-[#15663E] animate-spin" />
        <div className="text-sm font-medium text-[#6E7B70]">Menyiapkan ruang kerja Keuangan MBG…</div>
      </div>
    );
  }

  const finRole = mapToFinRole(user.role)!;
  const initialSession = {
    token: `appgizi-${user.userId}`,
    user: {
      id: user.legacyUserId || user.userId,
      username: user.username || user.email,
      nama: user.name,
      role: finRole,
      dapur: user.finDapurId || "",
    },
  };

  return (
    <KeuanganWorkspace
      initialSession={initialSession}
      canAccessGizi={GIZI_ROLES.has(user.role)}
      isAuditor={user.role === "AUDITOR"}
      onGoGizi={() => router.push("/")}
      onLogout={handleLogout}
    />
  );
}
