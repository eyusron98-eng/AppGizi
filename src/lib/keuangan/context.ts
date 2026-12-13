import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { SessionUser, LegacyFinRole } from "@/lib/auth";
import { toFinRole } from "@/lib/auth";
import { PERAN_SEBAGAI, normNB, nowTimestamp, todayStr } from "./constants";

export interface FinActor {
  /** Legacy-compatible user ID (U001, U003, ... or cuid) used in created_by / TTD keys */
  id: string;
  /** Real Prisma User.id */
  prismaUserId: string;
  username: string;
  nama: string;
  role: LegacyFinRole;
  realRole: string;
  dapur: string;
  sebagai: boolean;
  readonly: boolean;
}

export interface FinResult<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export type FinParams = Record<string, unknown>;

export function resolveFinActor(session: SessionUser, params: FinParams): FinActor | null {
  const finRole = toFinRole(session.role);
  if (!finRole) return null;
  // Auditor berlingkup satu SPPG tidak dipetakan ke "yayasan" (baca semua dapur);
  // lihat api/keuangan/route.ts (review keenam, arsitektur).
  if (session.role === "AUDITOR" && session.sppgId) return null;

  const base: FinActor = {
    id: session.legacyUserId || session.userId,
    prismaUserId: session.userId,
    username: session.username || session.email,
    nama: session.name,
    role: finRole,
    realRole: session.role,
    dapur: session.finDapurId || "",
    sebagai: false,
    readonly: session.role === "AUDITOR",
  };

  // Mode Uji Admin ("Bertindak sebagai"): hanya ADMIN_PUSAT asli yang bisa
  const sebagai = String(params.sebagai || "");
  if (session.role === "ADMIN_PUSAT" && sebagai && PERAN_SEBAGAI.includes(sebagai)) {
    const perluDapur = sebagai === "akuntan" || sebagai === "pic" || sebagai === "aslap";
    const dapur = perluDapur ? String(params.sebagai_dapur || "") : "";
    if (!perluDapur || dapur) {
      return {
        ...base,
        role: sebagai as LegacyFinRole,
        dapur,
        sebagai: true,
      };
    }
  }

  return base;
}

export async function logFinActivity(userId: string, action: string, reference = ""): Promise<void> {
  try {
    await prisma.finAuditLog.create({
      data: {
        timestamp: nowTimestamp(),
        userId: userId || "",
        action,
        reference: reference || "",
      },
    });
  } catch {
    // non-fatal
  }
}

// Pembaca opsional: di dalam transaksi interaktif, pakai klien transaksi supaya tidak
// meminjam koneksi kedua dari pool (review keenam, dokumen.ts:1097).
type DbBaca = Pick<Prisma.TransactionClient, "sppg" | "user">;
export async function listDapurRows(db: DbBaca = prisma) {
  const sppgs = await db.sppg.findMany({
    where: { finDapurId: { not: null } },
    orderBy: { finDapurId: "asc" },
  });
  return sppgs.map((s) => ({
    id: s.finDapurId!,
    sppgId: s.id,
    nama: s.name,
    alamat: s.address || "",
    kode: s.finKode || s.finDapurId!,
    telepon: s.phone || "",
    email: s.email || "",
  }));
}

export async function getUserDisplayMaps(db: DbBaca = prisma) {
  const users = await db.user.findMany({
    select: { id: true, legacyUserId: true, name: true, role: true, isActive: true, sppg: { select: { finDapurId: true } } },
  });
  const names: Record<string, string> = {};
  const roles: Record<string, string> = {};
  const list: { id: string; nama: string; role: string; dapur: string; aktif: boolean }[] = [];

  for (const u of users) {
    const finRole = toFinRole(u.role) || u.role.toLowerCase();
    const fid = u.legacyUserId || u.id;
    names[fid] = u.name;
    names[u.id] = u.name;
    roles[fid] = finRole;
    roles[u.id] = finRole;
    list.push({
      id: fid,
      nama: u.name,
      role: finRole,
      dapur: u.sppg?.finDapurId || "",
      aktif: u.isActive,
    });
  }
  return { names, roles, list };
}

export async function findActiveDapurUser(
  dapurId: string,
  finRole: LegacyFinRole,
  db: DbBaca = prisma,
): Promise<{ id: string; nama: string } | null> {
  const { list } = await getUserDisplayMaps(db);
  const hit = list.find((u) => u.role === finRole && u.dapur === dapurId && u.aktif);
  return hit ? { id: hit.id, nama: hit.nama } : null;
}

export async function siapkanNoBuktiDb(
  raw: unknown,
  dapurId: string,
  tanggal: string,
  kecualiId?: string | null
): Promise<{ value?: string; otomatis?: boolean; error?: string }> {
  const s = String(raw == null ? "" : raw).trim();
  const existing = await prisma.finTransaksi.findMany({
    select: { id: true, noBukti: true },
  });
  const dipakai = new Set<string>();
  for (const t of existing) {
    if (t.id !== kecualiId && t.noBukti) dipakai.add(normNB(t.noBukti));
  }

  if (s === "") {
    const dapurs = await listDapurRows();
    const d = dapurs.find((x) => x.id === dapurId);
    const awalan = `${d?.kode || dapurId || "SPPG"}-${String(tanggal || todayStr()).substring(0, 10).replace(/-/g, "")}-`;
    for (let n = 1; n < 10000; n++) {
      const c = awalan + String(n).padStart(3, "0");
      if (!dipakai.has(normNB(c))) return { value: c, otomatis: true };
    }
  }
  if (/^[\s\-\u2013\u2014_.\/]*$/.test(s)) {
    return {
      error: `Nomor bukti tidak boleh "${s}". Kosongkan bila nota tidak bernomor — aplikasi membuatkan nomor unik.`,
    };
  }
  if (dipakai.has(normNB(s))) {
    return {
      error: `Nomor bukti "${s}" sudah dipakai transaksi lain. Bila notanya memang berbeda (mis. dari toko lain), tambahkan kode toko, cth. ${s}-TOKOA.`,
    };
  }
  return { value: s };
}

// ── Nomor bukti: dipesan di dalam transaksi tulis ─────────────

/** Data buku kas berubah di antara pembacaan awal dan penulisan (periode ditutup, baris dihapus). */
export class BukuKasBerubah extends Error {}

/** Nomor bukti baru saja dipakai baris lain oleh permintaan yang berjalan bersamaan. */
export class NoBuktiBentrok extends Error {
  constructor(public noBukti: string) {
    super(
      `Nomor bukti "${noBukti}" baru saja dipakai transaksi lain. Muat ulang, lalu ulangi.`
    );
  }
}

/**
 * Kunci transaksi Postgres (dilepas otomatis saat transaksi selesai). Semua penulisan
 * yang memakai ruang nomor yang sama berjalan bergiliran di sini.
 */
export async function kunciRuangNomor(db: Prisma.TransactionClient, ruang: string) {
  await db.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${ruang}))) AS k`;
}

/** Ruang kunci per dapur untuk periode dan saldo (top-up, buka periode). */
export function ruangDapur(dapurId: string) {
  return `fin:dapur:${dapurId}`;
}

/**
 * Panggil di dalam transaksi tulis, tepat sebelum baris buku kas dibuat/diubah.
 * Mengunci ruang nomor bukti lalu memastikan nomor yang akan ditulis belum dipakai
 * baris lain dan tidak ganda di antara baris itu sendiri (termasuk akhiran -ADM).
 * Tidak ada indeks unik di kolom ini, jadi pengecekan di bawah kunci inilah penjaganya.
 */
export async function pastikanNoBuktiBebas(
  db: Prisma.TransactionClient,
  baris: { id: string; noBukti: string }[]
): Promise<void> {
  if (!baris.some((b) => normNB(b.noBukti))) return;
  await kunciRuangNomor(db, "fin:no-bukti");
  const ids = new Set(baris.map((b) => b.id));
  const lain = await db.finTransaksi.findMany({
    where: { noBukti: { not: "" } },
    select: { id: true, noBukti: true },
  });
  const dipakai = new Set(lain.filter((t) => !ids.has(t.id)).map((t) => normNB(t.noBukti)));
  const baru = new Set<string>();
  for (const b of baris) {
    const n = normNB(b.noBukti);
    if (!n) continue;
    if (dipakai.has(n) || baru.has(n)) throw new NoBuktiBentrok(b.noBukti);
    baru.add(n);
  }
}

/** Jalankan transaksi tulis; bentrok nomor bukti menjadi pesan biasa, bukan galat 500. */
/**
 * Di dalam transaksi tulis: kunci dapur, lalu pastikan baris buku kas masih ada,
 * masih milik dapur dan periode yang sama, dan periodenya masih AKTIF
 * (review ketiga, transaksi.ts:175 dan pengajuan.ts:1628).
 */
export async function kunciBarisBukuKas(
  db: Prisma.TransactionClient,
  awal: { id: string; dapurId: string; periodeId: string },
) {
  await kunciRuangNomor(db, ruangDapur(awal.dapurId));
  const kini = await db.finTransaksi.findUnique({ where: { id: awal.id } });
  if (!kini || kini.dapurId !== awal.dapurId || kini.periodeId !== awal.periodeId) {
    throw new BukuKasBerubah("Transaksi ini baru saja diubah atau dihapus. Muat ulang, lalu ulangi.");
  }
  const per = await db.finPeriode.findUnique({ where: { id: kini.periodeId } });
  if (!per || per.status.toUpperCase() !== "AKTIF") {
    throw new BukuKasBerubah("Periode transaksi ini baru saja ditutup. Muat ulang, lalu ulangi.");
  }
  return { tx: kini, periode: per };
}

export async function tulisBukuKas(
  fn: (db: Prisma.TransactionClient) => Promise<void>
): Promise<FinResult | null> {
  try {
    await prisma.$transaction(fn);
    return null;
  } catch (e) {
    if (e instanceof NoBuktiBentrok || e instanceof BukuKasBerubah) {
      return { ok: false, error: e.message };
    }
    throw e;
  }
}
