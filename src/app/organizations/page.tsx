"use client";

import React, { useEffect, useState } from "react";
import { Building2, ChefHat, Users, Plus, X, CheckCircle2, AlertCircle, Pencil } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ROLE_LABELS } from "@/lib/constants";

interface SppgItem {
  id: string;
  code: string;
  name: string;
  region: string;
  address: string;
  phone: string | null;
  email: string | null;
  headName: string;
  nutritionistName: string;
  letterheadNote: string | null;
  kitchens: {
    id: string;
    code: string;
    name: string;
    address: string;
    picName: string;
    dailyCapacity: number;
  }[];
  _count: { users: number; menuCycles: number };
}

interface UserItem {
  id: string;
  name: string;
  email: string;
  role: string;
  sppg: { id: string; name: string } | null;
  kitchen: { id: string; name: string } | null;
}

export default function OrganizationsPage() {
  const [userRole, setUserRole] = useState("");
  const [sppgs, setSppgs] = useState<SppgItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [modal, setModal] = useState<"sppg" | "edit-sppg" | "kitchen" | "user" | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [sppgForm, setSppgForm] = useState({
    code: "",
    name: "",
    region: "",
    address: "",
    phone: "",
    email: "",
    headName: "",
    nutritionistName: "",
    letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
  });

  const [editSppgForm, setEditSppgForm] = useState({
    id: "",
    code: "",
    name: "",
    region: "",
    address: "",
    phone: "",
    email: "",
    headName: "",
    nutritionistName: "",
    letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
  });

  const [kitchenForm, setKitchenForm] = useState({
    sppgId: "",
    code: "",
    name: "",
    address: "",
    picName: "",
    dailyCapacity: 1200,
  });

  function generateClientPassword(length = 12): string {
    const charset = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#$%&*";
    const arr = new Uint32Array(length);
    window.crypto.getRandomValues(arr);
    return Array.from(arr, (n) => charset[n % charset.length]).join("");
  }

  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "OPERATOR_DAPUR",
    sppgId: "",
    kitchenId: "",
  });
  const [showNewUserPassword, setShowNewUserPassword] = useState(false);

  async function loadAll() {
    const [sRes, uRes] = await Promise.all([
      fetch("/api/sppg").then((r) => (r.ok ? r.json() : { sppgs: [] })),
      fetch("/api/users").then((r) => (r.ok ? r.json() : { users: [] })),
    ]);
    const sList: SppgItem[] = sRes.sppgs || [];
    setSppgs(sList);
    if (sList.length > 0 && !kitchenForm.sppgId) {
      setKitchenForm((prev) => ({ ...prev, sppgId: sList[0].id }));
      setUserForm((prev) => ({ ...prev, sppgId: sList[0].id }));
    }
    setUsers(uRes.users || []);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/sppg").then((r) => (r.ok ? r.json() : { sppgs: [] })),
      fetch("/api/users").then((r) => (r.ok ? r.json() : { users: [] })),
    ]).then(([meRes, sRes, uRes]) => {
      if (cancelled) return;
      if (meRes?.user?.role) setUserRole(meRes.user.role);
      const sList: SppgItem[] = sRes.sppgs || [];
      setSppgs(sList);
      if (sList.length > 0) {
        setKitchenForm((prev) => (prev.sppgId ? prev : { ...prev, sppgId: sList[0].id }));
        setUserForm((prev) => (prev.sppgId ? prev : { ...prev, sppgId: sList[0].id }));
      }
      setUsers(uRes.users || []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function openEditSppgModal(s: SppgItem) {
    setEditSppgForm({
      id: s.id,
      code: s.code,
      name: s.name,
      region: s.region,
      address: s.address,
      phone: s.phone || "",
      email: s.email || "",
      headName: s.headName,
      nutritionistName: s.nutritionistName,
      letterheadNote: s.letterheadNote || "SATUAN PELAYANAN PEMENUHAN GIZI",
    });
    setModal("edit-sppg");
  }

  async function handleCreateSppg(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/sppg", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sppgForm),
    });
    const d = await res.json();
    if (!res.ok) {
      setToast({ type: "err", text: d.error || "Gagal menambah SPPG" });
    } else {
      setModal(null);
      setToast({ type: "ok", text: `SPPG "${d.sppg.name}" berhasil ditambahkan.` });
      setSppgForm({
        code: "",
        name: "",
        region: "",
        address: "",
        phone: "",
        email: "",
        headName: "",
        nutritionistName: "",
        letterheadNote: "SATUAN PELAYANAN PEMENUHAN GIZI",
      });
      loadAll();
    }
  }

  async function handleUpdateSppg(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/sppg", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editSppgForm),
    });
    const d = await res.json();
    if (!res.ok) {
      setToast({ type: "err", text: d.error || "Gagal memperbarui Kop & Profil SPPG" });
    } else {
      setModal(null);
      setToast({ type: "ok", text: `Kop surat & profil "${d.sppg.name}" berhasil diperbarui.` });
      loadAll();
    }
  }

  async function handleCreateKitchen(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/kitchens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(kitchenForm),
    });
    const d = await res.json();
    if (!res.ok) {
      setToast({ type: "err", text: d.error || "Gagal menambah dapur" });
    } else {
      setModal(null);
      setToast({ type: "ok", text: `Dapur "${d.kitchen.name}" berhasil ditambahkan.` });
      setKitchenForm((p) => ({ ...p, code: "", name: "", address: "", picName: "" }));
      loadAll();
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...userForm,
        sppgId: userForm.sppgId || null,
        kitchenId: userForm.kitchenId || null,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      setToast({ type: "err", text: d.error || "Gagal menambah pengguna" });
    } else {
      setModal(null);
      setToast({ type: "ok", text: `Akun "${d.user.name}" berhasil dibuat. Pengguna wajib mengganti kata sandi saat login pertama.` });
      setUserForm((p) => ({ ...p, name: "", email: "", password: "" }));
      setShowNewUserPassword(false);
      loadAll();
    }
  }

  const isAdmin = userRole === "ADMIN_PUSAT";
  const selectedSppgForUser = sppgs.find((s) => s.id === userForm.sppgId);

  return (
    <AppShell
      title="Manajemen SPPG, Dapur & Pengguna"
      subtitle="Hierarki organisasi multi-SPPG, kop resmi laporan MBG, kapasitas dapur produksi, dan hak akses (RBAC)"
      actions={
        isAdmin ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setModal("kitchen")}
              className="inline-flex items-center gap-1 rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" /> Dapur
            </button>
            <button
              type="button"
              onClick={() => setModal("user")}
              className="inline-flex items-center gap-1 rounded-xl border border-[#dfe5de] bg-white hover:bg-[#f1f4ee] px-3 py-2 text-xs font-semibold cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-700" /> Pengguna
            </button>
            <button
              type="button"
              onClick={() => setModal("sppg")}
              className="inline-flex items-center gap-1 rounded-xl bg-[#0f5132] hover:bg-[#0b3d26] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Unit SPPG
            </button>
          </div>
        ) : (
          <span className="rounded-xl border border-[#dfe5de] bg-[#f7f8f5] px-3 py-1.5 text-xs font-medium text-[#52635b]">
            Mode Lihat Saja • Penambahan &amp; Edit Kop SPPG khusus Admin Pusat
          </span>
        )
      }
    >
      {toast && (
        <div
          className={`mb-4 rounded-xl border px-4 py-3 text-sm font-medium flex items-center gap-2 ${
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          {toast.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {toast.text}
        </div>
      )}

      {/* SPPG & Kitchens List */}
      <div className="space-y-4 mb-8">
        {sppgs.map((s) => (
          <div key={s.id} className="bg-white rounded-2xl border border-[#dfe5de] p-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#eef1ec] pb-4">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-num font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                      {s.code}
                    </span>
                    <h2 className="text-base font-bold text-[#14211b]">{s.name}</h2>
                  </div>
                  <p className="text-xs text-[#52635b] mt-1">{s.address}</p>
                  {(s.phone || s.email) && (
                    <p className="text-[11px] text-[#52635b] font-num mt-0.5">
                      {s.phone ? `Telp. ${s.phone}` : ""}
                      {s.phone && s.email ? " • " : ""}
                      {s.email ? `Email: ${s.email}` : ""}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="text-xs text-[#52635b] space-y-0.5 text-right">
                  <div>Kepala SPPG: <strong className="text-[#14211b]">{s.headName}</strong></div>
                  <div>Ahli Gizi PJ: <strong className="text-[#14211b]">{s.nutritionistName}</strong></div>
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => openEditSppgModal(s)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900 cursor-pointer"
                  >
                    <Pencil className="h-3 w-3" /> Edit Kop &amp; Profil SPPG
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4">
              <div className="text-xs font-bold text-[#52635b] mb-2.5 flex items-center gap-1.5">
                <ChefHat className="h-3.5 w-3.5 text-emerald-700" /> Dapur Produksi ({s.kitchens.length} unit)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {s.kitchens.map((k) => (
                  <div key={k.id} className="rounded-xl border border-[#e7ece6] bg-[#f9faf8] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#14211b]">{k.name}</span>
                      <span className="text-[11px] font-num text-emerald-800 font-semibold">{k.code}</span>
                    </div>
                    <div className="text-[11px] text-[#52635b] mt-1">{k.address}</div>
                    <div className="mt-2 pt-2 border-t border-[#e7ece6] flex justify-between text-[11px]">
                      <span className="text-[#52635b]">PIC: <strong className="text-[#14211b]">{k.picName}</strong></span>
                      <span className="font-num font-semibold text-emerald-900">
                        Kap. {k.dailyCapacity.toLocaleString("id-ID")} porsi/hr
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Users RBAC Table */}
      <div className="bg-white rounded-2xl border border-[#dfe5de] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dfe5de] flex items-center gap-2">
          <Users className="h-4.5 w-4.5 text-emerald-700" />
          <h2 className="text-base font-bold text-[#14211b]">Daftar Pengguna &amp; Hak Akses (RBAC)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-[#f7f8f5] border-b border-[#dfe5de] text-left text-xs font-semibold text-[#52635b]">
              <tr>
                <th className="py-3 px-4">Nama &amp; Email</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">Unit SPPG</th>
                <th className="py-3 px-4">Unit Dapur</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#eef1ec]">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#f9faf8]">
                  <td className="py-3 px-4">
                    <div className="font-semibold text-[#14211b]">{u.name}</div>
                    <div className="text-xs text-[#52635b]">{u.email}</div>
                  </td>
                  <td className="py-3 px-3">
                    <span className="rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                      {ROLE_LABELS[u.role] || u.role}
                    </span>
                  </td>
                  <td className="py-3 px-3 text-xs">{u.sppg?.name || "Pusat (Semua SPPG)"}</td>
                  <td className="py-3 px-4 text-xs text-[#52635b]">{u.kitchen?.name || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      {modal === "sppg" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form onSubmit={handleCreateSppg} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-xl">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold">Tambah Unit SPPG Baru</h3>
              <button type="button" onClick={() => setModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Kode (mis. SPPG-SMG-01)" value={sppgForm.code} onChange={(e) => setSppgForm({ ...sppgForm, code: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
              <input required placeholder="Wilayah (mis. Kabupaten Bandung)" value={sppgForm.region} onChange={(e) => setSppgForm({ ...sppgForm, region: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            </div>
            <input required placeholder="Nama Resmi SPPG (untuk Kop Laporan)" value={sppgForm.name} onChange={(e) => setSppgForm({ ...sppgForm, name: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            <input required placeholder="Alamat Lengkap (untuk Kop Laporan)" value={sppgForm.address} onChange={(e) => setSppgForm({ ...sppgForm, address: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <input placeholder="Telepon (opsional)" value={sppgForm.phone} onChange={(e) => setSppgForm({ ...sppgForm, phone: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
              <input type="email" placeholder="Email (opsional)" value={sppgForm.email} onChange={(e) => setSppgForm({ ...sppgForm, email: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Nama Kepala SPPG" value={sppgForm.headName} onChange={(e) => setSppgForm({ ...sppgForm, headName: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
              <input required placeholder="Nama Ahli Gizi PJ" value={sppgForm.nutritionistName} onChange={(e) => setSppgForm({ ...sppgForm, nutritionistName: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Simpan SPPG</button>
            </div>
          </form>
        </div>
      )}

      {modal === "edit-sppg" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form onSubmit={handleUpdateSppg} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-xl">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold">Edit Kop Surat &amp; Profil SPPG ({editSppgForm.code})</h3>
              <button type="button" onClick={() => setModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Baris Atas Kop</label>
              <input value={editSppgForm.letterheadNote} onChange={(e) => setEditSppgForm({ ...editSppgForm, letterheadNote: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Nama Resmi SPPG (Cetak Tebal di Kop)</label>
              <input required value={editSppgForm.name} onChange={(e) => setEditSppgForm({ ...editSppgForm, name: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm font-semibold" />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Alamat Lengkap di Kop</label>
              <textarea required rows={2} value={editSppgForm.address} onChange={(e) => setEditSppgForm({ ...editSppgForm, address: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Telepon / HP</label>
                <input value={editSppgForm.phone} onChange={(e) => setEditSppgForm({ ...editSppgForm, phone: e.target.value })} placeholder="08..." className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Email Resmi</label>
                <input type="email" value={editSppgForm.email} onChange={(e) => setEditSppgForm({ ...editSppgForm, email: e.target.value })} placeholder="sppg...@gmail.com" className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Kepala SPPG</label>
                <input required value={editSppgForm.headName} onChange={(e) => setEditSppgForm({ ...editSppgForm, headName: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52635b] mb-1">Ahli Gizi PJ</label>
                <input required value={editSppgForm.nutritionistName} onChange={(e) => setEditSppgForm({ ...editSppgForm, nutritionistName: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-xs" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Simpan Kop SPPG</button>
            </div>
          </form>
        </div>
      )}

      {modal === "kitchen" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form onSubmit={handleCreateKitchen} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-xl">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold">Tambah Dapur Produksi</h3>
              <button type="button" onClick={() => setModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <select value={kitchenForm.sppgId} onChange={(e) => setKitchenForm({ ...kitchenForm, sppgId: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm">
              {sppgs.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input required placeholder="Kode Dapur (DPR-...)" value={kitchenForm.code} onChange={(e) => setKitchenForm({ ...kitchenForm, code: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
              <input required type="number" placeholder="Kapasitas/hari" value={kitchenForm.dailyCapacity} onChange={(e) => setKitchenForm({ ...kitchenForm, dailyCapacity: Number(e.target.value) })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm font-num" />
            </div>
            <input required placeholder="Nama Dapur" value={kitchenForm.name} onChange={(e) => setKitchenForm({ ...kitchenForm, name: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            <input required placeholder="Alamat Dapur" value={kitchenForm.address} onChange={(e) => setKitchenForm({ ...kitchenForm, address: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            <input required placeholder="Penanggung Jawab (PIC) Dapur" value={kitchenForm.picName} onChange={(e) => setKitchenForm({ ...kitchenForm, picName: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Simpan Dapur</button>
            </div>
          </form>
        </div>
      )}

      {modal === "user" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <form onSubmit={handleCreateUser} className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-3 shadow-xl">
            <div className="flex justify-between items-center">
              <h3 className="text-base font-bold">Tambah Akun Pengguna</h3>
              <button type="button" onClick={() => setModal(null)}><X className="h-5 w-5" /></button>
            </div>
            <input required placeholder="Nama Lengkap" value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input required type="email" placeholder="Email" value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} className="rounded-xl border border-[#dfe5de] px-3 py-2 text-sm" />
              <div className="flex gap-1.5">
                <input
                  required
                  minLength={8}
                  type={showNewUserPassword ? "text" : "password"}
                  placeholder="Kata Sandi Awal (min 8)"
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                  className="min-w-0 flex-1 rounded-xl border border-[#dfe5de] px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    setUserForm((p) => ({ ...p, password: generateClientPassword(12) }));
                    setShowNewUserPassword(true);
                  }}
                  className="shrink-0 rounded-xl border border-emerald-700 bg-emerald-50 px-2.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 cursor-pointer"
                >
                  Acak
                </button>
              </div>
            </div>
            <p className="text-[11px] text-[#52635b]">
              Buat kata sandi awal unik per akun (tombol <strong>Acak</strong>). Pengguna wajib mengganti kata sandi saat login pertama.
            </p>
            <select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm">
              {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select value={userForm.sppgId} onChange={(e) => setUserForm({ ...userForm, sppgId: e.target.value, kitchenId: "" })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm">
              <option value="">Pusat (Semua SPPG)</option>
              {sppgs.map((s) => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
            </select>
            {selectedSppgForUser && (
              <select value={userForm.kitchenId} onChange={(e) => setUserForm({ ...userForm, kitchenId: e.target.value })} className="w-full rounded-xl border border-[#dfe5de] px-3 py-2 text-sm">
                <option value="">Semua Dapur di SPPG ini</option>
                {selectedSppgForUser.kitchens.map((k) => <option key={k.id} value={k.id}>{k.code} — {k.name}</option>)}
              </select>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModal(null)} className="rounded-xl border border-[#dfe5de] px-4 py-2 text-xs font-semibold">Batal</button>
              <button type="submit" className="rounded-xl bg-[#0f5132] px-4 py-2 text-xs font-semibold text-white cursor-pointer">Buat Akun</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
