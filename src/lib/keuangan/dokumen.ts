import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import type { FinActor, FinParams, FinResult } from "./context";
import {
  findActiveDapurUser,
  getUserDisplayMaps,
  listDapurRows,
  logFinActivity,
  kunciRuangNomor,
} from "./context";
import {
  JENIS_KW_FILE,
  JENIS_PENERIMA,
  LOGO_KEY,
  LPDH_SYARAT,
  NAMA_YAYASAN,
  TTD_MAX_BYTES,
  bacaJson,
  idUnik,
  isHonorRelawan,
  nilaiLPDH,
  nomorBasti,
  nomorRelawan,
  nowStamp,
  nowTimestamp,
  sha256HexUpper,
  todayStr,
} from "./constants";
import {
  berkasKeuanganPublik,
  deleteAssetFromCache,
  getAssetBatch,
  getAssetDataUrl,
  getAssetVersions,
  getExistingAssetKeys,
  hapusBerkasDriveBuatanSendiri,
  saveAssetToDriveAndCache,
  uploadToGoogleDrive,
} from "./drive";
import { PERAN_SEMUA_DAPUR } from "./berkas-akses";
import { bisaCatatLapangan, bisaIsiLPDH, lpdhDapur } from "./lpdh";
import { mapPengajuanItem, mapPeriode, mapTx, readAllPeriodeDb, type TxDto } from "./periode";

// ── Upload Bukti ke Google Drive ──────────────────────────────

export async function uploadBukti(me: FinActor, p: FinParams): Promise<FinResult> {
  const fileData = String(p.fileData || "");
  const fileName = String(p.fileName || "");
  if (!fileData || !fileName) return { ok: false, error: "fileData & fileName wajib" };

  const cleanB64 = fileData.replace(/^data:[^,]*,/, "");
  const buf = Buffer.from(cleanB64, "base64");
  const uploaded = await uploadToGoogleDrive({
    buffer: buf,
    fileName,
    mimeType: String(p.mimeType || "application/octet-stream"),
    shareAnyone: berkasKeuanganPublik(),
  });
  // Catat asal berkas: hak buka berkas ditentukan dari catatan ini, bukan dari URL
  // yang kemudian ditempel di transaksi (review keempat, berkas/[id]/route.ts:35).
  // Peran lintas dapur (admin, yayasan, asisten) tidak mengunggah untuk dapurnya sendiri:
  // dapur pemilik dikosongkan dan diisi saat berkas diikat ke catatan dapur tujuan
  // (review kelima, lpdh.ts:691).
  const dapurUnggah = PERAN_SEMUA_DAPUR.has(me.role) ? "" : me.dapur || "";
  try {
    await prisma.finBerkas.upsert({
      where: { fileId: uploaded.id },
      update: {},
      create: { fileId: uploaded.id, dapurId: dapurUnggah, userId: me.id, createdAt: nowTimestamp() },
    });
  } catch (e) {
    // Catatan asal gagal disimpan: hapus berkas yang baru diunggah supaya tidak tertinggal
    // tanpa pemilik, dan catat ID-nya bila penghapusan juga gagal (review kelima, dokumen.ts:60).
    const terhapus = await hapusBerkasDriveBuatanSendiri(uploaded.id);
    if (!terhapus) console.error("[uploadBukti] berkas Drive tertinggal tanpa catatan asal:", uploaded.id);
    throw e;
  }
  await logFinActivity(me.id, "uploadBukti", `${fileName} (${uploaded.id})`);
  return { ok: true, data: { url: uploaded.url, id: uploaded.id } };
}

// ── Tanda Tangan & Logo Kop (Google Drive + PostgreSQL Cache) ─

async function ttdSasaran(me: FinActor, p: FinParams): Promise<{ kunci?: string; error?: string }> {
  const untuk = String(p.untuk || "");
  if (!untuk) {
    if (!["akuntan", "pic", "aslap", "admin"].includes(me.role)) {
      return { error: "Peran Anda tidak menyimpan tanda tangan" };
    }
    return { kunci: me.id };
  }
  if (untuk === "kepala") {
    if (me.role !== "pic" && me.role !== "admin") {
      return { error: "Tanda tangan Kepala SPPG diunggah oleh PIC" };
    }
    const d = me.role === "admin" ? String(p.dapur || "") : me.dapur;
    if (!d) return { error: "Pilih dapur" };
    return { kunci: `KEPALA_${d}` };
  }
  if (untuk === "wakil") {
    if (!["yayasan", "admin", "pic"].includes(me.role)) {
      return { error: "Tanda tangan Perwakilan Yayasan diunggah oleh Yayasan, admin, atau PIC" };
    }
    const d = me.role === "pic" ? me.dapur : String(p.dapur || "");
    const dapurs = await listDapurRows();
    if (!d || !dapurs.some((x) => x.id === d)) return { error: "Pilih dapur" };
    return { kunci: `WAKIL_${d}` };
  }
  if (untuk === "penerima") {
    const pn = await prisma.finDataPenerima.findUnique({ where: { id: String(p.id || "") } });
    if (!pn) return { error: "Data penerima tidak ditemukan" };
    if (!["akuntan", "pic", "admin"].includes(me.role) || (me.role !== "admin" && pn.dapurId !== me.dapur)) {
      return { error: "Bukan dapur Anda" };
    }
    return { kunci: `P_${pn.id}` };
  }
  return { error: "Sasaran tanda tangan tidak dikenal" };
}

export async function getTtd(me: FinActor, p: FinParams): Promise<FinResult> {
  const s = p.untuk ? await ttdSasaran(me, p) : { kunci: me.id };
  if (s.error) return { ok: false, error: s.error };
  const ttd = await getAssetDataUrl(`TTD_${s.kunci}`);
  return { ok: true, data: { ttd } };
}

export async function saveTtd(me: FinActor, p: FinParams): Promise<FinResult> {
  const sas = await ttdSasaran(me, p);
  if (sas.error) return { ok: false, error: sas.error };
  const raw = String(p.fileData || "").replace(/^data:[^,]*,/, "");
  if (!raw) return { ok: false, error: "Gambar tanda tangan kosong" };
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length > TTD_MAX_BYTES) {
    return { ok: false, error: "Gambar tanda tangan terlalu besar (maks 300 KB)" };
  }
  const saved = await saveAssetToDriveAndCache({
    key: `TTD_${sas.kunci}`,
    base64Raw: raw,
    fileName: `TTD_${sas.kunci}_${nowStamp()}.png`,
    mimeType: "image/png",
    userId: me.id,
  });
  await logFinActivity(me.id, "saveTtd", `${sas.kunci} ${saved.driveFileId}`);
  return { ok: true };
}

export async function hapusTtd(me: FinActor, p: FinParams): Promise<FinResult> {
  const sas = p.untuk ? await ttdSasaran(me, p) : { kunci: me.id };
  if (sas.error) return { ok: false, error: sas.error };
  await deleteAssetFromCache(`TTD_${sas.kunci}`);
  await logFinActivity(me.id, "hapusTtd", sas.kunci || "");
  return { ok: true };
}

export async function getTtdPengesahan(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };
  const akn = await findActiveDapurUser(dapurId, "akuntan");
  const keys = [`TTD_KEPALA_${dapurId}`, `TTD_WAKIL_${dapurId}`];
  if (akn) keys.push(`TTD_${akn.id}`);
  const map = await getAssetBatch(keys);
  return {
    ok: true,
    data: {
      pengawas: akn ? map[`TTD_${akn.id}`] || null : null,
      kepala: map[`TTD_KEPALA_${dapurId}`] || null,
      wakil: map[`TTD_WAKIL_${dapurId}`] || null,
    },
  };
}

export async function getLogoKop(): Promise<FinResult> {
  const logo = await getAssetDataUrl(LOGO_KEY);
  return { ok: true, data: { logo } };
}

export async function saveLogoKop(me: FinActor, p: FinParams): Promise<FinResult> {
  if (me.role !== "admin") return { ok: false, error: "Hanya admin yang mengatur logo kop" };
  if (p.hapus) {
    await deleteAssetFromCache(LOGO_KEY);
    await logFinActivity(me.id, "hapusLogoKop", LOGO_KEY);
    return { ok: true };
  }
  const raw = String(p.fileData || "").replace(/^data:[^,]*,/, "");
  if (!raw) return { ok: false, error: "Gambar logo kosong" };
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length > TTD_MAX_BYTES) return { ok: false, error: "Logo terlalu besar (maks 300 KB)" };
  const saved = await saveAssetToDriveAndCache({
    key: LOGO_KEY,
    base64Raw: raw,
    fileName: `LOGO_KOP_${nowStamp()}.png`,
    mimeType: "image/png",
    userId: me.id,
  });
  await logFinActivity(me.id, "saveLogoKop", saved.driveFileId);
  return { ok: true };
}

// ── Data Penerima (Relawan, PIC Sekolah, Kader Posyandu) ──────

export async function getDataPenerima(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };

  const [rows, assetKeys] = await Promise.all([
    prisma.finDataPenerima.findMany({ where: { dapurId }, orderBy: [{ jenis: "asc" }, { nama: "asc" }] }),
    getExistingAssetKeys("TTD_P_"),
  ]);
  return {
    ok: true,
    data: {
      diimpor: 0,
      rows: rows.map((x) => ({
        id: x.id,
        dapur: x.dapurId,
        jenis: x.jenis,
        nama: x.nama,
        jabatan: x.jabatan,
        lembaga: x.lembaga,
        pm: x.pm,
        nominal: me.role === "aslap" ? null : x.nominal, // review ketiga, dokumen.ts:201
        metode: x.metode || "Transfer",
        aktif: x.aktif,
        ada_ttd: assetKeys.has(`TTD_P_${x.id}`),
      })),
      bisaUbah: bisaIsiLPDH(me),
    },
  };
}

export async function saveDataPenerima(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const dapurId = lpdhDapur(me, p.dapur);
  if (!dapurId) return { ok: false, error: "Pilih dapur" };

  const jenis = String(p.jenis || "");
  if (!JENIS_PENERIMA[jenis]) return { ok: false, error: "Jenis penerima tidak dikenal" };
  const nama = String(p.nama || "").trim().substring(0, 80);
  const jabatan = String(p.jabatan || "").trim().substring(0, 60);
  const lembaga = String(p.lembaga || "").trim().substring(0, 80);
  const pm = Math.max(0, Math.round(Number(p.pm) || 0));
  const nominal = Math.round(Number(p.nominal) || 0);
  const metode = p.metode === "Tunai" ? "Tunai" : "Transfer";
  const aktif = p.aktif !== false && p.aktif !== "false";

  if (!nama) return { ok: false, error: "Nama wajib diisi" };
  if (!(nominal > 0)) {
    return { ok: false, error: `${jenis === "RELAWAN" ? "Upah per hari" : "Nominal insentif"} wajib > 0` };
  }
  if (jenis !== "RELAWAN" && !lembaga) {
    return { ok: false, error: `Nama ${jenis === "KADER" ? "posyandu" : "sekolah"} wajib diisi` };
  }

  const semua = await prisma.finDataPenerima.findMany({ where: { dapurId } });
  const idParam = p.id ? String(p.id) : "";
  const ada = idParam ? semua.find((x) => x.id === idParam) : null;
  if (idParam && !ada) return { ok: false, error: "Data penerima tidak ditemukan" };
  if (
    semua.some(
      (x) =>
        x.jenis === jenis &&
        x.nama.toLowerCase() === nama.toLowerCase() &&
        (!ada || x.id !== ada.id)
    )
  ) {
    return { ok: false, error: `Nama "${nama}" sudah ada di daftar ${JENIS_PENERIMA[jenis]}` };
  }

  const id = ada ? ada.id : idUnik("DP");
  const now = nowTimestamp();
  if (ada) {
    await prisma.finDataPenerima.update({
      where: { id },
      data: { jenis, nama, jabatan, lembaga, pm, nominal, metode, aktif, updatedAt: now, updatedBy: me.id },
    });
  } else {
    await prisma.finDataPenerima.create({
      data: { id, dapurId, jenis, nama, jabatan, lembaga, pm, nominal, metode, aktif, updatedAt: now, updatedBy: me.id },
    });
  }
  await logFinActivity(me.id, "saveDataPenerima", `${id} ${jenis} ${nama}`);
  return { ok: true, data: { id } };
}

export async function hapusDataPenerima(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const pn = await prisma.finDataPenerima.findUnique({ where: { id: String(p.id || "") } });
  if (!pn) return { ok: false, error: "Data penerima tidak ditemukan" };
  if (me.role !== "admin" && pn.dapurId !== me.dapur) return { ok: false, error: "Bukan dapur Anda" };

  await prisma.finDataPenerima.delete({ where: { id: pn.id } });
  await deleteAssetFromCache(`TTD_P_${pn.id}`);
  await logFinActivity(me.id, "hapusDataPenerima", `${pn.id} ${pn.nama}`);
  return { ok: true };
}

// ── Kwitansi Harian & File Arsip ──────────────────────────────

interface KwContext {
  dapurId: string;
  tanggal: string;
  assetKeys: Set<string>;
  /** Versi aset tanda tangan & logo; ikut membentuk versi arsip kwitansi. */
  assetVer: Map<string, string>;
  identitas: string;
  akn: { id: string; nama: string } | null;
  pic: { id: string; nama: string } | null;
  aslap: { id: string; nama: string } | null;
  ttdAkn: boolean;
  ttdPic: boolean;
  ttdAslap: boolean;
  ttdKepala: boolean;
  kw: Awaited<ReturnType<typeof prisma.finKwitansiHarian.findMany>>;
  ins: TxDto[];
  /** Kop surat yang tercetak (nama, kode, alamat, telepon, email dapur). */
  kop: string;
  /** Rincian insentif yang tercetak per transaksi (penerima, rekening, kategori, rujukan). */
  insDetail: Record<string, string>;
  file: Record<string, { url: string; sig: string }>;
}

async function konteksKwDb(
  dapurId: string,
  tanggal: string,
  txHari?: TxDto[],
  db: DbKw = prisma,
): Promise<KwContext> {
  const [assetVer, logoVer, ident, akn, pic, aslap, kw, files, txRaw, dapurs] = await Promise.all([
    getAssetVersions("TTD_", db),
    getAssetVersions(LOGO_KEY, db),
    db.finIdentitasLPDH.findUnique({ where: { dapurId } }),
    findActiveDapurUser(dapurId, "akuntan", db),
    findActiveDapurUser(dapurId, "pic", db),
    findActiveDapurUser(dapurId, "aslap", db),
    db.finKwitansiHarian.findMany({ where: { dapurId, tanggal }, orderBy: { seq: "asc" } }),
    db.finKwitansiFile.findMany({ where: { dapurId, tanggal } }),
    txHari
      ? Promise.resolve(null)
      : db.finTransaksi.findMany({ where: { dapurId, tanggal } }),
    listDapurRows(db),
  ]);

  const assetKeys = new Set(assetVer.keys());
  for (const [kunci, v] of logoVer) assetVer.set(kunci, v);
  const tx = txHari || (txRaw || []).map(mapTx);
  const ins = tx.filter((t) => t.tanggal === tanggal && t.jenis === "Fasilitas SPPG");
  // Versi arsip dibentuk dari isi yang benar-benar tercetak, termasuk kop surat dan rincian
  // insentif (review ketiga, dokumen.ts:344).
  const d = dapurs.find((x) => x.id === dapurId);
  const kop = [d?.nama || dapurId, d?.kode || "", d?.alamat || "", d?.telepon || "", d?.email || ""].join("~");
  const insDetail: Record<string, string> = {};
  const itemIds = ins.map((t) => t.pengajuan_item_id).filter(Boolean);
  if (itemIds.length) {
    const items = await db.finPengajuanItem.findMany({ where: { id: { in: itemIds } } });
    const heads = await db.finPengajuan.findMany({
      where: { id: { in: [...new Set(items.map((i) => i.pengajuanId))] } },
      select: { id: true, nomor: true },
    });
    const itemMap = new Map(items.map((i) => [i.id, i]));
    const headMap = new Map(heads.map((h) => [h.id, h.nomor]));
    for (const t of ins) {
      const it = itemMap.get(t.pengajuan_item_id);
      insDetail[t.id] = [
        t.kategori,
        it?.penerimaNama || "",
        it?.bank || "",
        it?.noRek || "",
        it && headMap.has(it.pengajuanId) ? `${headMap.get(it.pengajuanId)} #${it.urut}` : "",
      ].join("~");
    }
  }
  const file: Record<string, { url: string; sig: string }> = {};
  for (const f of files) {
    if (/^https:\/\//.test(f.url)) file[f.jenis] = { url: f.url, sig: f.sig || "" };
  }
  return {
    dapurId,
    tanggal,
    assetKeys,
    assetVer,
    identitas: [ident?.kepalaNama || "", ident?.kepalaNip || "", ident?.pengawasNama || ""].join("~"),
    akn,
    pic,
    aslap,
    ttdAkn: !!(akn && assetKeys.has(`TTD_${akn.id}`)),
    ttdPic: !!(pic && assetKeys.has(`TTD_${pic.id}`)),
    ttdAslap: !!(aslap && assetKeys.has(`TTD_${aslap.id}`)),
    ttdKepala: assetKeys.has(`TTD_KEPALA_${dapurId}`),
    kw,
    ins,
    kop,
    insDetail,
    file,
  };
}

function sigKwitansi(k: KwContext, jenis: string): string {
  // Versi dibentuk dari isi yang tercetak (nama, jabatan, lembaga, keterangan, nominal) dan
  // versi aset tanda tangan yang dipakai, bukan sekadar ada/tidaknya tanda tangan
  // (review kedua, dokumen.ts:341). Tetap stabil selama masukan itu tidak berubah.
  const ver = (key: string) => (key ? k.assetVer.get(`TTD_${key}`) || "" : "");
  const pejabat = [
    `A${k.akn?.id || ""}:${k.akn?.nama || ""}:${k.akn ? ver(k.akn.id) : ""}`,
    `P${k.pic?.id || ""}:${k.pic?.nama || ""}:${k.pic ? ver(k.pic.id) : ""}`,
    `L${k.assetVer.get(LOGO_KEY) || ""}`,
    `I${k.identitas}`,
    `D${k.kop}`,
    `K${ver(`KEPALA_${k.dapurId}`)}`,
  ];
  let isi: string[];
  if (jenis === "INSENTIF") {
    isi = k.ins
      .map((t) =>
        // Kategori ikut tercetak, jadi ikut versi untuk setiap transaksi (review kelima, dokumen.ts:401).
        [t.id, nilaiLPDH(t), t.no_bukti, t.uraian, t.tanggal, t.kategori, k.insDetail[t.id] || ""].join("~"),
      )
      .concat(pejabat);
  } else {
    isi = k.kw
      .filter((x) => x.jenis === jenis)
      .map((x) => {
        // Sama dengan aturan cadangan saat mencetak: paraf penanda bila ada tanda tangannya,
        // selain itu tanda tangan aslap dapur.
        const paraf =
          x.parafBy && k.assetKeys.has(`TTD_${x.parafBy}`) ? x.parafBy : k.aslap?.id || "";
        const ttdVer = x.pengganti ? `${paraf}:${ver(paraf)}` : ver(`P_${x.penerimaId}`);
        return [
          x.id,
          x.nominal,
          x.pm,
          x.nomor,
          x.nama,
          x.jabatan,
          x.lembaga,
          x.keterangan,
          x.pengganti || "",
          x.parafBy || "",
          ttdVer,
        ].join("~");
      })
      .concat(pejabat, [`S${k.aslap?.id || ""}:${k.aslap?.nama || ""}`]);
  }
  const t = isi.join("|");
  let h1 = 2166136261;
  let h2 = 5381;
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = (Math.imul(h2, 33) + c) >>> 0;
  }
  return ("0000000" + h1.toString(16)).slice(-8) + ("0000000" + h2.toString(16)).slice(-8);
}

function kwitansiPerluList(k: KwContext): string[] {
  return JENIS_KW_FILE.filter((j) => {
    const adaIsi = j === "INSENTIF" ? k.ins.length > 0 : k.kw.some((x) => x.jenis === j);
    return (
      adaIsi &&
      (!k.file[j] ||
        k.file[j].sig !== sigKwitansi(k, j) ||
        k.kw.some((x) => x.jenis === j && !x.nomor))
    );
  });
}

function ruangNomorKw(dapurId: string, tanggal: string) {
  return `fin:kw:${dapurId}:${tanggal.substring(0, 7)}`;
}

type DbKw = Prisma.TransactionClient | typeof prisma;

/**
 * Nomor terakhir satu seri kwitansi bulan ini: nilai tertinggi antara baris yang masih ada
 * dan catatan nomor yang pernah dibagikan. Menghapus baris tidak membuat nomornya dipakai
 * ulang (review kedua, dokumen.ts:762).
 */
async function nomorTerakhir(db: DbKw, dapurId: string, bulan: string, seri: "RELAWAN" | "BASTI") {
  const [live, hwm] = await Promise.all([
    db.finKwitansiHarian.aggregate({
      where:
        seri === "RELAWAN"
          ? { dapurId, jenis: "RELAWAN", tanggal: { startsWith: bulan } }
          : { dapurId, NOT: { jenis: "RELAWAN" }, tanggal: { startsWith: bulan } },
      _max: { seq: true },
    }),
    db.finNomorSeri.findUnique({ where: { kunci: `kw:${dapurId}:${bulan}:${seri}` } }),
  ]);
  return Math.max(live._max.seq || 0, hwm?.terakhir || 0);
}

/** Catat nomor tertinggi yang dibagikan; tidak pernah menurunkannya. Panggil di bawah kunci bulan. */
async function catatNomorTerakhir(
  db: Prisma.TransactionClient,
  dapurId: string,
  bulan: string,
  seri: "RELAWAN" | "BASTI",
  n: number,
) {
  if (!(n > 0)) return;
  const kunci = `kw:${dapurId}:${bulan}:${seri}`;
  await db.$executeRaw`
    INSERT INTO "FinNomorSeri" ("kunci", "terakhir") VALUES (${kunci}, ${n})
    ON CONFLICT ("kunci") DO UPDATE SET "terakhir" = GREATEST("FinNomorSeri"."terakhir", EXCLUDED."terakhir")`;
}

async function lengkapiNomorRelawanDb(dapurId: string, tanggal: string) {
  const dapurs = await listDapurRows();
  const kode = dapurs.find((x) => x.id === dapurId)?.kode || "";
  const bulan = tanggal.substring(0, 7);

  // Baca baris tanpa nomor & nomor terakhir di bawah kunci bulan dapur ini, jadi dua
  // pencetakan bersamaan tidak membagikan nomor yang sama (temuan 37).
  return prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangNomorKw(dapurId, tanggal));
    const tanpa = await db.finKwitansiHarian.findMany({
      where: { dapurId, tanggal, jenis: "RELAWAN", nomor: "" },
      orderBy: { nama: "asc" },
    });
    if (!tanpa.length) return 0;
    let seq = await nomorTerakhir(db, dapurId, bulan, "RELAWAN");
    for (const k of tanpa) {
      seq++;
      await db.finKwitansiHarian.update({
        where: { id: k.id },
        data: { seq, nomor: nomorRelawan(seq, kode, tanggal) },
      });
    }
    await catatNomorTerakhir(db, dapurId, bulan, "RELAWAN", seq);
    return tanpa.length;
  });
}

export async function getKwitansiPerlu(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  const tanggal = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }
  const k = await konteksKwDb(dapurId, tanggal);
  return { ok: true, data: { perlu: bisaIsiLPDH(me) ? kwitansiPerluList(k) : [] } };
}

/** Hapus PDF kwitansi yang ditolak; catat ID-nya di log server bila Drive menolak menghapus. */
async function buangUnggahanKwitansi(fileId: string): Promise<void> {
  const terhapus = await hapusBerkasDriveBuatanSendiri(fileId);
  if (!terhapus) console.error("[simpanKwitansiFile] PDF tertinggal di Drive tanpa arsip:", fileId);
}

export async function simpanKwitansiFile(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const dapurId = lpdhDapur(me, p.dapur);
  const tanggal = String(p.tanggal || "").substring(0, 10);
  const jenis = String(p.jenis || "");
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || !JENIS_KW_FILE.includes(jenis)) {
    return { ok: false, error: "Dapur, tanggal & jenis wajib" };
  }
  const raw = String(p.fileData || "").replace(/^data:[^,]*,/, "");
  if (!raw) return { ok: false, error: "File kwitansi kosong" };
  const bytes = Buffer.from(raw, "base64");
  if (bytes.length > 8 * 1024 * 1024) return { ok: false, error: "File kwitansi terlalu besar" };

  // PDF dibuat di peramban dari data saat dicetak. Bila datanya sudah berubah, arsip lama
  // tidak diganti dengan PDF usang (review kedua, dokumen.ts:436).
  const versiKlien = String(p.versi || "");
  const sigAwal = sigKwitansi(
    await konteksKwDb(dapurId, tanggal, jenis === "INSENTIF" ? undefined : []),
    jenis,
  );
  if (!versiKlien) {
    return {
      ok: false,
      error: "PDF tidak diarsipkan karena ada tanda tangan atau logo yang gagal dimuat dari Drive. Coba buat ulang PDF sebentar lagi.",
    };
  }
  if (versiKlien !== sigAwal) {
    return { ok: false, error: "Data kwitansi berubah sejak PDF dibuat. Muat ulang lalu buat ulang PDF." };
  }

  const dapurs = await listDapurRows();
  const kode = dapurs.find((x) => x.id === dapurId)?.kode || dapurId;
  const uploaded = await uploadToGoogleDrive({
    buffer: bytes,
    fileName: `KWITANSI_${jenis}_${kode}_${tanggal}.pdf`,
    mimeType: "application/pdf",
    shareAnyone: berkasKeuanganPublik(),
  });

  // Unggahan tetap di luar transaksi; pemeriksaan versi dan penulisan arsip dilakukan
  // bersama di bawah kunci yang juga dipakai saat kwitansi diterbitkan, jadi unggahan lama
  // tidak bisa menimpa arsip yang lebih baru (review ketiga, dokumen.ts:516).
  const now = nowTimestamp();
  const diterima = await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangNomorKw(dapurId, tanggal));
    const k = await konteksKwDb(dapurId, tanggal, jenis === "INSENTIF" ? undefined : [], db);
    const sig = sigKwitansi(k, jenis);
    if (sig !== sigAwal) return false;
    await db.finKwitansiFile.upsert({
      where: { dapurId_tanggal_jenis: { dapurId, tanggal, jenis } },
      update: { url: uploaded.url, fileId: uploaded.id, updatedAt: now, updatedBy: me.id, sig },
      create: { dapurId, tanggal, jenis, url: uploaded.url, fileId: uploaded.id, updatedAt: now, updatedBy: me.id, sig },
    });
    return true;
  }).catch(async (e) => {
    await buangUnggahanKwitansi(uploaded.id);
    throw e;
  });
  if (!diterima) {
    await buangUnggahanKwitansi(uploaded.id);
    return { ok: false, error: "Data kwitansi berubah saat PDF diunggah. Muat ulang lalu buat ulang PDF." };
  }
  await logFinActivity(me.id, "simpanKwitansiFile", `${dapurId} ${tanggal} ${jenis}`);
  return { ok: true, data: { url: uploaded.url } };
}

/**
 * Tanda tangan atau logo yang tercatat (punya baris aset) tetapi gambarnya gagal dibaca dari
 * Drive. PDF tanpa gambar itu tidak boleh diarsipkan dengan versi PDF bertanda tangan
 * (review kelima, dokumen.ts:606).
 */
function asetGagalDimuat(
  keys: string[],
  gambar: Record<string, string | null>,
  assetVer: Map<string, string>,
): boolean {
  return keys.some((key) => assetVer.has(key) && !gambar[key]);
}

/**
 * Aset yang ikut membentuk versi satu jenis kwitansi (lihat sigKwitansi). Gagal memuat
 * tanda tangan penerima Relawan tidak boleh mengosongkan versi Kader atau Insentif
 * (review keenam, dokumen.ts:724).
 */
function kunciAsetJenis(k: KwContext, jenis: string): string[] {
  const keys = [LOGO_KEY, `TTD_KEPALA_${k.dapurId}`];
  if (k.akn) keys.push(`TTD_${k.akn.id}`);
  if (k.pic) keys.push(`TTD_${k.pic.id}`);
  if (jenis === "INSENTIF") return keys;
  for (const x of k.kw) {
    if (x.jenis !== jenis) continue;
    if (x.pengganti) {
      // Penanda paraf yang tercatat dipakai; selain itu tanda tangan aslap dapur.
      if (x.parafBy && k.assetKeys.has(`TTD_${x.parafBy}`)) keys.push(`TTD_${x.parafBy}`);
      else if (k.aslap) keys.push(`TTD_${k.aslap.id}`);
    } else {
      keys.push(`TTD_P_${x.penerimaId}`);
    }
  }
  return keys;
}

/** Versi per jenis; dikosongkan untuk jenis yang asetnya tercatat tetapi gagal dimuat. */
function versiPerJenis(
  k: KwContext,
  jenisList: string[],
  gambar: Record<string, string | null>,
): Record<string, string> {
  return Object.fromEntries(
    jenisList.map((j) => {
      // Hanya aset yang memang diambil untuk respons ini yang dinilai.
      const keys = kunciAsetJenis(k, j).filter((key) => key in gambar);
      return [j, asetGagalDimuat(keys, gambar, k.assetVer) ? "" : sigKwitansi(k, j)];
    }),
  );
}

export async function getKwitansiCetak(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaIsiLPDH(me)) return { ok: false, error: "Hanya PIC, akuntan, atau admin" };
  const dapurId = lpdhDapur(me, p.dapur);
  const tanggal = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }
  let jenisFilter: string[] | null = null;
  if (typeof p.jenis === "string" && p.jenis) jenisFilter = p.jenis.split(",");
  else if (Array.isArray(p.jenis)) jenisFilter = p.jenis.map(String);
  const mau = (j: string) => !jenisFilter || jenisFilter.includes(j);

  if (mau("RELAWAN")) await lengkapiNomorRelawanDb(dapurId, tanggal);

  // Versi dibaca lebih dulu, gambar sesudahnya: bila logo atau tanda tangan berganti di
  // antaranya, versinya lebih tua dari gambarnya sehingga arsip ditolak, bukan sebaliknya
  // (review ketiga, dokumen.ts:1014).
  const k = await konteksKwDb(dapurId, tanggal, mau("INSENTIF") ? undefined : []);
  const [ident, dapurs, logo] = await Promise.all([
    prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
    listDapurRows(),
    getAssetDataUrl(LOGO_KEY),
  ]);

  const urut: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 1, KADER: 2 };
  const kwPilih = k.kw
    .filter((x) => mau(x.jenis))
    .sort((a, b) => (urut[a.jenis] - urut[b.jenis]) || a.seq - b.seq || a.nama.localeCompare(b.nama));

  const ttdKeys = kwPilih.map((x) => `TTD_P_${x.penerimaId}`);
  kwPilih.forEach((x) => {
    if (x.pengganti && x.parafBy) ttdKeys.push(`TTD_${x.parafBy}`);
  });
  if (k.aslap) ttdKeys.push(`TTD_${k.aslap.id}`);
  ttdKeys.push(`TTD_KEPALA_${dapurId}`);
  if (k.akn) ttdKeys.push(`TTD_${k.akn.id}`);
  if (k.pic) ttdKeys.push(`TTD_${k.pic.id}`);

  const ttdMap = await getAssetBatch(ttdKeys);
  const rows = kwPilih.map((x) => {
    const isSub = !!x.pengganti;
    const namaCetak = isSub ? `${x.pengganti} (pengganti ${x.nama})` : x.nama;
    const ttdPilih = isSub
      ? ttdMap[`TTD_${x.parafBy}`] || (k.aslap ? ttdMap[`TTD_${k.aslap.id}`] : null) || null
      : ttdMap[`TTD_P_${x.penerimaId}`] || null;
    return {
      penerima_id: x.penerimaId,
      jenis: x.jenis,
      nomor: x.nomor,
      nama: namaCetak,
      nama_asli: x.nama,
      pengganti: x.pengganti || "",
      paraf_aslap: isSub,
      jabatan: x.jabatan,
      lembaga: x.lembaga,
      pm: x.pm,
      nominal: x.nominal,
      keterangan: x.keterangan,
      ttd: ttdPilih,
    };
  });

  let insentif: Record<string, unknown>[] = [];
  if (mau("INSENTIF") && k.ins.length) {
    const itemIds = k.ins.map((t) => t.pengajuan_item_id).filter(Boolean);
    const itemRows = itemIds.length
      ? await prisma.finPengajuanItem.findMany({ where: { id: { in: itemIds } } })
      : [];
    const headIds = [...new Set(itemRows.map((i) => i.pengajuanId))];
    const headRows = headIds.length
      ? await prisma.finPengajuan.findMany({ where: { id: { in: headIds } } })
      : [];
    const itemsMap = Object.fromEntries(itemRows.map((i) => [i.id, i]));
    const headsMap = Object.fromEntries(headRows.map((h) => [h.id, h]));

    insentif = k.ins.map((t) => {
      const it = itemsMap[t.pengajuan_item_id];
      return {
        id: t.id,
        tanggal: t.tanggal,
        no_bukti: t.no_bukti,
        nominal: nilaiLPDH(t),
        uraian: t.uraian,
        kategori: t.kategori,
        penerima: it?.penerimaNama || "",
        bank: it?.bank || "",
        no_rek: it?.noRek || "",
        ref: it && headsMap[it.pengajuanId] ? `${headsMap[it.pengajuanId].nomor} #${it.urut}` : "",
      };
    });
  }

  const dapurRow = dapurs.find((d) => d.id === dapurId);
  // Versi tiap jenis dikirim balik saat PDF disimpan; arsip hanya diterima bila masih sama.
  // Bila ada tanda tangan atau logo tercatat yang gagal dibaca, versi dikosongkan: PDF tetap
  // bisa dicetak, tetapi tidak diarsipkan sebagai PDF terkini (review kelima, dokumen.ts:606).
  const versi = versiPerJenis(k, JENIS_KW_FILE.filter(mau), { ...ttdMap, [LOGO_KEY]: logo });
  return {
    ok: true,
    data: {
      versi,
      tanggal,
      dapur: {
        id: dapurId,
        nama: dapurRow?.nama || dapurId,
        kode: dapurRow?.kode || "",
        alamat: dapurRow?.alamat || "",
        telepon: dapurRow?.telepon || "",
        email: dapurRow?.email || "",
      },
      logo,
      akuntan: { nama: k.akn?.nama || "", ttd: k.akn ? ttdMap[`TTD_${k.akn.id}`] || null : null },
      kepala: {
        nama: ident?.kepalaNama || "",
        nip: ident?.kepalaNip || "",
        ttd: ttdMap[`TTD_KEPALA_${dapurId}`] || null,
      },
      rows,
      insentif,
      pengawas: {
        nama: ident?.pengawasNama || k.akn?.nama || "",
        ttd: k.akn ? ttdMap[`TTD_${k.akn.id}`] || null : null,
      },
      pic: { nama: k.pic?.nama || "", ttd: k.pic ? ttdMap[`TTD_${k.pic.id}`] || null : null },
      perlu: kwitansiPerluList(k),
    },
  };
}

async function anggaranKwitansiTanggalDb(dapurId: string, tanggal: string, txHari: TxDto[]) {
  const tercatat = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  const diajukan = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  for (const t of txHari) {
    if (t.tanggal !== tanggal) continue;
    if (isHonorRelawan(t)) tercatat.RELAWAN += nilaiLPDH(t);
    else if (t.jenis === "Operasional" && t.kategori === "Insentif Guru/PIC Sekolah") {
      tercatat.PIC_SEKOLAH += nilaiLPDH(t);
    } else if (t.jenis === "Operasional" && t.kategori === "Insentif Kader Posyandu") {
      tercatat.KADER += nilaiLPDH(t);
    }
  }
  const heads = await prisma.finPengajuan.findMany({
    where: { dapurId, tanggal },
    select: { id: true },
  });
  if (heads.length) {
    const items = await prisma.finPengajuanItem.findMany({
      where: {
        pengajuanId: { in: heads.map((h) => h.id) },
        status: { in: ["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI"] },
      },
    });
    for (const it of items) {
      if (it.jenis === "Operasional" && /^gaji\/honor relawan/i.test(it.kategori)) {
        diajukan.RELAWAN += it.nominal;
      } else if (it.jenis === "Operasional" && it.kategori === "Insentif Guru/PIC Sekolah") {
        diajukan.PIC_SEKOLAH += it.nominal;
      } else if (it.jenis === "Operasional" && it.kategori === "Insentif Kader Posyandu") {
        diajukan.KADER += it.nominal;
      }
    }
  }
  return {
    tercatat,
    diajukan,
    anggaran: {
      RELAWAN: tercatat.RELAWAN + diajukan.RELAWAN,
      PIC_SEKOLAH: tercatat.PIC_SEKOLAH + diajukan.PIC_SEKOLAH,
      KADER: tercatat.KADER + diajukan.KADER,
    },
  };
}

export async function getKwitansiHarian(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  const tanggal = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }

  const [terbit, txRaw, dpRows, assetKeys, kwFiles] = await Promise.all([
    prisma.finKwitansiHarian.findMany({ where: { dapurId, tanggal } }),
    prisma.finTransaksi.findMany({ where: { dapurId, tanggal } }),
    prisma.finDataPenerima.findMany({ where: { dapurId }, orderBy: [{ jenis: "asc" }, { nama: "asc" }] }),
    getExistingAssetKeys("TTD_"),
    prisma.finKwitansiFile.findMany({ where: { dapurId, tanggal } }),
  ]);

  const txHari = txRaw.map(mapTx);
  const byP = Object.fromEntries(terbit.map((k) => [k.penerimaId, k]));

  // Cek kehadiran dari RelawanBayar jika ada transaksi honor pada tanggal tersebut
  let hadir: Record<string, number> | null = null;
  const honorTxIds = txHari.filter(isHonorRelawan).map((t) => t.id);
  if (honorTxIds.length) {
    const rbRows = await prisma.finRelawanBayar.findMany({
      where: { transaksiId: { in: honorTxIds } },
    });
    if (rbRows.length) {
      hadir = {};
      for (const rb of rbRows) {
        const list = bacaJson<{ nama?: string; hadir?: boolean }[]>(rb.dataJson) || [];
        list.forEach((r) => {
          if (r.hadir !== false && r.nama) hadir![r.nama.toLowerCase()] = 1;
        });
      }
    }
  }

  const isAslap = me.role === "aslap";
  const totalPilih: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  const rows = dpRows
    .filter((x) => x.aktif || byP[x.id])
    .map((x) => {
      const k = byP[x.id];
      const nom = k ? k.nominal : x.nominal;
      const pilih = k
        ? true
        : terbit.length
        ? false
        : x.jenis === "RELAWAN" && hadir
        ? !!hadir[x.nama.toLowerCase()]
        : true;
      if (pilih && totalPilih[x.jenis] !== undefined) totalPilih[x.jenis] += nom;
      return {
        penerima_id: x.id,
        jenis: x.jenis,
        nama: x.nama,
        jabatan: x.jabatan,
        lembaga: x.lembaga,
        ada_ttd: assetKeys.has(`TTD_P_${x.id}`),
        pm: k ? k.pm : x.pm,
        nominal: isAslap ? null : nom,
        keterangan: k ? k.keterangan : "",
        nomor: k ? k.nomor : "",
        terbit: !!k,
        pengganti: k ? k.pengganti || "" : "",
        pilih,
      };
    });

  const ang = await anggaranKwitansiTanggalDb(dapurId, tanggal, txHari);
  const fileMap: Record<string, string> = {};
  // Aslap tidak boleh menerima tautan arsip PDF (berisi nominal per orang);
  // UI memang tidak menampilkannya untuk aslap, jadi jangan dikirim sama sekali.
  if (!isAslap) {
    for (const f of kwFiles) if (/^https:\/\//.test(f.url)) fileMap[f.jenis] = f.url;
  }

  return {
    ok: true,
    data: {
      rows,
      sudahTerbit: terbit.length,
      dariHonor: !!hadir,
      bisaUbah: bisaCatatLapangan(me),
      sembunyiNominal: isAslap,
      totalPilih,
      tercatat: ang.tercatat,
      diajukan: ang.diajukan,
      anggaran: ang.anggaran,
      adaParafAslap: assetKeys.has(`TTD_${me.id}`),
      file: fileMap,
    },
  };
}

export async function terbitkanKwitansi(me: FinActor, p: FinParams): Promise<FinResult> {
  if (!bisaCatatLapangan(me)) {
    return { ok: false, error: "Hanya PIC, aslap, akuntan, atau admin" };
  }
  const dapurId = lpdhDapur(me, p.dapur);
  const tanggal = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }
  const a = bacaJson<Record<string, unknown>[]>(p.rows);
  if (!Array.isArray(a) || !a.length) return { ok: false, error: "Pilih minimal satu penerima" };
  if (a.length > 300) return { ok: false, error: "Maksimal 300 kwitansi per hari" };

  const isAslap = me.role === "aslap";
  const simpanSaja = isAslap || p.simpan_saja === true || p.simpan_saja === "true";

  const dpRows = await prisma.finDataPenerima.findMany({ where: { dapurId } });
  const dp = Object.fromEntries(dpRows.map((x) => [x.id, x]));

  const masuk: {
    pn: (typeof dpRows)[0];
    nominal: number;
    pm: number;
    keterangan: string;
    pengganti: string;
  }[] = [];
  const dipakai = new Set<string>();

  for (const x of a) {
    const pn = dp[String(x?.penerima_id || "")];
    if (!pn) return { ok: false, error: "Penerima tidak ditemukan di Data Penerima dapur ini" };
    if (dipakai.has(pn.id)) {
      return { ok: false, error: `${pn.nama} tercantum dua kali — 1 orang 1 kwitansi per hari` };
    }
    dipakai.add(pn.id);
    const nominal = isAslap ? Math.round(pn.nominal || 0) : Math.round(Number(x.nominal) || 0);
    if (!(nominal > 0)) return { ok: false, error: `Nominal ${pn.nama} wajib > 0` };
    const pengganti = String(x.pengganti || "").replace(/\s+/g, " ").trim().substring(0, 80);
    masuk.push({
      pn,
      nominal,
      pm: Math.max(0, Math.round(Number(x.pm) || 0)),
      keterangan: String(x.keterangan || "").trim().substring(0, 120),
      pengganti,
    });
  }

  const bulan = tanggal.substring(0, 7);
  const [dapurs, akn, aslap, ident] = await Promise.all([
    listDapurRows(),
    findActiveDapurUser(dapurId, "akuntan"),
    findActiveDapurUser(dapurId, "aslap"),
    prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
  ]);

  const dapurRow = dapurs.find((d) => d.id === dapurId);
  const kode = dapurRow?.kode || "";
  const aslapId = aslap?.id || "";

  const urut: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 1, KADER: 2 };
  masuk.sort((x, y) => urut[x.pn.jenis] - urut[y.pn.jenis] || x.pn.nama.localeCompare(y.pn.nama));

  const now = nowTimestamp();
  type HasilKw = {
    penerima_id: string;
    jenis: string;
    nomor: string;
    nama: string;
    nama_asli: string;
    pengganti: string;
    paraf_aslap: boolean;
    paraf_by: string;
    jabatan: string;
    lembaga: string;
    pm: number;
    nominal: number | null;
    keterangan: string;
    ttd: string | null;
  };
  let hasil: HasilKw[] = [];
  const totalJenis: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };

  // Kwitansi hari ini, nomor terakhir, dan penulisan dibaca-ditulis di bawah satu kunci
  // nomor bulan dapur ini, jadi satu penerima tidak bisa mendapat dua kwitansi sehari dan
  // nominal yang baru diubah akuntan tidak ditimpa simpanan aslap (review ketiga,
  // dokumen.ts:842 dan 907).
  let kTerbit: KwContext | null = null;
  await prisma.$transaction(async (db) => {
    await kunciRuangNomor(db, ruangNomorKw(dapurId, tanggal));
    const [hariIni, seqRlAwal, seqBastiAwal] = await Promise.all([
      db.finKwitansiHarian.findMany({ where: { dapurId, tanggal } }),
      nomorTerakhir(db, dapurId, bulan, "RELAWAN"),
      nomorTerakhir(db, dapurId, bulan, "BASTI"),
    ]);
    let seqRl = seqRlAwal;
    let seqBasti = seqBastiAwal;
    const toCreate: Prisma.FinKwitansiHarianCreateManyInput[] = [];

    hasil = [];
    for (const m of masuk) {
      const ada = hariIni.find((k) => k.penerimaId === m.pn.id);
      // Aslap tidak mengubah nominal kwitansi yang sudah ada.
      const nomFinal = isAslap && ada && ada.nominal > 0 ? ada.nominal : m.nominal;
      if (totalJenis[m.pn.jenis] !== undefined) totalJenis[m.pn.jenis] += nomFinal;

      let nomor = ada?.nomor || "";
      let sq = ada?.seq || 0;
      if (!nomor) {
        if (m.pn.jenis === "RELAWAN") {
          seqRl++;
          sq = seqRl;
          nomor = nomorRelawan(sq, kode, tanggal);
        } else {
          seqBasti++;
          sq = seqBasti;
          nomor = nomorBasti(sq, kode, tanggal);
        }
      }
      const parafBy = m.pengganti ? (isAslap ? me.id : ada?.parafBy || aslapId || me.id) : "";

      if (ada) {
        await db.finKwitansiHarian.update({
          where: { id: ada.id },
          data: {
            nomor,
            seq: sq,
            nama: m.pn.nama,
            jabatan: m.pn.jabatan,
            lembaga: m.pn.lembaga,
            pm: m.pm,
            ...(isAslap && ada.nominal > 0 ? {} : { nominal: nomFinal }),
            keterangan: m.keterangan,
            updatedAt: now,
            updatedBy: me.id,
            pengganti: m.pengganti,
            parafBy,
          },
        });
      } else {
        toCreate.push({
          id: idUnik("KW"),
          dapurId,
          tanggal,
          penerimaId: m.pn.id,
          jenis: m.pn.jenis,
          nomor,
          seq: sq,
          nama: m.pn.nama,
          jabatan: m.pn.jabatan,
          lembaga: m.pn.lembaga,
          pm: m.pm,
          nominal: nomFinal,
          keterangan: m.keterangan,
          updatedAt: now,
          updatedBy: me.id,
          pengganti: m.pengganti,
          parafBy,
        });
      }

      const isSub = !!m.pengganti;
      hasil.push({
        penerima_id: m.pn.id,
        jenis: m.pn.jenis,
        nomor,
        nama: isSub ? `${m.pengganti} (pengganti ${m.pn.nama})` : m.pn.nama,
        nama_asli: m.pn.nama,
        pengganti: m.pengganti,
        paraf_aslap: isSub,
        paraf_by: parafBy,
        jabatan: m.pn.jabatan,
        lembaga: m.pn.lembaga,
        pm: m.pm,
        nominal: isAslap ? null : nomFinal,
        keterangan: m.keterangan,
        ttd: null,
      });
    }

    await catatNomorTerakhir(db, dapurId, bulan, "RELAWAN", seqRl);
    await catatNomorTerakhir(db, dapurId, bulan, "BASTI", seqBasti);
    if (toCreate.length) await db.finKwitansiHarian.createMany({ data: toCreate });
    const toDeleteIds = hariIni.filter((k) => !dipakai.has(k.penerimaId)).map((k) => k.id);
    if (toDeleteIds.length) {
      await db.finKwitansiHarian.deleteMany({ where: { id: { in: toDeleteIds } } });
    }
    // Jenis yang tidak lagi punya kwitansi hari ini tidak boleh menyisakan tautan arsip lama
    // (review ketiga, dokumen.ts:980).
    const jenisTersisa = new Set(
      (await db.finKwitansiHarian.findMany({ where: { dapurId, tanggal }, select: { jenis: true } })).map(
        (x) => x.jenis,
      ),
    );
    const jenisKosong = JENIS_KW_FILE.filter((j) => j !== "INSENTIF" && !jenisTersisa.has(j));
    if (jenisKosong.length) {
      await db.finKwitansiFile.deleteMany({ where: { dapurId, tanggal, jenis: { in: jenisKosong } } });
    }
    // Versi dibentuk dari isi yang baru ditulis, masih di bawah kunci, supaya baris kwitansi
    // di respons dan versinya berasal dari keadaan yang sama (review kelima, dokumen.ts:1085).
    if (!simpanSaja) kTerbit = await konteksKwDb(dapurId, tanggal, [], db);
  });

  await logFinActivity(
    me.id,
    "terbitkanKwitansi",
    `${dapurId} ${tanggal} (${hasil.length}${simpanSaja ? ", simpan saja" : ""})`
  );

  if (simpanSaja) {
    const txHari = (await prisma.finTransaksi.findMany({ where: { dapurId, tanggal } })).map(mapTx);
    const ang = await anggaranKwitansiTanggalDb(dapurId, tanggal, txHari);
    return {
      ok: true,
      data: {
        sudahTerbit: hasil.length,
        totalPilih: totalJenis,
        tercatat: ang.tercatat,
        diajukan: ang.diajukan,
        anggaran: ang.anggaran,
      },
    };
  }

  // Versi dibaca sebelum gambar diambil, supaya respons tidak memasangkan gambar lama
  // dengan versi baru (review ketiga, dokumen.ts:1014).
  const kt = kTerbit as KwContext | null;
  if (!kt) throw new Error("Konteks kwitansi tidak terbentuk");
  const ttdKeys = hasil
    .map((h) => `TTD_P_${h.penerima_id}`)
    .concat(hasil.filter((h) => h.paraf_by).map((h) => `TTD_${h.paraf_by}`))
    .concat([`TTD_KEPALA_${dapurId}`, akn ? `TTD_${akn.id}` : "", aslapId ? `TTD_${aslapId}` : ""])
    .filter(Boolean);
  const [ttdMap, logo] = await Promise.all([getAssetBatch(ttdKeys), getAssetDataUrl(LOGO_KEY)]);
  // Tanda tangan tercatat yang gagal dibaca: PDF boleh dicetak, tetapi tidak diarsipkan
  // sebagai PDF terkini (review kelima, dokumen.ts:606).
  const versi = versiPerJenis(
    kt,
    JENIS_KW_FILE.filter((j) => j !== "INSENTIF"),
    { ...ttdMap, [LOGO_KEY]: logo },
  );
  const rows = hasil.map(({ paraf_by, ...h }) => ({
    ...h,
    ttd: h.pengganti
      ? ttdMap[`TTD_${paraf_by}`] || (aslapId ? ttdMap[`TTD_${aslapId}`] : null) || null
      : ttdMap[`TTD_P_${h.penerima_id}`] || null,
  }));
  return {
    ok: true,
    data: {
      versi,
      tanggal,
      dapur: {
        id: dapurId,
        nama: dapurRow?.nama || dapurId,
        kode: dapurRow?.kode || "",
        alamat: dapurRow?.alamat || "",
        telepon: dapurRow?.telepon || "",
        email: dapurRow?.email || "",
      },
      logo,
      akuntan: { nama: akn?.nama || "", ttd: akn ? ttdMap[`TTD_${akn.id}`] || null : null },
      kepala: {
        nama: ident?.kepalaNama || "",
        nip: ident?.kepalaNip || "",
        ttd: ttdMap[`TTD_KEPALA_${dapurId}`] || null,
      },
      rows,
    },
  };
}

// ── Tugas Harian PIC / Alur Akuntan / Aslap ───────────────────

export async function getTugasHarian(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = lpdhDapur(me, p.dapur);
  const tgl = String(p.tanggal || todayStr()).substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tgl)) {
    return { ok: false, error: "Pilih dapur & tanggal" };
  }

  const [allItems, headHari, harianRow, txRaw, dpRows, identRow] = await Promise.all([
    prisma.finPengajuanItem.findMany({ where: { dapurId } }),
    prisma.finPengajuan.findMany({ where: { dapurId, tanggal: tgl }, select: { id: true } }),
    prisma.finLPDHHarian.findUnique({ where: { dapurId_tanggal: { dapurId, tanggal: tgl } } }),
    prisma.finTransaksi.findMany({ where: { dapurId, tanggal: tgl } }),
    prisma.finDataPenerima.findMany({ where: { dapurId } }),
    prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
  ]);

  const tx = txRaw.map(mapTx);
  const k = await konteksKwDb(dapurId, tgl, tx);
  const headHariIds = new Set(headHari.map((h) => h.id));

  const menungguSemua = allItems.filter((i) => i.status === "DIAJUKAN");
  const menunggu = menungguSemua.filter((i) => headHariIds.has(i.pengajuanId));
  const lainHari = menungguSemua.length - menunggu.length;

  const hd = bacaJson<{
    pm?: { distribusi?: number }[];
    sekolah?: { dikirim?: boolean; besar?: number; kecil?: number }[];
    produksi?: { total?: number };
    syarat?: Record<string, string>;
  }>(harianRow?.dataJson);

  const porsi = hd ? (hd.pm || []).reduce((a, x) => a + (Number(x.distribusi) || 0), 0) : 0;
  const porsiDikirim = hd
    ? (hd.sekolah || []).length
      ? (hd.sekolah || [])
          .filter((s) => s.dikirim !== false)
          .reduce((a, s) => a + (Number(s.besar) || 0) + (Number(s.kecil) || 0), 0)
      : porsi
    : 0;
  const porsiDiproduksi = hd ? Number(hd.produksi?.total) || porsiDikirim : 0;
  const nSekolah = hd?.sekolah ? hd.sekolah.length : 0;
  const nSekolahDikirim = hd?.sekolah
    ? hd.sekolah.filter((s) => s.dikirim !== false).length
    : 0;

  const aktif: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  const tanpaTtd: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  for (const x of dpRows) {
    if (!x.aktif || aktif[x.jenis] === undefined) continue;
    aktif[x.jenis]++;
    if (!k.assetKeys.has(`TTD_P_${x.id}`)) tanpaTtd[x.jenis]++;
  }

  const terbit: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  const nilai: Record<string, number> = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  const pengganti: { nama: string; pengganti: string; jenis: string }[] = [];
  for (const x of k.kw) {
    if (terbit[x.jenis] !== undefined) {
      terbit[x.jenis]++;
      nilai[x.jenis] += x.nominal;
    }
    if (x.pengganti) pengganti.push({ nama: x.nama, pengganti: x.pengganti, jenis: x.jenis });
  }

  const tercatat = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  const diajukan = { RELAWAN: 0, PIC_SEKOLAH: 0, KADER: 0 };
  for (const t of tx) {
    if (isHonorRelawan(t)) tercatat.RELAWAN += nilaiLPDH(t);
    else if (t.jenis === "Operasional" && t.kategori === "Insentif Guru/PIC Sekolah") {
      tercatat.PIC_SEKOLAH += nilaiLPDH(t);
    } else if (t.jenis === "Operasional" && t.kategori === "Insentif Kader Posyandu") {
      tercatat.KADER += nilaiLPDH(t);
    }
  }

  let pjHariTotal = 0;
  let pjHariMenunggu = 0;
  let pjHariBackdate = 0;
  let pjHariSetuju = 0;
  for (const it of allItems) {
    if (!headHariIds.has(it.pengajuanId)) continue;
    pjHariTotal++;
    if (it.status === "DIAJUKAN") pjHariMenunggu++;
    else if (it.status === "MENUNGGU_ADMIN") pjHariBackdate++;
    else if (it.status === "DISETUJUI" || it.status === "TEREALISASI") pjHariSetuju++;
    if (!["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI", "DISETUJUI"].includes(it.status)) continue;
    if (it.jenis === "Operasional" && /^gaji\/honor relawan/i.test(it.kategori)) {
      diajukan.RELAWAN += it.nominal;
    } else if (it.jenis === "Operasional" && it.kategori === "Insentif Guru/PIC Sekolah") {
      diajukan.PIC_SEKOLAH += it.nominal;
    } else if (it.jenis === "Operasional" && it.kategori === "Insentif Kader Posyandu") {
      diajukan.KADER += it.nominal;
    }
  }

  return {
    ok: true,
    data: {
      tanggal: tgl,
      persetujuan: {
        baris: menunggu.length,
        nominal: menunggu.reduce((a, i) => a + i.nominal + (i.biayaAdmin || 0), 0),
        tanggal: menunggu.length ? [tgl] : [],
        lainHari,
        hariIni: {
          total: pjHariTotal,
          menunggu: pjHariMenunggu,
          backdate: pjHariBackdate,
          setuju: pjHariSetuju,
        },
      },
      porsi: {
        ada: !!hd,
        sekolah: nSekolah,
        dikirimSekolah: nSekolahDikirim,
        total: porsi,
        dikirim: porsiDikirim,
        diproduksi: porsiDiproduksi,
        syarat: !!(hd?.syarat && LPDH_SYARAT.every((s2) => hd.syarat![s2])),
      },
      penerima: { aktif, tanpaTtd },
      kwitansi: {
        terbit,
        nilai,
        honor: tercatat.RELAWAN,
        tercatat,
        diajukan,
        anggaran: {
          RELAWAN: tercatat.RELAWAN + diajukan.RELAWAN,
          PIC_SEKOLAH: tercatat.PIC_SEKOLAH + diajukan.PIC_SEKOLAH,
          KADER: tercatat.KADER + diajukan.KADER,
        },
        pengganti,
      },
      ttd: {
        kepala: k.ttdKepala,
        pic: k.ttdPic,
        akuntan: k.ttdAkn,
        namaKepala: identRow?.kepalaNama || "",
      },
      lpdh: {
        transaksi: tx.length,
        kwitansiPerlu: bisaIsiLPDH(me) ? kwitansiPerluList(k) : [],
      },
      bisaSetuju: me.role === "pic" || me.role === "admin",
    },
  };
}

// ── Berita Acara & Penandatangan ──────────────────────────────

function baCanAccess(me: FinActor, dapurId: string): boolean {
  if (me.role === "akuntan" || me.role === "pic") return me.dapur === dapurId;
  return me.role === "admin" || me.role === "yayasan" || me.role === "asisten";
}

export async function getBADaftar(me: FinActor, p: FinParams): Promise<FinResult> {
  const mode = String(p.mode || "");
  if (mode === "periode" && !p.periode_id) return { ok: false, error: "Pilih periode" };

  const allPer = await readAllPeriodeDb();
  const perMap = Object.fromEntries(allPer.map((r) => [r.id, r]));

  const where: Record<string, unknown> = {};
  if (me.role === "akuntan" || me.role === "pic" || me.role === "aslap") where.dapurId = me.dapur;
  else if (p.scope && p.scope !== "ALL") where.dapurId = String(p.scope);
  if (p.periode_id) where.periodeId = String(p.periode_id);
  if (mode === "hari") {
    where.tanggal = /^\d{4}-\d{2}-\d{2}$/.test(String(p.tanggal || ""))
      ? String(p.tanggal)
      : todayStr();
  } else if (mode === "aktif") {
    const aktifIds = allPer.filter((r) => r.status === "AKTIF").map((r) => r.id);
    where.periodeId = { in: aktifIds };
  }

  const heads = (await prisma.finPengajuan.findMany({ where })).filter((h) =>
    baCanAccess(me, h.dapurId)
  );
  const headIds = heads.map((h) => h.id);
  const items = headIds.length
    ? await prisma.finPengajuanItem.findMany({
        where: { pengajuanId: { in: headIds } },
        select: { pengajuanId: true, status: true, nominal: true },
      })
    : [];

  const itemsBy: Record<string, typeof items> = {};
  for (const i of items) {
    (itemsBy[i.pengajuanId] = itemsBy[i.pengajuanId] || []).push(i);
  }

  const groups: Record<
    string,
    {
      dapur: string;
      tanggal: string;
      nomor: string;
      periode_id: string;
      periode_no: number | string;
      periode_status: string;
      periode_mulai: string;
      periode_akhir: string;
      pengajuan: number;
      menunggu: number;
      disetujui: number;
      total: number;
    }
  > = {};

  for (const h of heads) {
    const k = `${h.dapurId}|${h.tanggal}`;
    const per = perMap[h.periodeId];
    if (!groups[k]) {
      groups[k] = {
        dapur: h.dapurId,
        tanggal: h.tanggal,
        nomor: h.nomor,
        periode_id: h.periodeId,
        periode_no: per?.periode_no ?? "",
        periode_status: per?.status ?? "",
        periode_mulai: per?.tanggal_mulai ?? "",
        periode_akhir: per?.tanggal_akhir ?? "",
        pengajuan: 0,
        menunggu: 0,
        disetujui: 0,
        total: 0,
      };
    }
    const g = groups[k];
    g.pengajuan++;
    for (const i of itemsBy[h.id] || []) {
      if (["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI"].includes(i.status)) g.menunggu++;
      if (i.status === "DISETUJUI" || i.status === "TEREALISASI") {
        g.disetujui++;
        g.total += i.nominal;
      }
    }
  }

  const out = Object.values(groups).sort((a, b) =>
    a.tanggal !== b.tanggal ? (a.tanggal < b.tanggal ? 1 : -1) : a.dapur.localeCompare(b.dapur)
  );
  return { ok: true, data: out };
}

export async function getPenandatangan(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = String(p.dapur || "");
  if (!dapurId) return { ok: false, error: "Dapur wajib" };
  if (!baCanAccess(me, dapurId)) return { ok: false, error: "Tidak berwenang" };

  const [ak, ident] = await Promise.all([
    findActiveDapurUser(dapurId, "akuntan"),
    prisma.finIdentitasLPDH.findUnique({ where: { dapurId } }),
  ]);
  const ttd = await getAssetBatch([
    ak ? `TTD_${ak.id}` : "",
    `TTD_WAKIL_${dapurId}`,
    `TTD_KEPALA_${dapurId}`,
  ]);

  return {
    ok: true,
    data: {
      akuntan: ak?.nama || ident?.pengawasNama || "",
      wakil: ident?.wakilNama || "",
      kepala: ident?.kepalaNama || "",
      ttd: {
        akuntan: ak ? ttd[`TTD_${ak.id}`] || null : null,
        wakil: ttd[`TTD_WAKIL_${dapurId}`] || null,
        kepala: ttd[`TTD_KEPALA_${dapurId}`] || null,
      },
    },
  };
}

export async function getBeritaAcara(me: FinActor, p: FinParams): Promise<FinResult> {
  const dapurId = String(p.dapur || me.dapur || "");
  const tanggal = String(p.tanggal || "").substring(0, 10);
  if (!dapurId || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    return { ok: false, error: "Dapur & tanggal wajib" };
  }
  if (!baCanAccess(me, dapurId)) {
    return { ok: false, error: "Tidak berwenang mencetak Berita Acara dapur ini" };
  }

  const heads = await prisma.finPengajuan.findMany({
    where: { dapurId, tanggal },
    orderBy: { seq: "asc" },
  });
  if (!heads.length) return { ok: false, error: `Tidak ada pengajuan pada tanggal ${tanggal}` };

  const headIds = heads.map((h) => h.id);
  const allRaw = await prisma.finPengajuanItem.findMany({
    where: { pengajuanId: { in: headIds } },
  });
  const all = allRaw.map(mapPengajuanItem);

  const menunggu = all.filter((i) =>
    ["MENUNGGU_ADMIN", "DIAJUKAN", "REVISI"].includes(i.status)
  );
  if (menunggu.length) {
    return {
      ok: false,
      error: `Masih ada ${menunggu.length} baris menunggu keputusan / revisi. Berita Acara bisa dicetak setelah semua baris hari ini diputuskan.`,
    };
  }
  const disetujui = all
    .filter((i) => i.status === "DISETUJUI" || i.status === "TEREALISASI")
    .sort(
      (a, b) =>
        headIds.indexOf(a.pengajuan_id) - headIds.indexOf(b.pengajuan_id) || a.urut - b.urut
    );
  if (!disetujui.length) {
    return { ok: false, error: "Tidak ada baris yang disetujui pada tanggal ini" };
  }

  const [{ names }, akn, dapurs, perRow, logo] = await Promise.all([
    getUserDisplayMaps(),
    findActiveDapurUser(dapurId, "akuntan"),
    listDapurRows(),
    prisma.finPeriode.findUnique({ where: { id: heads[0].periodeId } }),
    getAssetDataUrl(LOGO_KEY),
  ]);
  const aknTtd = akn ? await getAssetDataUrl(`TTD_${akn.id}`) : null;
  const dapurRow = dapurs.find((d) => d.id === dapurId);
  const periode = perRow ? mapPeriode(perRow) : null;
  const headBy = Object.fromEntries(heads.map((h) => [h.id, h]));

  const rows = disetujui.map((i, idx) => ({
    no: idx + 1,
    jenis: i.jenis,
    kategori: i.kategori,
    uraian: i.uraian,
    nominal: i.nominal,
    penerima: i.penerima_nama,
    bank: i.bank,
    no_rek: i.no_rek,
    susulan: i.susulan,
    diajukan_oleh: names[headBy[i.pengajuan_id].createdBy] || headBy[i.pengajuan_id].createdBy,
    disetujui_oleh: names[i.decided_by] || i.decided_by,
    disetujui_at: i.decided_at,
  }));

  const total = rows.reduce((s, r) => s + r.nominal, 0);
  const tidak = all.filter((i) => i.status === "DITOLAK" || i.status === "DIBATALKAN");
  const decidedTimes = disetujui.map((i) => i.decided_at).filter(Boolean).sort();
  const penyetuju: string[] = [];
  disetujui.forEach((i) => {
    const n = names[i.decided_by] || i.decided_by;
    if (n && !penyetuju.includes(n)) penyetuju.push(n);
  });
  const nomorList: string[] = [];
  heads.forEach((h) => {
    if (!nomorList.includes(h.nomor)) nomorList.push(h.nomor);
  });

  const canon = [nomorList.join(","), dapurId, tanggal]
    .concat(
      disetujui.map((i) =>
        [
          i.id,
          i.nominal,
          i.penerima_nama,
          i.bank,
          i.no_rek,
          i.status === "TEREALISASI" ? "DISETUJUI" : i.status,
          i.decided_at,
        ].join("~")
      )
    )
    .join("|");
  const hex = sha256HexUpper(canon);
  const kodeVerifikasi = `${hex.substring(0, 4)}-${hex.substring(4, 8)}-${hex.substring(8, 12)}`;

  await logFinActivity(me.id, "cetakBeritaAcara", `${nomorList.join(",")} ${kodeVerifikasi}`);
  return {
    ok: true,
    data: {
      nomor: nomorList.join(" / "),
      tanggal,
      yayasan: NAMA_YAYASAN,
      dapur: {
        id: dapurId,
        nama: dapurRow?.nama || dapurId,
        kode: dapurRow?.kode || "",
        alamat: dapurRow?.alamat || "",
        telepon: dapurRow?.telepon || "",
        email: dapurRow?.email || "",
      },
      logo,
      periode: {
        no: periode?.periode_no ?? "",
        mulai: periode?.tanggal_mulai ?? "",
        akhir: periode?.tanggal_akhir ?? "",
      },
      jumlah_pengajuan: heads.length,
      waktu_input: heads.map((h) => ({
        oleh: names[h.createdBy] || h.createdBy,
        at: h.createdAt,
      })),
      rows,
      total,
      ringkasan: {
        baris_diajukan: all.length,
        nominal_diajukan: all.reduce((s, i) => s + i.nominal, 0),
        baris_disetujui: rows.length,
        baris_tidak: tidak.length,
        nominal_tidak: tidak.reduce((s, i) => s + i.nominal, 0),
      },
      penyetuju,
      keputusan_terakhir: decidedTimes.length ? decidedTimes[decidedTimes.length - 1] : "",
      akuntan: akn ? { nama: akn.nama, ttd: aknTtd } : null,
      kode_verifikasi: kodeVerifikasi,
    },
  };
}
