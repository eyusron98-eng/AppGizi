import crypto from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { FinActor, FinParams, FinResult } from "./context";
import {
  BukuKasBerubah,
  findActiveDapurUser,
  kunciBarisBukuKas,
  getUserDisplayMaps,
  kunciRuangNomor,
  listDapurRows,
  logFinActivity,
  NoBuktiBentrok,
  pastikanNoBuktiBebas,
  ruangDapur,
  siapkanNoBuktiDb,
} from "./context";
import {
  AWALAN_CATATAN_AKUNTAN,
  BIAYA_ADMIN_MAX,
  BIAYA_ADMIN_PREFIX,
  BIAYA_TRANSFER_ANTARBANK,
  JENIS_KATEGORI,
  ROLE_PENYETUJU,
  SUB_BHP,
  bacaJson,
  butuhRencanaRealisasi,
  catatanPengaju,
  cekNotaUrl,
  cekRincian,
  escHtml,
  feeTransfer,
  idUnik,
  imgTtd,
  isFeeLink,
  isLinkedTx,
  nilaiLPDH,
  normNB,
  normRek,
  nowTimestamp,
  pakaiKuitansi,
  parseFee,
  rupiah,
  selisihHari,
  terbilang,
  todayStr,
} from "./constants";
import {
  berkasKeuanganPublik,
  getAssetDataUrl,
  hapusBerkasDriveBuatanSendiri,
  uploadToGoogleDrive,
} from "./drive";
import {
  computeVADb,
  findPeriodeCoveringDateDb,
  mapPengajuanItem,
  mapPeriode,
  mapTx,
  readAllPeriodeDb,
  type PengajuanItemDto,
  type PeriodeDto,
  type TxDto,
} from "./periode";
import { refreshHeaderStatusDb } from "./transaksi";

// ── Helpers ───────────────────────────────────────────────────

/**
 * Baris berubah di antara saat dibaca dan saat disimpan (mis. dua orang
 * menyetujui/merealisasi bersamaan). Transaksi yang melemparnya dibatalkan
 * seluruhnya, jadi tidak ada baris buku kas ganda yang tertinggal.
 */
class KonflikData extends Error {}
const PESAN_KONFLIK =
  "Data baris ini baru saja diubah orang lain. Muat ulang halaman, lalu ulangi.";

type ItemDb = Prisma.TransactionClient | typeof prisma;
type JejakItem = {
  id: string;
  status: string;
  updatedAt: string;
  nominal?: number;
  penerimaId?: string;
  noRek?: string;
  rev?: number;
};

/** Ubah satu baris hanya bila status & revisinya masih sama seperti saat dibaca. */
async function klaimItem(
  db: ItemDb,
  jejak: JejakItem,
  data: Prisma.FinPengajuanItemUpdateManyMutationInput,
): Promise<void> {
  const where: Prisma.FinPengajuanItemWhereInput = {
    id: jejak.id,
    status: jejak.status,
    updatedAt: jejak.updatedAt,
  };
  if (jejak.nominal !== undefined) where.nominal = jejak.nominal;
  if (jejak.penerimaId !== undefined) where.penerimaId = jejak.penerimaId;
  if (jejak.noRek !== undefined) where.noRek = jejak.noRek;
  if (jejak.rev !== undefined) where.rev = jejak.rev;
  // updatedAt hanya berpresisi detik; rev menutup celah dua ubahan dalam detik yang sama.
  const r = await db.finPengajuanItem.updateMany({
    where,
    data: { ...data, rev: { increment: 1 } },
  });
  if (r.count !== 1) throw new KonflikData(PESAN_KONFLIK);
}

function jejakDari(row: {
  id: string;
  status: string;
  updatedAt: string;
  nominal: number;
  penerimaId: string;
  noRek: string;
  rev: number;
}): JejakItem {
  return {
    id: row.id,
    status: row.status,
    updatedAt: row.updatedAt,
    nominal: row.nominal,
    penerimaId: row.penerimaId,
    noRek: row.noRek,
    rev: row.rev,
  };
}

async function denganKlaim(fn: () => Promise<void>): Promise<FinResult | null> {
  try {
    await fn();
    return null;
  } catch (e) {
    if (e instanceof KonflikData || e instanceof NoBuktiBentrok || e instanceof BukuKasBerubah) {
      return { ok: false, error: e.message };
    }
    throw e;
  }
}

/** Kuitansi otomatis yang terlanjur dibuat dihapus lagi bila pencatatannya gagal. */
async function bersihkanKuitansi(ids: string[]): Promise<void> {
  const hasil = await Promise.all(ids.map((id) => hapusBerkasDriveBuatanSendiri(id)));
  const tertinggal = ids.filter((_, i) => !hasil[i]);
  if (tertinggal.length) console.error("[bersihkanKuitansi] kuitansi tertinggal di Drive:", tertinggal.join(","));
}

function deriveHeaderStatus(items: { status: string }[]): string {
  const st = items.map((i) => i.status);
  if (st.includes("MENUNGGU_ADMIN")) return "MENUNGGU_ADMIN";
  if (st.includes("DIAJUKAN")) return "MENUNGGU";
  if (st.includes("REVISI")) return "REVISI";
  return "SELESAI";
}

function validateItemInput(
  it: Record<string, unknown>,
  penerimaMap: Record<string, { id: string; nama: string; bank: string; noRek: string }>
): string | null {
  const jenis = String(it.jenis || "");
  const kategori = String(it.kategori || "");
  if (!jenis || !JENIS_KATEGORI[jenis]) return "Jenis tidak valid";
  if (!kategori || !JENIS_KATEGORI[jenis].includes(kategori)) {
    return `Kategori tidak valid untuk ${jenis}`;
  }
  if (!String(it.uraian || "").trim()) return "Uraian wajib diisi";
  if (!(Number(it.nominal) > 0)) return "Nominal harus lebih dari 0";
  if (!it.penerima_id || !penerimaMap[String(it.penerima_id)]) {
    return "Penerima belum dipilih";
  }
  return null;
}

type NotaTerpakai = {
  tx: Set<string>;
  item: { id: string; n: string }[];
};

/** Muat sekali per permintaan; dipakai ulang untuk setiap baris (temuan 21). */
async function muatNotaTerpakai(): Promise<NotaTerpakai> {
  const [txRows, activeItems] = await Promise.all([
    prisma.finTransaksi.findMany({ where: { noBukti: { not: "" } }, select: { noBukti: true } }),
    prisma.finPengajuanItem.findMany({
      where: {
        notaNo: { not: "" },
        status: { notIn: ["DITOLAK", "DIBATALKAN", "TEREALISASI"] },
      },
      select: { id: true, notaNo: true },
    }),
  ]);
  return {
    tx: new Set(txRows.map((t) => normNB(t.noBukti))),
    item: activeItems.map((it) => ({ id: it.id, n: normNB(it.notaNo) })),
  };
}

async function cekNotaNoDb(
  raw: unknown,
  kecualiItemId?: string | null,
  terpakai?: NotaTerpakai
): Promise<{ value?: string; error?: string }> {
  const s = String(raw == null ? "" : raw).trim();
  if (!s) return { value: "" };
  if (/^[\s\-\u2013\u2014_.\/]*$/.test(s)) {
    return {
      error: `Nomor nota tidak boleh "${s}". Kosongkan bila nota tidak bernomor.`,
    };
  }
  const n = normNB(s);
  const tp = terpakai || (await muatNotaTerpakai());
  if (tp.tx.has(n)) {
    return {
      error: `Nomor nota "${s}" sudah dipakai transaksi lain. Bila notanya berbeda (toko lain), tambahkan kode toko, cth. ${s}-TOKOA.`,
    };
  }
  for (const it of tp.item) {
    if (it.id !== kecualiItemId && it.n === n) {
      return {
        error: `Nomor nota "${s}" sudah dipakai pengajuan lain yang masih berjalan. Tambahkan kode toko bila notanya berbeda.`,
      };
    }
  }
  return { value: s };
}

function htmlKuitansi(d: {
  dapur: string;
  alamat: string;
  nomor: string;
  rupiah: string;
  terbilang: string;
  untuk: string;
  penerima: string;
  rekening: string;
  tanggal: string;
  ref: string;
  penyerah: string;
  ttdPenyerah: string | null;
  ttdPenerima: string | null;
}): string {
  const baris = (k: string, v: string) =>
    `<tr><td style="width:34%;padding:4px 0;vertical-align:top">${k}</td><td style="padding:4px 0">: ${v}</td></tr>`;
  return (
    '<html><head><meta charset="utf-8"></head><body style="font-family:Arial,sans-serif;font-size:12px;color:#111;margin:28px">' +
    `<div style="text-align:center;font-weight:bold;font-size:14px">${escHtml(d.dapur)}</div>` +
    (d.alamat ? `<div style="text-align:center;font-size:11px">${escHtml(d.alamat)}</div>` : "") +
    '<hr style="margin:10px 0 14px"/><div style="text-align:center;font-weight:bold;font-size:16px;letter-spacing:1px">KUITANSI / BUKTI PEMBAYARAN</div>' +
    `<div style="text-align:center;margin-bottom:16px">Nomor: ${escHtml(d.nomor)}</div><table style="width:100%;border-collapse:collapse">` +
    baris("Telah terima dari", escHtml(d.dapur)) +
    baris("Uang sejumlah", `<b>${escHtml(d.rupiah)}</b>`) +
    baris("Terbilang", `<i>${escHtml(d.terbilang)}</i>`) +
    baris("Untuk pembayaran", escHtml(d.untuk)) +
    baris("Dibayarkan kepada", escHtml(d.penerima)) +
    baris("Rekening tujuan", escHtml(d.rekening)) +
    baris("Tanggal pembayaran", escHtml(d.tanggal)) +
    baris("Referensi", escHtml(d.ref)) +
    "</table>" +
    '<table style="width:100%;margin-top:36px;text-align:center"><tr><td style="width:50%">Yang menyerahkan,<br/>Pengawas Keuangan</td><td>Yang menerima,</td></tr>' +
    `<tr><td style="height:70px">${imgTtd(d.ttdPenyerah)}</td><td>${imgTtd(d.ttdPenerima)}</td></tr><tr><td>( ${escHtml(d.penyerah || "................................")} )</td><td>( ${escHtml(d.penerima)} )</td></tr></table>` +
    '<div style="margin-top:24px;font-size:10px;color:#555">Dibuat otomatis oleh aplikasi Keuangan MBG saat persetujuan/realisasi. Sah sebagai bukti autentik setelah ditandatangani kedua pihak.</div></body></html>'
  );
}

async function buatKuitansiAuto(
  it: PengajuanItemDto,
  tanggal: string,
  noBukti: string,
  nominal: number,
  me: FinActor,
): Promise<{ id: string; url: string }> {
  const [dapurs, ident, head, akn, pic] = await Promise.all([
    listDapurRows(),
    prisma.finIdentitasLPDH.findUnique({ where: { dapurId: it.dapur } }),
    prisma.finPengajuan.findUnique({ where: { id: it.pengajuan_id } }),
    findActiveDapurUser(it.dapur, "akuntan"),
    it.jenis === "Fasilitas SPPG" ? findActiveDapurUser(it.dapur, "pic") : Promise.resolve(null),
  ]);
  const dapur = dapurs.find((x) => x.id === it.dapur);
  const [ttdPenyerah, ttdPenerima] = await Promise.all([
    akn ? getAssetDataUrl(`TTD_${akn.id}`) : Promise.resolve(null),
    pic ? getAssetDataUrl(`TTD_${pic.id}`) : Promise.resolve(null),
  ]);

  const html = htmlKuitansi({
    dapur: dapur?.nama || it.dapur,
    alamat: dapur?.alamat || "",
    nomor: noBukti,
    rupiah: rupiah(nominal),
    terbilang: terbilang(nominal),
    untuk: `${it.kategori} — ${it.uraian}`,
    penerima: it.penerima_nama,
    rekening: `${it.bank} ${it.no_rek}`,
    tanggal,
    ref: `${head?.nomor || ""} #${it.urut}`,
    penyerah: ident?.pengawasNama || akn?.nama || me.nama || "",
    ttdPenyerah,
    ttdPenerima,
  });

  const nama = `KUITANSI_${tanggal}_${String(noBukti).replace(/[^a-zA-Z0-9_-]+/g, "-")}.html`;
  const uploaded = await uploadToGoogleDrive({
    buffer: Buffer.from(html, "utf8"),
    fileName: nama,
    mimeType: "text/html",
    shareAnyone: berkasKeuanganPublik(),
  });
  return uploaded;
}

// ── Penerima Transfer ─────────────────────────────────────────

export async function getPenerima(): Promise<FinResult> {
  const rows = await prisma.finPenerima.findMany({ orderBy: { nama: "asc" } });
  return {
    ok: true,
    data: rows.map((r) => ({
      id: r.id,
      nama: r.nama,
      bank: r.bank,
      no_rek: r.noRek,
      aktif: r.aktif,
    })),
  };
}

export async function savePenerima(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan" && me.role !== "asisten") {
    return { ok: false, error: "Hanya akuntan atau asisten" };
  }
  const nama = String(p.nama || "").trim();
  const bank = String(p.bank || "").trim();
  const noRek = String(p.no_rek || "").replace(/[\s.-]/g, "");
  if (!nama || !bank || !noRek) {
    return { ok: false, error: "Nama, bank, dan nomor rekening wajib diisi" };
  }
  if (!/^\d{5,20}$/.test(noRek)) {
    return { ok: false, error: "Nomor rekening harus 5–20 digit angka" };
  }

  const all = await prisma.finPenerima.findMany();
  const idParam = p.id ? String(p.id) : "";
  const dup = all.find((r) => r.nama.toLowerCase() === nama.toLowerCase() && r.id !== idParam);
  if (dup) return { ok: false, error: `Nama penerima "${nama}" sudah ada di daftar` };

  if (idParam) {
    const cur = all.find((r) => r.id === idParam);
    if (!cur) return { ok: false, error: "Penerima tidak ditemukan" };
    await prisma.finPenerima.update({
      where: { id: idParam },
      data: { nama, bank, noRek, updatedAt: nowTimestamp(), updatedBy: me.id },
    });
    const rekBerubah = cur.bank !== bank || cur.noRek !== noRek;
    await logFinActivity(
      me.id,
      rekBerubah ? "ubahRekeningPenerima" : "updatePenerima",
      idParam + (rekBerubah ? ` (${cur.bank} ${cur.noRek} → ${bank} ${noRek})` : "")
    );
    return { ok: true, data: { id: idParam, nama, bank, no_rek: noRek } };
  }

  const id = idUnik("PN");
  await prisma.finPenerima.create({
    data: { id, nama, bank, noRek, aktif: true, createdAt: nowTimestamp(), createdBy: me.id },
  });
  await logFinActivity(me.id, "addPenerima", id);
  return { ok: true, data: { id, nama, bank, no_rek: noRek } };
}

// ── Pengajuan Anggaran ────────────────────────────────────────

export async function createPengajuan(me: FinActor, p: FinParams): Promise<FinResult> {
  let dapurId = "";
  const dapurs = await listDapurRows();
  if (me.role === "akuntan") {
    if (!me.dapur) return { ok: false, error: "Akun tidak terhubung ke dapur" };
    dapurId = me.dapur;
  } else if (me.role === "asisten") {
    dapurId = String(p.dapur || "");
    if (!dapurs.some((d) => d.id === dapurId)) {
      return { ok: false, error: "Pilih dapur tujuan pengajuan" };
    }
  } else {
    return { ok: false, error: "Hanya akuntan atau asisten yang dapat membuat pengajuan" };
  }

  // Kirim ulang dengan request_id yang sama mengembalikan pengajuan yang sudah ada,
  // bahkan bila periodenya sudah ditutup sejak itu (review kedua, pengajuan.ts:392).
  const reqIdRaw = String(p.request_id || "")
    .substring(0, 60)
    .trim();
  const reqKey = reqIdRaw ? `${me.id}_${reqIdRaw}` : null;
  if (reqKey) {
    const dupHead = await prisma.finPengajuan.findUnique({
      where: { requestId: reqKey },
    });
    if (dupHead) {
      return {
        ok: true,
        data: {
          id: dupHead.id,
          nomor: dupHead.nomor,
          backdate: dupHead.status === "MENUNGGU_ADMIN",
        },
      };
    }
  }

  let items: Record<string, unknown>[] = [];
  try {
    const parsed = typeof p.items === "string" ? JSON.parse(p.items) : p.items;
    if (!Array.isArray(parsed)) throw new Error();
    items = parsed as Record<string, unknown>[];
  } catch {
    return { ok: false, error: "Format item tidak valid" };
  }
  if (!items.length) return { ok: false, error: "Minimal 1 baris pengajuan" };
  if (items.length > 50) return { ok: false, error: "Maksimal 50 baris per pengajuan" };

  if (me.role === "asisten" && items.some((it) => it.jenis !== "Bahan Baku")) {
    return { ok: false, error: "Asisten hanya dapat mengajukan Bahan Baku" };
  }

  const tanggal = p.tanggal ? String(p.tanggal).substring(0, 10) : todayStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return { ok: false, error: "Format tanggal pengajuan tidak valid" };
  }
  const periode = await findPeriodeCoveringDateDb(dapurId, tanggal);
  if (!periode) {
    return { ok: false, error: `Tanggal ${tanggal} di luar periode aktif dapur ini.` };
  }

  const penerimaRows = await prisma.finPenerima.findMany();
  const penerimaMap = Object.fromEntries(penerimaRows.map((r) => [r.id, r]));

  let notaTerpakai: NotaTerpakai | undefined;
  const prepared: {
    rinc: string;
    nota: string;
    notaNo: string;
    rencanaRiil: number;
    fee: number;
  }[] = [];

  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    const err = validateItemInput(it, penerimaMap);
    if (err) return { ok: false, error: `Baris ${k + 1}: ${err}` };

    const jenis = String(it.jenis);
    const kategori = String(it.kategori);
    const nominal = Number(it.nominal);

    let rinc = "";
    if (jenis === "Bahan Baku") {
      const c = cekRincian(it.rincian, nominal);
      if (c.error) return { ok: false, error: `Baris ${k + 1}: ${c.error}` };
      rinc = c.value || "";
    }
    const perluRR = butuhRencanaRealisasi(jenis, kategori);
    const rencanaRiil = perluRR ? Math.round(Number(it.rencana_riil)) : Math.round(nominal);
    if (perluRR && !(rencanaRiil > 0)) {
      return { ok: false, error: `Baris ${k + 1}: nilai rencana realisasi (aktual) wajib diisi` };
    }
    const fee = parseFee(it.biaya_admin);
    if (fee < 0) {
      return {
        ok: false,
        error: `Baris ${k + 1}: biaya admin harus antara Rp 1 dan ${rupiah(BIAYA_ADMIN_MAX)}`,
      };
    }
    const nota = cekNotaUrl(it.nota_url);
    if (nota === null) {
      return { ok: false, error: `Baris ${k + 1}: link nota / bukti tidak valid` };
    }
    if (!pakaiKuitansi({ jenis, kategori }) && !nota) {
      return {
        ok: false,
        error: `Baris ${k + 1}: ${jenis === "Bahan Baku" ? "foto nota Bahan Baku wajib diunggah" : "bukti / nota pengajuan wajib diunggah"}`,
      };
    }
    let notaNo = "";
    if (it.nota_no !== undefined && it.nota_no !== null && String(it.nota_no).trim() !== "") {
      notaTerpakai ??= await muatNotaTerpakai();
      const c2 = await cekNotaNoDb(it.nota_no, null, notaTerpakai);
      if (c2.error) return { ok: false, error: `Baris ${k + 1}: ${c2.error}` };
      notaNo = c2.value || "";
      if (notaNo && prepared.some((x) => x.notaNo && normNB(x.notaNo) === normNB(notaNo))) {
        return {
          ok: false,
          error: `Baris ${k + 1}: nomor nota "${notaNo}" dipakai dua kali di pengajuan ini`,
        };
      }
    }
    prepared.push({ rinc, nota, notaNo, rencanaRiil, fee });
  }

  const dapurRow = dapurs.find((d) => d.id === dapurId);
  const kode = dapurRow?.kode || dapurId;
  const yyyy = tanggal.substring(0, 4);
  const mm = tanggal.substring(5, 7);
  const prefix = `BA-PA/${kode}/${yyyy}/${mm}/`;

  const pid = idUnik("PA");
  const now = nowTimestamp();
  const isBackdate = tanggal < todayStr();
  const initHeadStatus = isBackdate ? "MENUNGGU_ADMIN" : "MENUNGGU";
  const initItemStatus = isBackdate ? "MENUNGGU_ADMIN" : "DIAJUKAN";

  // Satu transaksi di bawah kunci dapur (review kedua, pengajuan.ts:383/392/489 dan
  // periode.ts:496): periode dicek ulang masih AKTIF (tutup/hapus periode memakai kunci
  // yang sama), permintaan ganda dengan request_id sama mengembalikan pengajuan yang
  // sudah ada, dan nomor BA untuk prefiks yang sama dibagikan berurutan.
  type Hasil =
    | { id: string; nomor: string; backdate: boolean; ada?: boolean }
    | { gagal: string };
  const hasil: Hasil = await prisma
    .$transaction(async (db): Promise<Hasil> => {
      await kunciRuangNomor(db, ruangDapur(dapurId));
      await kunciRuangNomor(db, `fin:ba:${prefix}`);
      if (reqKey) {
        const dup = await db.finPengajuan.findUnique({
          where: { requestId: reqKey },
        });
        if (dup)
          return {
            id: dup.id,
            nomor: dup.nomor,
            backdate: dup.status === "MENUNGGU_ADMIN",
            ada: true,
          };
      }
      const perKini = await findPeriodeCoveringDateDb(dapurId, tanggal, db);
      if (!perKini || perKini.id !== periode.id) {
        return { gagal: `Tanggal ${tanggal} di luar periode aktif dapur ini.` };
      }

      const sameMonthHeads = await db.finPengajuan.findMany({
        where: { nomor: { startsWith: prefix } },
        select: { dapurId: true, tanggal: true, nomor: true },
      });
      const sameDay = sameMonthHeads.find(
        (h) => h.dapurId === dapurId && h.tanggal === tanggal,
      );
      let nomor = "";
      if (sameDay) {
        nomor = sameDay.nomor;
      } else {
        let maxNo = 0;
        for (const h of sameMonthHeads) {
          maxNo = Math.max(
            maxNo,
            parseInt(h.nomor.substring(prefix.length), 10) || 0,
          );
        }
        nomor = prefix + String(maxNo + 1).padStart(3, "0");
      }

      await db.finPengajuan.create({
        data: {
          id: pid,
          nomor,
          dapurId,
          periodeId: periode.id,
          tanggal,
          status: initHeadStatus,
          requestId: reqKey,
          createdAt: now,
          createdBy: me.id,
        },
      });
      await db.finPengajuanItem.createMany({
        data: items.map((it, idx) => {
          const pn = penerimaMap[String(it.penerima_id)];
          const prep = prepared[idx];
          return {
            id: `${pid}-${idx + 1}`,
            pengajuanId: pid,
            dapurId,
            periodeId: periode.id,
            urut: idx + 1,
            jenis: String(it.jenis),
            kategori: String(it.kategori),
            uraian: String(it.uraian).trim(),
            nominal: Number(it.nominal),
            penerimaId: pn.id,
            penerimaNama: pn.nama,
            bank: pn.bank,
            noRek: pn.noRek,
            susulan: Boolean(it.susulan),
            status: initItemStatus,
            catatan: catatanPengaju(it.catatan),
            putaran: 1,
            createdAt: now,
            updatedAt: now,
            rincianBahan: prep.rinc,
            notaUrl: prep.nota,
            notaNo: prep.notaNo,
            rencanaRiil: prep.rencanaRiil,
            biayaAdmin: prep.fee,
          };
        }),
      });
      return { id: pid, nomor, backdate: isBackdate };
    })
    .catch(async (e: unknown): Promise<Hasil> => {
      // Dua kiriman ulang yang sama di dapur berbeda tidak berbagi kunci; yang kalah
      // pada indeks unik requestId membaca pengajuan pemenangnya.
      if (reqKey && (e as { code?: string })?.code === "P2002") {
        const menang = await prisma.finPengajuan.findUnique({
          where: { requestId: reqKey },
        });
        if (menang) {
          return {
            id: menang.id,
            nomor: menang.nomor,
            backdate: menang.status === "MENUNGGU_ADMIN",
            ada: true,
          };
        }
      }
      throw e;
    });
  if ("gagal" in hasil) return { ok: false, error: hasil.gagal };
  if (hasil.ada)
    return {
      ok: true,
      data: { id: hasil.id, nomor: hasil.nomor, backdate: hasil.backdate },
    };
  const nomor = hasil.nomor;

  await logFinActivity(
    me.id,
    "createPengajuan",
    `${nomor} (${items.length} baris${isBackdate ? ", backdate menunggu ACC Admin" : ""})`
  );
  return { ok: true, data: { id: pid, nomor, backdate: isBackdate } };
}

export async function getPengajuan(
  me: FinActor,
  p: FinParams,
  getBADaftarFn: (me: FinActor, p: FinParams) => Promise<FinResult>
): Promise<FinResult> {
  // Aslap tidak punya halaman pengajuan; dulu ia jatuh ke cabang lingkup pusat dan bisa
  // membaca pengajuan serta rekening dapur lain (review kedua, pengajuan.ts:561).
  if (me.role === "aslap") return { ok: false, error: "Akses ditolak" };
  const dapurs = await listDapurRows();
  let target: string[] = [];
  if (me.role === "akuntan" || me.role === "pic") target = me.dapur ? [me.dapur] : [];
  else if (me.role === "asisten") target = dapurs.map((d) => d.id);
  else {
    const scope = String(p.scope || "ALL");
    target = scope && scope !== "ALL" ? [scope] : dapurs.map((d) => d.id);
  }

  const activePeriodes = await prisma.finPeriode.findMany({
    where: { dapurId: { in: target }, status: "AKTIF" },
  });
  const activeByDapur: Record<string, PeriodeDto> = {};
  for (const r of activePeriodes) activeByDapur[r.dapurId] = mapPeriode(r);

  const reqPeriodeId = p.periode_id ? String(p.periode_id) : "";
  const periodeFilter = reqPeriodeId
    ? [reqPeriodeId]
    : Object.values(activeByDapur).map((a) => a.id);
  const semuaPeriode = p.filter === "menunggu" && !reqPeriodeId;

  let headWhere: Record<string, unknown> = { dapurId: { in: target } };
  if (semuaPeriode) {
    const pendingStatuses = me.role === "admin" ? ["DIAJUKAN", "MENUNGGU_ADMIN"] : ["DIAJUKAN"];
    const pendingHeads = await prisma.finPengajuanItem.findMany({
      where: { dapurId: { in: target }, status: { in: pendingStatuses } },
      select: { pengajuanId: true },
      distinct: ["pengajuanId"],
    });
    headWhere = { id: { in: pendingHeads.map((x) => x.pengajuanId) } };
  } else {
    headWhere.periodeId = { in: periodeFilter };
  }

  const [headsRaw, { names: userNames, roles: userRoles }] = await Promise.all([
    prisma.finPengajuan.findMany({
      where: headWhere,
      orderBy: [{ tanggal: "desc" }, { seq: "desc" }],
    }),
    getUserDisplayMaps(),
  ]);

  let heads = headsRaw;
  if (me.role === "asisten") {
    heads = heads.filter((h) => h.createdBy === me.id || userRoles[h.createdBy] === "admin");
  }

  const headIds = heads.map((h) => h.id);
  const itemsRaw = headIds.length
    ? await prisma.finPengajuanItem.findMany({
        where: { pengajuanId: { in: headIds } },
        orderBy: [{ urut: "asc" }],
      })
    : [];

  // Annotate penerima_baru & rek_berubah efficiently by fetching only relevant penerima histories
  const penerimaIds = [...new Set(itemsRaw.map((i) => i.penerimaId).filter(Boolean))];
  const prevApproved = penerimaIds.length
    ? await prisma.finPengajuanItem.findMany({
        where: {
          penerimaId: { in: penerimaIds },
          status: { in: ["DISETUJUI", "TEREALISASI"] },
          decidedAt: { not: "" },
        },
        select: { id: true, penerimaId: true, bank: true, noRek: true, decidedAt: true },
        orderBy: { decidedAt: "asc" },
      })
    : [];
  const prevByPenerima = new Map<string, typeof prevApproved>();
  for (const a of prevApproved) {
    const arr = prevByPenerima.get(a.penerimaId) || [];
    arr.push(a);
    prevByPenerima.set(a.penerimaId, arr);
  }

  const itemsByHead = new Map<string, PengajuanItemDto[]>();
  for (const raw of itemsRaw) {
    const dto = mapPengajuanItem(raw);
    dto.decided_by_nama = userNames[dto.decided_by] || dto.decided_by;

    const hist = (prevByPenerima.get(dto.penerima_id) || []).filter(
      (a) => a.id !== dto.id && (!dto.decided_at || a.decidedAt < dto.decided_at)
    );
    if (!hist.length) {
      dto.penerima_baru = true;
    } else {
      const last = hist[hist.length - 1];
      if (last.bank !== dto.bank || last.noRek !== dto.no_rek) {
        dto.rek_berubah = {
          dari: `${last.bank} ${last.noRek}`,
          ke: `${dto.bank} ${dto.no_rek}`,
        };
      }
    }

    const list = itemsByHead.get(dto.pengajuan_id) || [];
    list.push(dto);
    itemsByHead.set(dto.pengajuan_id, list);
  }

  let out = heads.map((h) => {
    const items = itemsByHead.get(h.id) || [];
    const sum = (st: string[]) =>
      items.filter((i) => st.includes(i.status)).reduce((s, i) => s + i.nominal, 0);
    return {
      seq: h.seq,
      id: h.id,
      nomor: h.nomor,
      dapur: h.dapurId,
      periode_id: h.periodeId,
      tanggal: h.tanggal,
      status: deriveHeaderStatus(items),
      created_at: h.createdAt,
      created_by: h.createdBy,
      decided_at: h.decidedAt,
      decided_by: h.decidedBy,
      periode_tutup: !(activeByDapur[h.dapurId] && activeByDapur[h.dapurId].id === h.periodeId),
      created_by_nama: userNames[h.createdBy] || h.createdBy,
      decided_by_nama: userNames[h.decidedBy] || h.decidedBy,
      decided_by_role: userRoles[h.decidedBy] || "",
      items,
      total_diajukan: sum([
        "MENUNGGU_ADMIN",
        "DIAJUKAN",
        "DISETUJUI",
        "REVISI",
        "DITOLAK",
        "TEREALISASI",
      ]),
      total_disetujui: sum(["DISETUJUI", "TEREALISASI"]),
    };
  });

  if (p.filter === "menunggu") {
    out = out.filter(
      (h) => h.status === "MENUNGGU" || (me.role === "admin" && h.status === "MENUNGGU_ADMIN")
    );
  }

  const va: Record<string, unknown> = {};
  if (me.role !== "asisten") {
    await Promise.all(
      Object.keys(activeByDapur).map(async (d) => {
        va[d] = await computeVADb(d, activeByDapur[d]);
      })
    );
  }

  const periodeAktif: Record<string, string> = {};
  const periodeRange: Record<string, { mulai: string; akhir: string }> = {};
  for (const d of Object.keys(activeByDapur)) {
    periodeAktif[d] = activeByDapur[d].id;
    periodeRange[d] = {
      mulai: activeByDapur[d].tanggal_mulai,
      akhir: activeByDapur[d].tanggal_akhir,
    };
  }

  let baAktif: unknown = undefined;
  if (!reqPeriodeId && !p.filter && me.role !== "asisten") {
    const b = await getBADaftarFn(me, { mode: "aktif" });
    if (b.ok && Array.isArray(b.data)) {
      baAktif = (b.data as { periode_status?: string }[]).filter(
        (g) => g.periode_status === "AKTIF"
      );
    }
  }

  return {
    ok: true,
    data: { pengajuan: out, va, periodeAktif, periodeRange, baAktif },
  };
}

async function canModifyItemDb(
  me: FinActor,
  it: PengajuanItemDto
): Promise<{ error: string | null; dariAdmin: boolean }> {
  if (me.role === "akuntan") {
    return { error: it.dapur === me.dapur ? null : "Bukan dapur Anda", dariAdmin: false };
  }
  if (me.role === "asisten") {
    const [head, { roles }] = await Promise.all([
      prisma.finPengajuan.findUnique({ where: { id: it.pengajuan_id } }),
      getUserDisplayMaps(),
    ]);
    const dariAdmin = !!(head && roles[head.createdBy] === "admin");
    if (!head || (head.createdBy !== me.id && !dariAdmin)) {
      return { error: "Bukan pengajuan Anda", dariAdmin };
    }
    if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI"].includes(it.status)) {
      return { error: "Baris yang sudah disetujui hanya bisa diubah akuntan", dariAdmin };
    }
    return { error: null, dariAdmin };
  }
  return { error: "Tidak berwenang", dariAdmin: false };
}

export async function updatePengajuanItem(me: FinActor, p: FinParams): Promise<FinResult> {
  const row = await prisma.finPengajuanItem.findUnique({
    where: { id: String(p.item_id || "") },
  });
  if (!row) return { ok: false, error: "Baris tidak ditemukan" };
  const it = mapPengajuanItem(row);

  const perm = await canModifyItemDb(me, it);
  if (perm.error) return { ok: false, error: perm.error };
  if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI"].includes(it.status)) {
    return { ok: false, error: `Baris berstatus ${it.status}, tidak bisa diedit` };
  }
  if (me.role === "asisten" && !perm.dariAdmin && p.jenis !== "Bahan Baku") {
    return { ok: false, error: "Asisten hanya dapat mengajukan Bahan Baku" };
  }

  const penerimaRows = await prisma.finPenerima.findMany();
  const penerimaMap = Object.fromEntries(penerimaRows.map((r) => [r.id, r]));
  const input = {
    jenis: p.jenis,
    kategori: p.kategori,
    uraian: p.uraian,
    nominal: p.nominal,
    penerima_id: p.penerima_id,
  };
  const err = validateItemInput(input, penerimaMap);
  if (err) return { ok: false, error: err };

  const jenis = String(p.jenis);
  const kategori = String(p.kategori);
  const nominal = Number(p.nominal);

  let rinc = "";
  if (jenis === "Bahan Baku") {
    const c = cekRincian(p.rincian, nominal);
    if (c.error) return { ok: false, error: c.error };
    rinc = c.value || "";
  }
  const perluRR = butuhRencanaRealisasi(jenis, kategori);
  const rrRaw = p.rencana_riil === undefined ? it.rencana_riil : p.rencana_riil;
  const rencanaRiil = perluRR ? Math.round(Number(rrRaw)) : Math.round(nominal);
  if (perluRR && !(rencanaRiil > 0)) {
    return { ok: false, error: "Nilai rencana realisasi (aktual) wajib diisi" };
  }
  const fee = parseFee(p.biaya_admin === undefined ? it.biaya_admin : p.biaya_admin);
  if (fee < 0) {
    return { ok: false, error: `Biaya admin harus antara Rp 1 dan ${rupiah(BIAYA_ADMIN_MAX)}` };
  }
  const nota = p.nota_url === undefined ? it.nota_url : cekNotaUrl(p.nota_url);
  if (nota === null) return { ok: false, error: "Link nota / bukti tidak valid" };
  if (!pakaiKuitansi({ jenis, kategori }) && !nota) {
    return {
      ok: false,
      error:
        jenis === "Bahan Baku"
          ? "Foto nota Bahan Baku wajib diunggah"
          : "Bukti / nota pengajuan wajib diunggah",
    };
  }

  let notaNo = "";
  const nnRaw = p.nota_no === undefined ? it.nota_no : p.nota_no;
  if (nnRaw !== undefined && nnRaw !== null && String(nnRaw).trim() !== "") {
    const c2 = await cekNotaNoDb(nnRaw, it.id);
    if (c2.error) return { ok: false, error: c2.error };
    notaNo = c2.value || "";
  }

  const pn = penerimaMap[String(p.penerima_id)];
  const wasRevisi = it.status === "REVISI";
  const nextStatus = it.status === "MENUNGGU_ADMIN" ? "MENUNGGU_ADMIN" : "DIAJUKAN";

  const gagalEdit = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      await klaimItem(db, jejakDari(row), {
        jenis,
        kategori,
        uraian: String(p.uraian).trim(),
        nominal,
        penerimaId: pn.id,
        penerimaNama: pn.nama,
        bank: pn.bank,
        noRek: pn.noRek,
        susulan: p.susulan === true || p.susulan === "true",
        status: nextStatus,
        putaran: wasRevisi ? it.putaran + 1 : it.putaran,
        ...(wasRevisi ? { decidedAt: "", decidedBy: "" } : {}),
        rincianBahan: rinc,
        notaUrl: nota,
        notaNo,
        rencanaRiil,
        biayaAdmin: fee,
        updatedAt: nowTimestamp(),
      });
      await refreshHeaderStatusDb(it.pengajuan_id, db);
    }),
  );
  if (gagalEdit) return gagalEdit;

  await logFinActivity(
    me.id,
    wasRevisi ? "ajukanUlangItem" : "updatePengajuanItem",
    it.id,
  );
  return { ok: true };
}

export async function batalkanItem(me: FinActor, p: FinParams): Promise<FinResult> {
  const row = await prisma.finPengajuanItem.findUnique({
    where: { id: String(p.item_id || "") },
  });
  if (!row) return { ok: false, error: "Baris tidak ditemukan" };
  const it = mapPengajuanItem(row);

  const perm = await canModifyItemDb(me, it);
  if (perm.error) return { ok: false, error: perm.error };
  if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI"].includes(it.status)) {
    return { ok: false, error: `Baris berstatus ${it.status}, tidak bisa dibatalkan` };
  }

  const alasan = String(p.alasan || "").trim();
  const olehBatal =
    me.role === "asisten" ? "Dibatalkan asisten" : "Dibatalkan akuntan";
  const gagalBatal = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      await klaimItem(db, jejakDari(row), {
        status: "DIBATALKAN",
        catatan: `${olehBatal}${alasan ? ": " + alasan : ""}${it.catatan ? " | " + it.catatan : ""}`,
        updatedAt: nowTimestamp(),
      });
      await refreshHeaderStatusDb(it.pengajuan_id, db);
    }),
  );
  if (gagalBatal) return gagalBatal;
  await logFinActivity(me.id, "batalkanItem", `${it.id} (${it.status})`);
  return { ok: true };
}

export async function decidePengajuan(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!ROLE_PENYETUJU.includes(me.role)) {
    return { ok: false, error: "Peran Anda tidak dapat menyetujui pengajuan" };
  }
  let keputusan: { item_id: string; status: string; catatan?: string }[] = [];
  try {
    const parsed = typeof p.keputusan === "string" ? JSON.parse(p.keputusan) : p.keputusan;
    if (!Array.isArray(parsed)) throw new Error();
    keputusan = parsed;
  } catch {
    return { ok: false, error: "Format keputusan tidak valid" };
  }
  if (!keputusan.length) return { ok: false, error: "Belum ada keputusan" };

  const head = await prisma.finPengajuan.findUnique({
    where: { id: String(p.pengajuan_id || "") },
  });
  if (!head) return { ok: false, error: "Pengajuan tidak ditemukan" };
  if (me.role === "pic" && head.dapurId !== me.dapur) {
    return { ok: false, error: "PIC hanya dapat memutuskan pengajuan dapurnya sendiri" };
  }

  const headItemsRaw = await prisma.finPengajuanItem.findMany({
    where: { pengajuanId: head.id },
    orderBy: { urut: "asc" },
  });
  const headItems = headItemsRaw.map(mapPengajuanItem);
  const rawById = Object.fromEntries(headItemsRaw.map((r) => [r.id, r]));
  const pending = headItems.filter((i) => i.status === "DIAJUKAN");
  if (!pending.length) {
    if (headItems.some((i) => i.status === "MENUNGGU_ADMIN")) {
      return {
        ok: false,
        error:
          "Pengajuan backdate ini masih menunggu ACC Admin sebelum dapat diputuskan PIC/Yayasan",
      };
    }
    return {
      ok: false,
      error: "Tidak ada baris yang menunggu keputusan (mungkin sudah diputuskan)",
    };
  }

  const map = Object.fromEntries(keputusan.map((k) => [k.item_id, k]));
  const periodeRow = await prisma.finPeriode.findUnique({ where: { id: head.periodeId } });
  const periodeHead = periodeRow ? mapPeriode(periodeRow) : null;
  const periodeTutup = !periodeHead || periodeHead.status !== "AKTIF";

  let totalSetuju = 0;
  const disetujuiList: PengajuanItemDto[] = [];
  for (const it of pending) {
    const d = map[it.id];
    if (!d || !["DISETUJUI", "REVISI", "DITOLAK"].includes(d.status)) {
      return { ok: false, error: `Baris ${it.urut} belum diberi keputusan` };
    }
    if ((d.status === "REVISI" || d.status === "DITOLAK") && !String(d.catatan || "").trim()) {
      return { ok: false, error: `Baris ${it.urut}: catatan wajib untuk ${d.status}` };
    }
    if (d.status === "DISETUJUI") {
      if (
        (/melebihi pagu/i.test(it.catatan) || it.catatan.startsWith(AWALAN_CATATAN_AKUNTAN)) &&
        !String(d.catatan || "").trim()
      ) {
        return {
          ok: false,
          error: `Baris ${it.urut} melebihi pagu: wajib isi catatan persetujuan`,
        };
      }
      totalSetuju += it.nominal + (it.biaya_admin || 0);
      disetujuiList.push(it);
    }
    if (periodeTutup && d.status !== "DITOLAK") {
      return {
        ok: false,
        error: `Baris ${it.urut}: periode pengajuan ini sudah ditutup — baris yang tertinggal hanya bisa ditolak`,
      };
    }
  }

  if (totalSetuju > 0 && periodeHead) {
    const va = await computeVADb(head.dapurId, periodeHead);
    const semuaAdaCatatan = disetujuiList.every((it) => !!String(map[it.id]?.catatan || "").trim());
    if (totalSetuju > va.tersedia && !semuaAdaCatatan) {
      return {
        ok: false,
        error: `VA tersedia tidak cukup. Disetujui ${rupiah(totalSetuju)}, VA tersedia ${rupiah(va.tersedia)} (sisa VA ${rupiah(va.sisaVA)} − tunggakan belum terealisasi ${rupiah(va.komitmen)}). Wajib isi catatan persetujuan untuk tetap menyetujui.`,
      };
    }
  }

  const now = nowTimestamp();
  const txToCreate: {
    id: string;
    dapurId: string;
    tanggal: string;
    noBukti: string;
    jenis: string;
    kategori: string;
    uraian: string;
    sumber: string;
    riil: number;
    unriil: number;
    buktiUrl: string;
    createdAt: string;
    createdBy: string;
    periodeId: string;
    pengajuanItemId: string;
  }[] = [];
  const txByItem: Record<string, string> = {};
  const kuitansiDibuat: string[] = [];

  if (disetujuiList.length > 0) {
    const [existingNb, dapurs] = await Promise.all([
      prisma.finTransaksi.findMany({ select: { noBukti: true } }),
      listDapurRows(),
    ]);
    const dipakai = new Set(existingNb.map((t) => normNB(t.noBukti)).filter(Boolean));
    const dapur = dapurs.find((x) => x.id === head.dapurId);
    const kode = dapur?.kode || head.dapurId || "SPPG";
    const tglTx = /^\d{4}-\d{2}-\d{2}$/.test(head.tanggal) ? head.tanggal : todayStr();
    const aw = `${kode}-${tglTx.replace(/-/g, "")}-`;
    let seqNo = 0;

    for (const it of disetujuiList) {
      const pakaiFee = it.biaya_admin > 0;
      // Nomor dan pasangan -ADM-nya dipesan bersama, supaya baris biaya admin tidak bentrok.
      const bebas = (n: string) =>
        !dipakai.has(normNB(n)) &&
        (!pakaiFee || !dipakai.has(normNB(`${n}-ADM`)));
      let nb = "";
      if (
        it.nota_no &&
        !/^[\s\-\u2013\u2014_.\/]*$/.test(it.nota_no) &&
        bebas(it.nota_no)
      ) {
        nb = it.nota_no;
      }
      if (!nb) {
        do {
          seqNo++;
          nb = aw + String(seqNo).padStart(3, "0");
        } while (!bebas(nb));
      }
      dipakai.add(normNB(nb));
      if (pakaiFee) dipakai.add(normNB(`${nb}-ADM`));

      const riil = butuhRencanaRealisasi(it.jenis, it.kategori)
        ? it.rencana_riil > 0
          ? it.rencana_riil
          : it.nominal
        : it.nominal;
      let buktiUrl = String(it.nota_url || "").trim();
      if (!buktiUrl && pakaiKuitansi(it)) {
        try {
          const k = await buatKuitansiAuto(it, tglTx, nb, riil, me);
          kuitansiDibuat.push(k.id);
          buktiUrl = k.url;
        } catch (e) {
          await bersihkanKuitansi(kuitansiDibuat);
          return {
            ok: false,
            error: `Gagal membuat kuitansi otomatis: ${(e as Error).message} — coba lagi.`,
          };
        }
      }

      const txId = idUnik("TX");
      txByItem[it.id] = txId;
      txToCreate.push({
        id: txId,
        dapurId: it.dapur,
        tanggal: tglTx,
        noBukti: nb,
        jenis: it.jenis,
        kategori: it.kategori,
        uraian: it.uraian,
        sumber: "VA",
        riil,
        unriil: it.nominal,
        buktiUrl,
        createdAt: now,
        createdBy: me.id,
        periodeId: it.periode_id,
        pengajuanItemId: it.id,
      });

      const fee = it.biaya_admin > 0 ? it.biaya_admin : 0;
      if (fee > 0) {
        txToCreate.push({
          id: `${txId}-ADM`,
          dapurId: it.dapur,
          tanggal: tglTx,
          noBukti: `${nb}-ADM`,
          jenis: "Operasional",
          kategori: "Biaya Admin Bank",
          uraian: `Biaya admin transfer: ${it.uraian} \u2192 ${it.penerima_nama} (${it.bank})`,
          sumber: "VA",
          riil: fee,
          unriil: fee,
          buktiUrl,
          createdAt: now,
          createdBy: me.id,
          periodeId: it.periode_id,
          pengajuanItemId: BIAYA_ADMIN_PREFIX + it.id,
        });
      }
    }
  }

  const gagalPutus = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      // Kunci dapur dulu (urutan sama dengan top-up dan tutup periode), lalu periksa ulang
      // periode dan VA di bawah kunci: hasil pemeriksaan di atas bisa sudah usang.
      await kunciRuangNomor(db, ruangDapur(head.dapurId));
      const perKini = await db.finPeriode.findUnique({
        where: { id: head.periodeId },
      });
      const masihAktif = !!perKini && perKini.status.toUpperCase() === "AKTIF";
      if (
        !masihAktif &&
        pending.some((it) => map[it.id].status !== "DITOLAK")
      ) {
        throw new KonflikData(
          "Periode pengajuan ini baru saja ditutup. Muat ulang; baris yang tertinggal hanya bisa ditolak.",
        );
      }
      if (totalSetuju > 0 && perKini) {
        const vaKini = await computeVADb(head.dapurId, mapPeriode(perKini), db);
        const semuaAdaCatatan = disetujuiList.every(
          (it) => !!String(map[it.id]?.catatan || "").trim(),
        );
        if (totalSetuju > vaKini.tersedia && !semuaAdaCatatan) {
          throw new KonflikData(
            `VA tersedia tidak cukup. Disetujui ${rupiah(totalSetuju)}, VA tersedia ${rupiah(vaKini.tersedia)}. Wajib isi catatan persetujuan untuk tetap menyetujui.`,
          );
        }
      }
      if (txToCreate.length) {
        await pastikanNoBuktiBebas(db, txToCreate.map((r) => ({ id: String(r.id), noBukti: String(r.noBukti || "") })));
        await db.finTransaksi.createMany({ data: txToCreate });
      }
      for (const it of pending) {
        const d = map[it.id];
        const lama = String(it.catatan || "");
        const catatanLama =
          lama.startsWith(AWALAN_CATATAN_AKUNTAN) ||
          /^ACC backdate Admin/i.test(lama)
            ? lama
            : "";
        const baruRaw = String(d.catatan || "").trim();
        const baru =
          baruRaw &&
          d.status === "DISETUJUI" &&
          !/^Catatan persetujuan:/i.test(baruRaw)
            ? `Catatan persetujuan: ${baruRaw}`
            : baruRaw;
        const statusAkhir = d.status === "DISETUJUI" ? "TEREALISASI" : d.status;
        // Tolak bila nominal/penerima/status berubah sejak dibaca (temuan 14 & 15).
        await klaimItem(db, jejakDari(rawById[it.id]), {
          status: statusAkhir,
          catatan: baru && catatanLama ? `${baru} | ${catatanLama}` : baru || catatanLama,
          decidedAt: now,
          decidedBy: me.id,
          ...(txByItem[it.id] ? { transaksiId: txByItem[it.id] } : {}),
          updatedAt: now,
        });
      }
      await db.finPengajuan.update({
        where: { id: head.id },
        data: { decidedAt: now, decidedBy: me.id },
      });
      await refreshHeaderStatusDb(head.id, db);
    }),
  ).catch(async (e) => {
    await bersihkanKuitansi(kuitansiDibuat);
    throw e;
  });
  if (gagalPutus) {
    await bersihkanKuitansi(kuitansiDibuat);
    return gagalPutus;
  }

  await logFinActivity(
    me.id,
    "decidePengajuan",
    `${head.nomor} (setuju & terealisasi ${rupiah(totalSetuju)})`
  );
  return { ok: true, data: { totalSetuju, terealisasi: disetujuiList.length } };
}

export async function decideBackdatePengajuan(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") {
    return { ok: false, error: "Hanya Admin yang dapat menyetujui/menolak pengajuan backdate" };
  }
  const rawSt = String(p.status || "").toUpperCase();
  const st = rawSt === "ACC" ? "DISETUJUI" : rawSt;
  if (st !== "DISETUJUI" && st !== "DITOLAK") {
    return { ok: false, error: "Status keputusan tidak valid" };
  }
  const catatan = String(p.catatan || "").replace(/\s+/g, " ").trim().substring(0, 400);
  if (st === "DITOLAK" && !catatan) {
    return { ok: false, error: "Alasan penolakan backdate wajib diisi" };
  }

  const head = await prisma.finPengajuan.findUnique({
    where: { id: String(p.pengajuan_id || "") },
  });
  if (!head) return { ok: false, error: "Pengajuan tidak ditemukan" };

  const pending = await prisma.finPengajuanItem.findMany({
    where: { pengajuanId: head.id, status: "MENUNGGU_ADMIN" },
  });
  if (!pending.length) {
    return { ok: false, error: "Tidak ada baris backdate yang menunggu ACC Admin" };
  }

  const per = await prisma.finPeriode.findUnique({ where: { id: head.periodeId } });
  const periodeTutup = !per || per.status.toUpperCase() !== "AKTIF";
  if (periodeTutup && st !== "DITOLAK") {
    return {
      ok: false,
      error:
        "Periode pengajuan ini sudah ditutup — pengajuan backdate yang tertinggal hanya bisa ditolak",
    };
  }

  const now = nowTimestamp();
  if (st === "DISETUJUI") {
    const infoAcc = `ACC backdate Admin (${me.nama || me.id})${catatan ? ": " + catatan : ""}`;
    const gagalAcc = await denganKlaim(() =>
      prisma.$transaction(async (db) => {
        await kunciRuangNomor(db, ruangDapur(head.dapurId));
        const perKini = await db.finPeriode.findUnique({
          where: { id: head.periodeId },
        });
        if (!perKini || perKini.status.toUpperCase() !== "AKTIF") {
          throw new KonflikData(
            "Periode pengajuan ini baru saja ditutup — pengajuan backdate yang tertinggal hanya bisa ditolak",
          );
        }
        for (const it of pending) {
          const lama = it.catatan.trim();
          await klaimItem(db, jejakDari(it), {
            status: "DIAJUKAN",
            catatan: lama ? `${lama} | ${infoAcc}` : infoAcc,
            updatedAt: now,
          });
        }
        await refreshHeaderStatusDb(head.id, db);
      }),
    );
    if (gagalAcc) return gagalAcc;
    await logFinActivity(
      me.id,
      "accBackdatePengajuan",
      `${head.nomor} (${pending.length} baris diteruskan ke PIC/Yayasan)`
    );
    return { ok: true, data: { status: "DIAJUKAN", jumlah: pending.length } };
  }

  const infoTolak = `Backdate ditolak Admin (${me.nama || me.id}): ${catatan}`;
  const gagalTolak = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      for (const it of pending) {
        const lama = it.catatan.trim();
        await klaimItem(db, jejakDari(it), {
          status: "DITOLAK",
          catatan: lama ? `${infoTolak} | ${lama}` : infoTolak,
          decidedAt: now,
          decidedBy: me.id,
          updatedAt: now,
        });
      }
      await db.finPengajuan.update({
        where: { id: head.id },
        data: { decidedAt: now, decidedBy: me.id },
      });
      await refreshHeaderStatusDb(head.id, db);
    }),
  );
  if (gagalTolak) return gagalTolak;
  await logFinActivity(
    me.id,
    "tolakBackdatePengajuan",
    `${head.nomor} (${pending.length} baris ditolak)`
  );
  return { ok: true, data: { status: "DITOLAK", jumlah: pending.length } };
}

// ── Realisasi Satuan & Biaya Admin ────────────────────────────

export async function getRealisasiList(me: FinActor): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const items = await prisma.finPengajuanItem.findMany({
    where: { dapurId: me.dapur, status: "DISETUJUI" },
    orderBy: [{ pengajuanId: "asc" }, { urut: "asc" }],
  });
  const headIds = [...new Set(items.map((i) => i.pengajuanId))];
  const heads = headIds.length
    ? await prisma.finPengajuan.findMany({ where: { id: { in: headIds } } })
    : [];
  const headMap = Object.fromEntries(heads.map((h) => [h.id, h]));

  return {
    ok: true,
    data: items.map((i) => ({
      ...mapPengajuanItem(i),
      nomor: headMap[i.pengajuanId]?.nomor || "",
      tanggal_pengajuan: headMap[i.pengajuanId]?.tanggal || "",
    })),
  };
}

export async function realisasiItem(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const itemId = String(p.item_id || "");
  const tanggal = String(p.tanggal || "").substring(0, 10);
  if (!itemId || !tanggal) return { ok: false, error: "Tanggal realisasi wajib" };

  const row = await prisma.finPengajuanItem.findUnique({ where: { id: itemId } });
  if (!row) return { ok: false, error: "Baris pengajuan tidak ditemukan" };
  const it = mapPengajuanItem(row);
  if (it.dapur !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };
  if (it.status !== "DISETUJUI") {
    return { ok: false, error: `Baris berstatus ${it.status}, tidak bisa direalisasikan` };
  }

  const head = await prisma.finPengajuan.findUnique({ where: { id: it.pengajuan_id } });
  if (head && /^\d{4}-\d{2}-\d{2}$/.test(head.tanggal) && tanggal !== head.tanggal) {
    return {
      ok: false,
      error: `Tanggal realisasi harus sama dengan tanggal pengajuan (${head.tanggal.split("-").reverse().join("-")})`,
    };
  }
  const periode = await findPeriodeCoveringDateDb(me.dapur, tanggal);
  if (!periode || periode.id !== it.periode_id) {
    return { ok: false, error: "Tanggal realisasi harus di dalam periode pengajuan" };
  }

  let buktiUrl = String(p.bukti_url || "").trim();
  const sumberBukti = buktiUrl
    ? "unggah"
    : it.nota_url
    ? "nota"
    : pakaiKuitansi(it)
    ? "kuitansi"
    : "";
  if (!sumberBukti) {
    return {
      ok: false,
      error: `Bukti transfer / nota wajib diunggah untuk ${it.jenis} · ${it.kategori}`,
    };
  }
  if (sumberBukti === "nota") buktiUrl = it.nota_url;

  let katTx = it.kategori;
  if (it.kategori === "Barang Habis Pakai" && p.sub_kategori) {
    if (!SUB_BHP.includes(String(p.sub_kategori))) {
      return { ok: false, error: `Sub-kategori harus ${SUB_BHP.join(" / ")}` };
    }
    katTx = String(p.sub_kategori);
  }

  const riil = butuhRencanaRealisasi(it.jenis, it.kategori)
    ? Number(p.riil || it.rencana_riil)
    : it.nominal;
  if (!(riil > 0)) return { ok: false, error: "Realisasi aktual wajib diisi" };

  const fee = parseFee(p.biaya_admin !== undefined ? p.biaya_admin : it.biaya_admin);
  if (fee < 0) {
    return { ok: false, error: `Biaya admin harus antara Rp 1 dan ${rupiah(BIAYA_ADMIN_MAX)}` };
  }

  const rawNoBukti = !String(p.no_bukti || "").trim() && it.nota_no ? it.nota_no : p.no_bukti;
  const nb = await siapkanNoBuktiDb(rawNoBukti, it.dapur, tanggal, null);
  if (nb.error) {
    return {
      ok: false,
      error:
        nb.error +
        (it.nota_no && rawNoBukti === it.nota_no
          ? " Ubah nomor nota di baris pengajuan."
          : ""),
    };
  }
  const noBukti = nb.value || "";

  const kuitansiDibuat: string[] = [];
  if (sumberBukti === "kuitansi") {
    try {
      const k = await buatKuitansiAuto(it, tanggal, noBukti, riil, me);
      kuitansiDibuat.push(k.id);
      buktiUrl = k.url;
    } catch (e) {
      return {
        ok: false,
        error: `Gagal membuat kuitansi otomatis: ${(e as Error).message} — coba lagi atau unggah bukti manual.`,
      };
    }
  }

  const txId = idUnik("TX");
  const now = nowTimestamp();
  const txRows = [
    {
      id: txId,
      dapurId: it.dapur,
      tanggal,
      noBukti,
      jenis: it.jenis,
      kategori: katTx,
      uraian: it.uraian,
      sumber: "VA",
      riil,
      unriil: it.nominal,
      buktiUrl,
      createdAt: now,
      createdBy: me.id,
      periodeId: it.periode_id,
      pengajuanItemId: it.id,
    },
  ];
  if (fee > 0) {
    txRows.push({
      id: `${txId}-ADM`,
      dapurId: it.dapur,
      tanggal,
      noBukti: `${noBukti}-ADM`,
      jenis: "Operasional",
      kategori: "Biaya Admin Bank",
      uraian: `Biaya admin transfer: ${it.uraian} \u2192 ${it.penerima_nama} (${it.bank})`,
      sumber: "VA",
      riil: fee,
      unriil: fee,
      buktiUrl,
      createdAt: now,
      createdBy: me.id,
      periodeId: it.periode_id,
      pengajuanItemId: BIAYA_ADMIN_PREFIX + it.id,
    });
  }

  const gagalRealisasi = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      // Periode bisa ditutup di antara pemeriksaan di atas dan saat menulis.
      await kunciRuangNomor(db, ruangDapur(it.dapur));
      const perKini = await findPeriodeCoveringDateDb(it.dapur, tanggal, db);
      if (!perKini || perKini.id !== it.periode_id) {
        throw new KonflikData(
          "Periode realisasi baru saja berubah atau ditutup. Muat ulang, lalu ulangi.",
        );
      }
      // Baris hasil impor Sheet bisa sudah punya transaksi tanpa tautan balik.
      // Jangan buat baris buku kas kedua untuk item yang sama (review ketiga, pengajuan.ts:1541).
      const sudahAda = await db.finTransaksi.findMany({
        where: {
          dapurId: it.dapur,
          pengajuanItemId: { in: [it.id, BIAYA_ADMIN_PREFIX + it.id] },
        },
        select: { noBukti: true },
        take: 2,
      });
      if (sudahAda.length) {
        throw new KonflikData(
          `Baris ini sudah tercatat di buku kas (no. bukti ${sudahAda
            .map((r) => r.noBukti || "-")
            .join(", ")}) tapi belum tertaut. Muat ulang; bila masih muncul, hubungi admin untuk merapikan tautannya.`,
        );
      }
      await pastikanNoBuktiBebas(
        db,
        txRows.map((r) => ({
          id: String(r.id),
          noBukti: String(r.noBukti || ""),
        })),
      );
      await db.finTransaksi.createMany({ data: txRows });
      await klaimItem(db, jejakDari(row), {
        status: "TEREALISASI",
        transaksiId: txId,
        updatedAt: now,
      });
    }),
  ).catch(async (e) => {
    await bersihkanKuitansi(kuitansiDibuat);
    throw e;
  });
  if (gagalRealisasi) {
    await bersihkanKuitansi(kuitansiDibuat);
    return gagalRealisasi;
  }

  await logFinActivity(
    me.id,
    "realisasiItem",
    `${it.id} → ${txId}${fee > 0 ? " + biaya admin " + fee : ""}`
  );
  return {
    ok: true,
    data: { transaksi_id: txId, no_bukti: noBukti, bukti: sumberBukti, bukti_url: buktiUrl },
  };
}

export async function addBiayaAdmin(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "akuntan") return { ok: false, error: "Hanya akuntan" };
  const fee = parseFee(p.nominal);
  if (fee <= 0) {
    return { ok: false, error: `Biaya admin harus antara Rp 1 dan ${rupiah(BIAYA_ADMIN_MAX)}` };
  }

  const txRow = await prisma.finTransaksi.findUnique({ where: { id: String(p.transaksi_id || "") } });
  if (!txRow) return { ok: false, error: "Transaksi tidak ditemukan" };
  const tx = mapTx(txRow);
  if (tx.dapur !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };
  if (!isLinkedTx(tx) || isFeeLink(tx.pengajuan_item_id)) {
    return { ok: false, error: "Biaya admin hanya untuk transaksi hasil realisasi pengajuan" };
  }
  const per = await prisma.finPeriode.findUnique({ where: { id: tx.periode_id } });
  if (!per || per.status.toUpperCase() !== "AKTIF") {
    return { ok: false, error: "Periode sudah ditutup" };
  }
  const dup = await prisma.finTransaksi.findFirst({
    where: {
      dapurId: tx.dapur,
      periodeId: tx.periode_id,
      pengajuanItemId: BIAYA_ADMIN_PREFIX + tx.pengajuan_item_id,
    },
  });
  if (dup) return { ok: false, error: "Biaya admin untuk transaksi ini sudah ada" };

  const it = await prisma.finPengajuanItem.findUnique({ where: { id: tx.pengajuan_item_id } });
  if (!it) return { ok: false, error: "Baris pengajuan tidak ditemukan" };

  const dataAdm: Prisma.FinTransaksiUncheckedCreateInput = {
      id: `${tx.id}-ADM`,
      dapurId: it.dapurId,
      tanggal: tx.tanggal,
      noBukti: `${tx.no_bukti}-ADM`,
      jenis: "Operasional",
      kategori: "Biaya Admin Bank",
      uraian: `Biaya admin transfer: ${it.uraian} \u2192 ${it.penerimaNama} (${it.bank})`,
      sumber: "VA",
      riil: fee,
      unriil: fee,
      buktiUrl: tx.bukti_url,
      createdAt: nowTimestamp(),
      createdBy: me.id,
      periodeId: it.periodeId,
      pengajuanItemId: BIAYA_ADMIN_PREFIX + it.id,
  };
  const gagalAdm = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      // Induknya dibaca ulang di bawah kunci dapur: deleteTransaksi memakai kunci yang sama,
      // jadi biaya admin tidak bisa tercatat untuk transaksi yang baru dihapus (review ketiga).
      const { tx: induk } = await kunciBarisBukuKas(db, txRow);
      if (induk.pengajuanItemId !== txRow.pengajuanItemId) {
        throw new KonflikData(PESAN_KONFLIK);
      }
      dataAdm.tanggal = induk.tanggal;
      dataAdm.noBukti = `${induk.noBukti}-ADM`;
      dataAdm.buktiUrl = induk.buktiUrl;
      dataAdm.tanggalBank = induk.tanggalBank; // review kelima, pengajuan.ts:2090
      await pastikanNoBuktiBebas(db, [
        { id: dataAdm.id!, noBukti: String(dataAdm.noBukti) },
      ]);
      // Dicek ulang di bawah kunci: dua klik bersamaan tidak membuat biaya admin ganda.
      const sudah = await db.finTransaksi.count({
        where: { pengajuanItemId: dataAdm.pengajuanItemId },
      });
      if (sudah) throw new KonflikData("Biaya admin untuk transaksi ini sudah ada");
      await db.finTransaksi.create({ data: dataAdm });
    })
  );
  if (gagalAdm) return gagalAdm;
  await logFinActivity(me.id, "addBiayaAdmin", `${tx.id} ${fee}`);
  return { ok: true };
}

export async function getBankVA(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = me.dapur || String(p.dapur || "");
  if (!dapurId) return { ok: true, data: { bank: "", fee: BIAYA_TRANSFER_ANTARBANK } };
  const ident = await prisma.finIdentitasLPDH.findUnique({ where: { dapurId } });
  return { ok: true, data: { bank: ident?.bank || "", fee: BIAYA_TRANSFER_ANTARBANK } };
}

// ── Realisasi Massal + Pencocokan Mutasi Bank ─────────────────

interface MutasiDebit {
  i: number;
  tgl: string;
  nom: number;
  rek: string;
  fee: number;
  ref: string;
  ket: string;
  pakai: string | null;
  kunci: string;
}

/** Sidik satu debit mutasi, disimpan di transaksi supaya debit itu tidak dipakai dua kali. */
function sidikDebit(dapurId: string, d: { tgl: string; nom: number; rek: string; ref: string; ket: string }) {
  const h = crypto
    .createHash("sha1")
    .update([d.tgl, d.nom, d.rek, d.ref, d.ket].join("|"))
    .digest("hex");
  return `${dapurId}:${h}`;
}

/**
 * Sidik semua masukan saldo yang ditampilkan di simulasi (saldo awal VA, top-up VA,
 * pemindahan ke kas kecil, transaksi VA). Konfirmasi ditolak bila sidik ini berubah
 * sesudah admin melihatnya (review ketiga, pengajuan.ts:2127).
 */
async function sidikMasukanSaldo(db: ItemDb, periodeIds: string[]): Promise<string> {
  const ids = [...new Set(periodeIds)].filter(Boolean).sort();
  if (!ids.length) return "";
  const [per, va, petty, tx] = await Promise.all([
    db.finPeriode.findMany({
      where: { id: { in: ids } },
      select: { id: true, saldoVaAwal: true, tanggalMulai: true, tanggalAkhir: true, status: true },
    }),
    db.finVATopup.findMany({ where: { periodeId: { in: ids } } }),
    db.finPettyTopup.findMany({ where: { periodeId: { in: ids } } }),
    db.finTransaksi.findMany({
      where: { periodeId: { in: ids }, sumber: "VA" },
      select: { id: true, tanggal: true, tanggalBank: true, riil: true, unriil: true, pengajuanItemId: true },
    }),
  ]);
  const urut = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify([
        urut(per).map((r) => [r.id, r.saldoVaAwal, r.tanggalMulai, r.tanggalAkhir, r.status]),
        urut(va).map((r) => [r.id, r.periodeId, r.tanggal, r.jumlah]),
        urut(petty).map((r) => [r.id, r.periodeId, r.tanggal, r.jumlah]),
        urut(tx).map((r) => [r.id, r.tanggal, r.tanggalBank, r.riil, r.unriil, r.pengajuanItemId]),
      ]),
    )
    .digest("hex");
}

interface SiapEntry {
  it: PengajuanItemDto;
  dapur: string;
  tanggal: string;
  no_bukti: string;
  periode: PeriodeDto;
  riil: number;
  bukti: string;
  fee: number;
  mutasi?: { tgl: string; ref: string; fee: number; kunci: string };
}

export async function realisasiMassal(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin" || me.sebagai) return { ok: false, error: "Hanya admin" };
  const dapurId = String(p.dapur || "");
  const semuaDapur = await listDapurRows();
  const dapurMap = Object.fromEntries(semuaDapur.map((x) => [x.id, x]));
  if (!dapurId || (dapurId !== "ALL" && !dapurMap[dapurId])) {
    return { ok: false, error: "Pilih dapur" };
  }

  const sertakanTutup = p.sertakan_tutup === true || p.sertakan_tutup === "true";
  const eksekusi = p.eksekusi === true || p.eksekusi === "true";
  const tanpaMutasi = p.tanpa_mutasi === true || p.tanpa_mutasi === "true";
  const catatAdmin = !(p.catat_admin === false || p.catat_admin === "false");

  const mutasiRaw = tanpaMutasi
    ? null
    : bacaJson<{
        debit?: unknown[];
        saldoAkhir?: number;
        saldoAwal?: number;
        dari?: string;
        sampai?: string;
      }>(p.mutasi);
  const mutasi =
    mutasiRaw && Array.isArray(mutasiRaw.debit) && mutasiRaw.debit.length <= 3000
      ? mutasiRaw
      : null;

  if (!mutasi && !tanpaMutasi) {
    return {
      ok: false,
      error:
        "Unggah mutasi rekening dulu — realisasi massal hanya untuk pengajuan yang transfernya ada di mutasi",
    };
  }
  if (dapurId === "ALL" && !tanpaMutasi) {
    return { ok: false, error: "Pilih satu dapur untuk pencocokan mutasi rekening" };
  }

  const dapurIds = dapurId === "ALL" ? semuaDapur.map((x) => x.id) : [dapurId];

  const [itemsRaw, headsRaw, periodesRaw, txAdaRaw, allNoBukti, identRows, vaTopupsAll, pettyTopupsAll] =
    await Promise.all([
      prisma.finPengajuanItem.findMany({
        where: { dapurId: { in: dapurIds }, status: "DISETUJUI", transaksiId: "" },
      }),
      prisma.finPengajuan.findMany({ where: { dapurId: { in: dapurIds } } }),
      prisma.finPeriode.findMany({ where: { dapurId: { in: dapurIds } } }),
      prisma.finTransaksi.findMany({ where: { dapurId: { in: dapurIds } } }),
      prisma.finTransaksi.findMany({ select: { noBukti: true } }),
      prisma.finIdentitasLPDH.findMany({ where: { dapurId: { in: dapurIds } } }),
      prisma.finVATopup.findMany({ where: { dapurId: { in: dapurIds } } }),
      prisma.finPettyTopup.findMany({ where: { dapurId: { in: dapurIds } } }),
    ]);

  const heads = Object.fromEntries(headsRaw.map((h) => [h.id, h]));
  const periodeMap = Object.fromEntries(periodesRaw.map((r) => [r.id, mapPeriode(r)]));
  const txAda: TxDto[] = txAdaRaw.map(mapTx);
  const sudahTertaut: Record<string, string> = {};
  for (const t of txAda) {
    if (t.pengajuan_item_id) sudahTertaut[t.pengajuan_item_id] = t.id;
  }
  const dipakai = new Set(allNoBukti.map((x) => normNB(x.noBukti)).filter(Boolean));
  const bankVAMap = Object.fromEntries(identRows.map((x) => [x.dapurId, x.bank || ""]));
  const perNo: Record<string, number> = {};

  let siap: SiapEntry[] = [];
  const lewat: { id: string; dapur: string; dapur_nama: string; uraian: string; nominal: number; alasan: string }[] = [];
  const perbaiki: { it: PengajuanItemDto; txId: string }[] = [];

  const rawItemById = Object.fromEntries(itemsRaw.map((r) => [r.id, r]));
  const items = itemsRaw.map(mapPengajuanItem).sort((a, b) => {
    const ha = heads[a.pengajuan_id];
    const hb = heads[b.pengajuan_id];
    return (
      a.dapur.localeCompare(b.dapur) ||
      String(ha?.tanggal || "").localeCompare(String(hb?.tanggal || "")) ||
      ((ha?.seq || 0) - (hb?.seq || 0)) ||
      a.urut - b.urut
    );
  });

  for (const it of items) {
    const h = heads[it.pengajuan_id];
    const per = periodeMap[it.periode_id];
    const tolak = (alasan: string) =>
      lewat.push({
        id: it.id,
        dapur: it.dapur,
        dapur_nama: dapurMap[it.dapur]?.nama || it.dapur,
        uraian: it.uraian,
        nominal: it.nominal,
        alasan,
      });
    if (sudahTertaut[it.id]) {
      perbaiki.push({ it, txId: sudahTertaut[it.id] });
      continue;
    }
    if (!h || !/^\d{4}-\d{2}-\d{2}$/.test(h.tanggal)) {
      tolak("tanggal pengajuan tidak ada");
      continue;
    }
    if (!per) {
      tolak("periode tidak ditemukan");
      continue;
    }
    if (h.tanggal < per.tanggal_mulai || h.tanggal > per.tanggal_akhir) {
      tolak(`tanggal pengajuan ${h.tanggal} di luar periode ${per.periode_no}`);
      continue;
    }
    if (!(it.nominal > 0)) {
      tolak("nominal bukan angka positif");
      continue;
    }
    if (per.status !== "AKTIF" && !sertakanTutup) {
      tolak(`periode ${per.periode_no} sudah ditutup (centang "sertakan periode ditutup")`);
      continue;
    }

    const riil = butuhRencanaRealisasi(it.jenis, it.kategori)
      ? it.rencana_riil > 0
        ? it.rencana_riil
        : it.nominal
      : it.nominal;
    // "Jangan catat biaya admin" berlaku juga untuk biaya yang tersimpan di baris (temuan 12).
    // Di mode mutasi, biaya diambil dari mutasi bank di bawah.
    const fee = !catatAdmin
      ? 0
      : it.biaya_admin > 0
      ? it.biaya_admin
      : feeTransfer(it.bank, bankVAMap[it.dapur] || "");
    siap.push({
      it,
      dapur: it.dapur,
      tanggal: h.tanggal,
      // Nomor bukti dibagikan sesudah biaya akhir diketahui (lihat di bawah).
      no_bukti: "",
      periode: per,
      riil,
      bukti: it.nota_url || "",
      fee,
    });
  }

  // Pencocokan mutasi bank jika mode mutasi
  let mutasiSummary: Record<string, unknown> | null = null;
  let cekSaldo: Record<string, unknown> | null = null;
  let periodeCekSaldo = "";
  if (mutasi) {
    let debitGanda = 0;
    let debitBiayaBentrok = 0;
    const biayaPerSidik = new Map<string, number>();
    const sidikBentrok = new Set<string>();
    const deb: MutasiDebit[] = (mutasi.debit || [])
      .map((raw, i) => {
        const d = (raw || {}) as Record<string, unknown>;
        return {
          i,
          tgl: String(d.tgl || "").substring(0, 10),
          nom: Math.round(Number(d.nom) || 0),
          rek: normRek(d.rek),
          fee: Math.round(Number(d.fee) || 0),
          ref: String(d.ref || "").substring(0, 30),
          ket: String(d.ket || "").substring(0, 120),
          pakai: null,
          kunci: "",
        };
      })
      .map((d) => ({ ...d, kunci: sidikDebit(dapurId, d) }))
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.tgl) && d.nom > 0)
      // Mutasi yang tumpang tindih mengirim baris yang sama dua kali. Satu transfer bank
      // tidak boleh merealisasi dua pengajuan, jadi salinan dibuang (temuan 55). Salinan
      // dikenali dari sidik yang juga disimpan di transaksi; salinan dengan biaya berbeda
      // tidak bisa dipastikan, jadi debit itu tidak dipakai sama sekali (review ketiga, pengajuan.ts:1867).
      .filter((d) => {
        const fee = biayaPerSidik.get(d.kunci);
        if (fee === undefined) {
          biayaPerSidik.set(d.kunci, d.fee);
          return true;
        }
        debitGanda++;
        if (fee !== d.fee) sidikBentrok.add(d.kunci);
        return false;
      })
      .filter((d) => {
        if (!sidikBentrok.has(d.kunci)) return true;
        debitBiayaBentrok++;
        return false;
      });

    const tgls = deb.map((d) => d.tgl).sort();
    const dari = tgls[0] || "";
    const sampai = tgls[tgls.length - 1] || "";
    const dalam = (t: string) => !!dari && selisihHari(t, dari) >= -5 && selisihHari(t, sampai) <= 5;
    const pilih = (nom: number, rek: string, tgl: string, boleh?: (d: MutasiDebit) => boolean) => {
      const c = deb.filter(
        (d) =>
          d.pakai === null &&
          d.nom === nom &&
          Math.abs(selisihHari(d.tgl, tgl)) <= 5 &&
          (!boleh || boleh(d))
      );
      c.sort(
        (a, b) =>
          (a.rek && a.rek === rek ? 0 : 1) - (b.rek && b.rek === rek ? 0 : 1) ||
          Math.abs(selisihHari(a.tgl, tgl)) - Math.abs(selisihHari(b.tgl, tgl))
      );
      return c[0] || null;
    };

    const allDapurItems = await prisma.finPengajuanItem.findMany({
      where: { dapurId },
      select: { id: true, noRek: true },
    });
    const rekByItem = Object.fromEntries(allDapurItems.map((i) => [i.id, normRek(i.noRek)]));
    const rekSiap = new Set(siap.map((x) => normRek(x.it.no_rek)).filter(Boolean));

    // Realisasi yang sudah menyimpan sidik debitnya tetap memakai debit aslinya, juga bila
    // mutasi yang sama diunggah ulang; hanya debit yang benar-benar baru yang bebas dicocokkan.
    const debitTersimpan = new Map(
      txAdaRaw.filter((t) => t.debitBank).map((t) => [t.debitBank, t.id]),
    );
    for (const d of deb) {
      const txLama = debitTersimpan.get(d.kunci);
      if (txLama) d.pakai = `TX:${txLama}`;
    }
    const txBerSidik = new Set(debitTersimpan.values());

    txAda
      .filter(
        (t) =>
          !txBerSidik.has(t.id) &&
          t.sumber !== "Petty Cash" &&
          !isFeeLink(t.pengajuan_item_id) &&
          dalam(t.tanggal)
      )
      .sort((a, b) => a.tanggal.localeCompare(b.tanggal))
      .forEach((t) => {
        const rekTx = rekByItem[t.pengajuan_item_id] || "";
        // Transaksi lama hanya boleh "memakai" debit yang rekeningnya cocok, atau debit tanpa
        // rekening yang tidak diklaim pengajuan lain. Jangan habiskan debit milik pengajuan B (temuan 16).
        const d = pilih(Math.round(t.riil), rekTx, t.tanggal, (d) =>
          rekTx ? !d.rek || d.rek === rekTx : !d.rek || !rekSiap.has(d.rek)
        );
        if (d) d.pakai = `TX:${t.id}`;
      });

    const cocok: SiapEntry[] = [];
    const tanpa: Record<string, unknown>[] = [];
    const beda: Record<string, unknown>[] = [];
    const rekKosong: Record<string, unknown>[] = [];
    const luar: Record<string, unknown>[] = [];

    for (const x of siap) {
      const rek = normRek(x.it.no_rek);
      const ringkas = {
        id: x.it.id,
        tanggal: x.tanggal,
        uraian: x.it.uraian,
        nominal: x.it.nominal,
        penerima: x.it.penerima_nama,
        bank: x.it.bank,
        rek: x.it.no_rek,
      };
      if (!dalam(x.tanggal)) {
        luar.push(ringkas);
        continue;
      }
      // Debit bank = nilai yang benar-benar ditransfer (riil), bukan nominal anggaran (temuan 8).
      const d = pilih(Math.round(x.riil), rek, x.tanggal);
      if (!d) {
        tanpa.push(ringkas);
        continue;
      }
      // Cocok otomatis hanya bila kedua rekening terbaca dan sama (temuan 6).
      if (!d.rek || !rek) {
        rekKosong.push({ ...ringkas, rekMutasi: d.rek, tglMutasi: d.tgl, ket: d.ket });
        continue;
      }
      if (d.rek !== rek) {
        beda.push({ ...ringkas, rekMutasi: d.rek, tglMutasi: d.tgl, ket: d.ket });
        continue;
      }
      d.pakai = x.it.id;
      // Potongan di mutasi tetap disimpan sebagai data, tetapi "jangan catat biaya admin"
      // membuat biaya yang dibukukan nol (review kedua, pengajuan.ts:1763).
      cocok.push({
        ...x,
        fee: catatAdmin ? d.fee : 0,
        mutasi: { tgl: d.tgl, ref: d.ref, fee: d.fee, kunci: d.kunci },
      });
    }
    siap = cocok;

    const sisa = deb.filter((d) => d.pakai === null);
    const jml = (a: Record<string, unknown>[]) =>
      a.reduce((s, x) => s + (Number(x.nominal) || 0), 0);
    const saldoAkhirBank = Math.round(Number(mutasi.saldoAkhir) || 0);
    mutasiSummary = {
      dari,
      sampai,
      debit: deb.length,
      tanpaMutasi: tanpa.slice(0, 60),
      nTanpaMutasi: tanpa.length,
      nilaiTanpaMutasi: jml(tanpa),
      rekBeda: beda.slice(0, 60),
      nRekBeda: beda.length,
      rekTidakTerbaca: rekKosong.slice(0, 60),
      nRekTidakTerbaca: rekKosong.length,
      debitGanda,
      debitBiayaBentrok,
      diluarMutasi: luar.length,
      nilaiDiluar: jml(luar),
      sisaDebit: sisa.slice(0, 60).map((d) => ({
        tgl: d.tgl,
        nom: d.nom,
        rek: d.rek,
        fee: d.fee,
        ket: d.ket,
      })),
      nSisaDebit: sisa.length,
      sisaNominal: sisa.reduce((a, d) => a + d.nom + d.fee, 0),
      saldoAkhirBank,
    };

    // Saldo akhir bank berlaku pada tanggal akhir mutasi, yang bisa lebih lambat dari
    // debit terakhir (mis. ada dana masuk sesudahnya) (temuan 7).
    const akhirMutasi = String(mutasi.sampai || "").substring(0, 10);
    const tglSaldo =
      /^\d{4}-\d{2}-\d{2}$/.test(akhirMutasi) && (!sampai || akhirMutasi >= sampai)
        ? akhirMutasi
        : sampai;
    if (tglSaldo) {
      const perSampai = Object.values(periodeMap).find(
        (x) => tglSaldo >= x.tanggal_mulai && tglSaldo <= x.tanggal_akhir
      );
      if (perSampai) {
        periodeCekSaldo = perSampai.id;
        // Hanya rekening VA: tanpa saldo awal kas kecil dan belanja kas kecil, dikurangi
        // pemindahan VA ke kas kecil, memakai nilai yang benar-benar keluar (temuan 17).
        const tu = vaTopupsAll
          .filter((x) => x.periodeId === perSampai.id && x.tanggal <= tglSaldo)
          .reduce((a, x) => a + x.jumlah, 0);
        const keKasKecil = pettyTopupsAll
          .filter((x) => x.periodeId === perSampai.id && x.tanggal <= tglSaldo)
          .reduce((a, x) => a + x.jumlah, 0);
        // Transaksi yang dicocokkan dengan mutasi memakai tanggal debit di bank, sama dengan
        // sisi "baru" di bawah (review ketiga, pengajuan.ts:2220).
        const lama = txAdaRaw
          .filter(
            (x) =>
              x.periodeId === perSampai.id &&
              x.sumber === "VA" &&
              (x.tanggalBank || x.tanggal) <= tglSaldo
          )
          .reduce((a, x) => a + (Number(x.riil) || 0), 0);
        const baru = siap
          // Batas saldo bank memakai tanggal debit di bank, bukan tanggal pengajuan.
          .filter(
            (x) => x.periode.id === perSampai.id && (x.mutasi?.tgl || x.tanggal) <= tglSaldo
          )
          .reduce((a, x) => a + x.riil + (x.fee || 0), 0);
        const app = perSampai.saldoVA + tu - keKasKecil - lama - baru;
        cekSaldo = {
          tanggal: tglSaldo,
          periode_no: perSampai.periode_no,
          aplikasi: app,
          bank: saldoAkhirBank,
          selisih: app - saldoAkhirBank,
        };
      }
    }
  }

  // Nomor bukti dibagikan sesudah biaya akhir (termasuk biaya dari mutasi) diketahui.
  // Baris berbiaya memesan nomornya sekaligus nomor "-ADM", seperti persetujuan biasa
  // (review ketiga, pengajuan.ts:1801).
  {
    const bebas = (nb: string, fee: number) =>
      !dipakai.has(normNB(nb)) && (!(fee > 0) || !dipakai.has(normNB(`${nb}-ADM`)));
    for (const x of siap) {
      const kode = dapurMap[x.dapur]?.kode || x.dapur;
      const nota = x.it.nota_no;
      let nb = "";
      if (nota && !/^[\s\-–—_.\/]*$/.test(nota) && bebas(nota, x.fee)) nb = nota;
      if (!nb) {
        const aw = `${kode}-${x.tanggal.replace(/-/g, "")}-`;
        let n = perNo[aw] || 0;
        do {
          n++;
          nb = aw + String(n).padStart(3, "0");
        } while (!bebas(nb, x.fee));
        perNo[aw] = n;
      }
      dipakai.add(normNB(nb));
      if (x.fee > 0) dipakai.add(normNB(`${nb}-ADM`));
      x.no_bukti = nb;
    }
  }

  // Ringkas per periode
  const ringkasMap: Record<
    string,
    {
      dapur_id: string;
      dapur_nama: string;
      periode_no: number;
      status: string;
      baris: number;
      nominal: number;
      admin: number;
      nAdmin: number;
      jenis: Record<string, number>;
      dari: string;
      sampai: string;
    }
  > = {};
  for (const x of siap) {
    const k = x.periode.id;
    const dn = dapurMap[x.dapur]?.nama || x.dapur;
    const o =
      ringkasMap[k] ||
      (ringkasMap[k] = {
        dapur_id: x.dapur,
        dapur_nama: dn,
        periode_no: x.periode.periode_no,
        status: x.periode.status,
        baris: 0,
        nominal: 0,
        admin: 0,
        nAdmin: 0,
        jenis: {},
        dari: x.tanggal,
        sampai: x.tanggal,
      });
    o.baris++;
    o.nominal += x.it.nominal;
    o.admin += x.fee;
    if (x.fee > 0) o.nAdmin++;
    o.jenis[x.it.jenis] = (o.jenis[x.it.jenis] || 0) + x.it.nominal;
    if (x.tanggal < o.dari) o.dari = x.tanggal;
    if (x.tanggal > o.sampai) o.sampai = x.tanggal;
  }

  const urut = (
    a: { dapur_nama: string; periode_no: number },
    b: { dapur_nama: string; periode_no: number }
  ) => a.dapur_nama.localeCompare(b.dapur_nama) || a.periode_no - b.periode_no;
  const ringkas = Object.values(ringkasMap).sort(urut);
  const saldo = Object.keys(ringkasMap)
    .map((k) => {
      const per = periodeMap[k];
      const dn = dapurMap[per.dapur]?.nama || per.dapur;
      // Sama dengan dasar sisa VA di dasbor (computeVADb): saldo VA + top-up VA,
      // dikurangi belanja dari VA dan pemindahan ke kas kecil (temuan 17).
      const awal =
        per.saldoVA +
        vaTopupsAll.filter((t) => t.periodeId === k).reduce((a, t) => a + t.jumlah, 0) -
        pettyTopupsAll.filter((t) => t.periodeId === k).reduce((a, t) => a + t.jumlah, 0);
      const pakai = txAda
        .filter((t) => t.periode_id === k && t.sumber === "VA")
        .reduce((a, t) => a + nilaiLPDH(t), 0);
      return {
        dapur_id: per.dapur,
        dapur_nama: dn,
        periode_no: per.periode_no,
        saldo_sekarang: awal - pakai,
        saldo_sesudah: awal - pakai - ringkasMap[k].nominal - ringkasMap[k].admin,
      };
    })
    .sort(urut);

  // Token simulasi mengikat konfirmasi ke isi simulasi itu sendiri (baris, revisi, nomor,
  // nilai, biaya, debit), bukan hanya jumlahnya (review kedua, pengajuan.ts:1942),
  // dan ke saldo yang ditampilkan beserta masukannya (review ketiga, pengajuan.ts:2127).
  const periodeSaldo = [...Object.keys(ringkasMap), periodeCekSaldo].filter(Boolean);
  const saldoMasukan = await sidikMasukanSaldo(prisma, periodeSaldo);
  const tokenSimulasi = crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        dapurId,
        sertakanTutup,
        catatAdmin,
        tanpaMutasi,
        siap: siap.map((x) => [
          x.it.id,
          rawItemById[x.it.id]?.rev ?? 0,
          x.no_bukti,
          x.tanggal,
          x.riil,
          x.fee,
          x.mutasi?.kunci || "",
        ]),
        perbaiki: perbaiki.map((x) => [x.it.id, x.txId, rawItemById[x.it.id]?.rev ?? 0]),
        saldo,
        cekSaldo,
        saldoMasukan,
      })
    )
    .digest("hex");

  if (!eksekusi) {
    return {
      ok: true,
      data: {
        token: tokenSimulasi,
        simulasi: true,
        tanpaMutasi,
        jumlah: siap.length,
        nominal: siap.reduce((a, x) => a + x.it.nominal, 0),
        perPeriode: ringkas,
        saldo,
        bankVA: dapurId === "ALL" ? "" : bankVAMap[dapurId] || "",
        admin: siap.reduce((a, x) => a + x.fee, 0),
        nAdmin: siap.filter((x) => x.fee > 0).length,
        sudahTertaut: perbaiki.length,
        dilewati: lewat.length,
        alasanLewat: lewat.slice(0, 40),
        mutasi: mutasiSummary,
        cekSaldo,
        contoh: siap.slice(0, 5).map((x) => ({
          dapur_nama: dapurMap[x.dapur]?.nama || x.dapur,
          tanggal: x.tanggal,
          no_bukti: x.no_bukti,
          jenis: x.it.jenis,
          kategori: x.it.kategori,
          uraian: x.it.uraian,
          nominal: x.it.nominal,
          riil: x.riil,
          fee: x.fee,
        })),
      },
    };
  }

  if (String(p.token_konfirmasi || "") !== tokenSimulasi) {
    return {
      ok: false,
      error: "Data berubah sejak simulasi (baris, nomor, nilai, atau mutasi). Jalankan simulasi lagi.",
    };
  }
  if (Number(p.jumlah_konfirmasi) !== siap.length) {
    return {
      ok: false,
      error: `Jumlah konfirmasi (${p.jumlah_konfirmasi}) tidak sama dengan hasil simulasi sekarang (${siap.length}). Jalankan simulasi lagi.`,
    };
  }

  const now = nowTimestamp();
  const txToCreate: Prisma.FinTransaksiCreateManyInput[] = [];
  const itemUpdates: { jejak: JejakItem; txId: string }[] = [];
  let adminTotal = 0;

  for (const x of siap) {
    const txId = idUnik("TX");
    itemUpdates.push({ jejak: jejakDari(rawItemById[x.it.id]), txId });
    txToCreate.push({
      id: txId,
      dapurId: x.dapur,
      tanggal: x.tanggal,
      noBukti: x.no_bukti,
      jenis: x.it.jenis,
      kategori: x.it.kategori,
      uraian: x.it.uraian,
      sumber: "VA",
      riil: x.riil,
      unriil: x.it.nominal,
      buktiUrl: x.bukti,
      createdAt: now,
      createdBy: me.id,
      periodeId: x.it.periode_id,
      pengajuanItemId: x.it.id,
      debitBank: x.mutasi?.kunci || "",
      tanggalBank: x.mutasi?.tgl || "",
    });
    if (x.fee > 0) {
      adminTotal += x.fee;
      txToCreate.push({
        id: `${txId}-ADM`,
        dapurId: x.dapur,
        tanggal: x.tanggal,
        noBukti: `${x.no_bukti}-ADM`,
        jenis: "Operasional",
        kategori: "Biaya Admin Bank",
        uraian: `Biaya admin transfer: ${x.it.uraian} \u2192 ${x.it.penerima_nama} (${x.it.bank})`,
        sumber: "VA",
        riil: x.fee,
        unriil: x.fee,
        buktiUrl: x.bukti,
        createdAt: now,
        createdBy: me.id,
        periodeId: x.it.periode_id,
        pengajuanItemId: BIAYA_ADMIN_PREFIX + x.it.id,
        // Biaya admin ikut tanggal debit transfernya, tanpa menyalin kunci debit (review kelima, pengajuan.ts:2090).
        tanggalBank: x.mutasi?.tgl || "",
      });
    }
  }
  for (const x of perbaiki) {
    itemUpdates.push({ jejak: jejakDari(rawItemById[x.it.id]), txId: x.txId });
  }

  // Dua realisasi massal bersamaan: yang kedua gagal utuh, bukan mencatat ganda (temuan 9).
  const gagalMassal = await denganKlaim(() =>
    prisma.$transaction(async (db) => {
      // Kunci tiap dapur yang tersentuh (urut supaya tidak saling menunggu), lalu pastikan
      // periodenya masih seperti saat simulasi.
      const dapurTersentuh = [
        ...new Set([
          ...siap.map((x) => x.dapur),
          ...periodeSaldo.map((id) => periodeMap[id]?.dapur).filter(Boolean),
          // Dapur transaksi yang akan ditautkan ulang ikut dikunci (review kelima, pengajuan.ts:2345).
          ...perbaiki.map((x) => x.it.dapur),
        ]),
      ].sort();
      for (const d of dapurTersentuh) await kunciRuangNomor(db, ruangDapur(d));
      // Transaksi tujuan tautan ulang harus masih ada dan masih menunjuk baris yang sama.
      if (perbaiki.length) {
        const target = await db.finTransaksi.findMany({
          where: { id: { in: perbaiki.map((x) => x.txId) } },
          select: { id: true, pengajuanItemId: true, dapurId: true },
        });
        const byId = new Map(target.map((t) => [t.id, t]));
        for (const x of perbaiki) {
          const t = byId.get(x.txId);
          if (!t || t.pengajuanItemId !== x.it.id || t.dapurId !== x.it.dapur) {
            throw new KonflikData("Transaksi yang akan ditautkan ulang baru saja berubah atau dihapus. Jalankan simulasi lagi.");
          }
        }
      }
      const idPeriode = [...new Set(siap.map((x) => x.it.periode_id))];
      if (idPeriode.length && !sertakanTutup) {
        const aktif = await db.finPeriode.count({
          where: {
            id: { in: idPeriode },
            status: { in: ["AKTIF", "aktif", "Aktif"] },
          },
        });
        if (aktif !== idPeriode.length) {
          throw new KonflikData(
            "Ada periode yang baru saja ditutup. Jalankan simulasi lagi.",
          );
        }
      }
      // Saldo yang dilihat admin harus masih sama saat ditulis, dibaca di bawah kunci dapur.
      if ((await sidikMasukanSaldo(db, periodeSaldo)) !== saldoMasukan) {
        throw new KonflikData(
          "Saldo VA berubah sejak simulasi (mis. ada top-up atau transaksi baru). Jalankan simulasi lagi.",
        );
      }
      const sidik = siap.map((x) => x.mutasi?.kunci || "").filter(Boolean);
      if (new Set(sidik).size !== sidik.length) {
        throw new KonflikData("Satu debit mutasi terpakai dua kali di simulasi ini. Jalankan simulasi lagi.");
      }
      if (sidik.length) {
        const terpakai = await db.finTransaksi.count({ where: { debitBank: { in: sidik } } });
        if (terpakai) {
          throw new KonflikData("Sebagian debit mutasi baru saja dipakai realisasi lain. Jalankan simulasi lagi.");
        }
      }
      if (txToCreate.length) {
        await pastikanNoBuktiBebas(
          db,
          txToCreate.map((r) => ({
            id: String(r.id),
            noBukti: String(r.noBukti || ""),
          })),
        );
        await db.finTransaksi.createMany({ data: txToCreate });
      }
      for (const u of itemUpdates) {
        await klaimItem(db, u.jejak, {
          status: "TEREALISASI",
          transaksiId: u.txId,
          updatedAt: now,
        });
      }
    }),
  );
  if (gagalMassal) return gagalMassal;

  const nominalTotal = siap.reduce((a, x) => a + x.it.nominal, 0);
  await logFinActivity(
    me.id,
    "realisasiMassal",
    `${dapurId}${tanpaMutasi ? " (langsung)" : ""} ${siap.length} baris Rp ${nominalTotal} + admin Rp ${adminTotal}`
  );
  return {
    ok: true,
    data: {
      simulasi: false,
      tanpaMutasi,
      dibuat: siap.length,
      nominal: nominalTotal,
      admin: adminTotal,
      nAdmin: txToCreate.length - siap.length,
      ditautkanUlang: perbaiki.length,
      perPeriode: ringkas,
      saldo,
      cekSaldo,
    },
  };
}
