import { execFileSync } from "node:child_process";
import { Prisma, PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const SPREADSHEET_ID =
  process.env.KEUANGAN_SPREADSHEET_ID || "1b0DMm4v2Bnfcml1CEJe2nh_BtNyggiC2nzJe2AvXcAE";

function readSheetRows(sheetName: string, range = "A1:AA20000"): string[][] {
  const out = execFileSync(
    "gsheets",
    ["readonly", "read", SPREADSHEET_ID, `${sheetName}!${range}`, "--json"],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
  );
  const parsed = JSON.parse(out);
  const rows: string[][] = Array.isArray(parsed) ? parsed : [];
  // Bila hasil baca mencapai baris terakhir rentang, isi tab mungkin terpotong. Gagalkan
  // impor (transaksi dibatalkan, data lama tetap) daripada menyimpan potret sebagian
  // (review kedua, import-keuangan-sheet.ts:279).
  const m = range.match(/:[A-Z]+(\d+)$/);
  const batas = m ? parseInt(m[1], 10) : 0;
  if (batas && rows.length >= batas) {
    throw new Error(
      `Tab "${sheetName}" mencapai batas rentang ${range} (${rows.length} baris). Perbesar rentangnya lalu ulangi impor.`
    );
  }
  return rows;
}

function str(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

// Angka dari Sheet bisa berformat Indonesia ("1.000", "1.000,50") atau Inggris
// ("1,000", "1,000.50"). Pemisah yang muncul terakhir dianggap pemisah desimal;
// bila hanya satu jenis pemisah, pola ribuan (kelompok 3 digit) dianggap ribuan.
function num(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  let s = str(v).replace(/rp\.?/gi, "").replace(/\s+/g, "");
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s);
  if (neg) s = s.slice(1, -1);
  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const desimal = lastDot > lastComma ? "." : ",";
    const ribuan = desimal === "." ? "," : ".";
    s = s.split(ribuan).join("").replace(desimal, ".");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const polaRibuan = sep === "." ? /^-?\d{1,3}(\.\d{3})+$/ : /^-?\d{1,3}(,\d{3})+$/;
    s = polaRibuan.test(s) ? s.split(sep).join("") : s.replace(sep, ".");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return neg ? -n : n;
}

function normDate(v: unknown): string {
  const s = str(v);
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})T/);
  if (iso) return iso[1];
  const dmy = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return s;
}

// Peran kosong/tidak dikenal TIDAK boleh jatuh ke AKUNTAN (akses keuangan).
// Kembalikan null supaya baris itu dilewati dan dilaporkan.
function mapRole(finRole: string): UserRole | null {
  switch (finRole.trim().toLowerCase()) {
    case "admin":
      return "ADMIN_PUSAT";
    case "pic":
      return "PIC_DAPUR";
    case "yayasan":
      return "YAYASAN";
    case "akuntan":
      return "AKUNTAN";
    case "aslap":
      return "ASLAP";
    case "asisten":
      return "ASISTEN_ADMIN";
    default:
      return null;
  }
}

async function importAll() {
  console.log("=== IMPOR READ-ONLY DATA ASLI ANGGARAN MBG -> POSTGRESQL ===");
  console.log(`Spreadsheet ID (READ-ONLY): ${SPREADSHEET_ID}`);

  // 1. Dapur -> Sppg
  const dapurRows = readSheetRows("Dapur", "A1:F500").slice(1).filter((r) => str(r[0]));
  const dapurToSppgId = new Map<string, string>();
  // Dua dapur dengan kode sama tidak boleh digabung ke satu Sppg (review ketiga, import:116).
  // Diperiksa dulu untuk semua baris, sebelum ada catatan yang diubah.
  {
    const kodeKe = new Map<string, string>();
    for (const r of dapurRows) {
      const id = str(r[0]);
      const kode = str(r[3]) || id;
      const lain = kodeKe.get(kode);
      if (lain && lain !== id) {
        throw new Error(`Kode dapur "${kode}" dipakai ${lain} dan ${id} di Sheet. Perbaiki dulu sebelum impor.`);
      }
      kodeKe.set(kode, id);
    }
    for (const [kode, id] of kodeKe) {
      const pemilik = await prisma.sppg.findFirst({
        where: { finKode: kode, finDapurId: { not: null }, NOT: { finDapurId: { in: ["", id] } } },
        select: { finDapurId: true },
      });
      if (pemilik) {
        throw new Error(
          `Kode dapur "${kode}" untuk ${id} sudah dipakai dapur ${pemilik.finDapurId} di database. Perbaiki dulu sebelum impor.`,
        );
      }
    }
  }
  for (const r of dapurRows) {
    const finDapurId = str(r[0]);
    const nama = str(r[1]) || `SPPG ${finDapurId}`;
    const alamat = str(r[2]) || "-";
    const kode = str(r[3]) || finDapurId;
    const telepon = str(r[4]) || null;
    const email = str(r[5]) || null;

    // ID dapur dicocokkan dulu; kode hanya untuk Sppg yang belum punya ID dapur.
    const existing =
      (await prisma.sppg.findFirst({ where: { finDapurId } })) ||
      (await prisma.sppg.findFirst({
        where: { finKode: kode, OR: [{ finDapurId: null }, { finDapurId: "" }] },
      }));

    if (existing) {
      const updated = await prisma.sppg.update({
        where: { id: existing.id },
        data: {
          finDapurId,
          finKode: kode,
          name: nama,
          address: alamat,
          phone: telepon ?? existing.phone,
          email: email ?? existing.email,
        },
      });
      dapurToSppgId.set(finDapurId, updated.id);
    } else {
      const created = await prisma.sppg.create({
        data: {
          code: `SPPG-${kode}`,
          finDapurId,
          finKode: kode,
          name: nama,
          region: "Jawa Barat",
          address: alamat,
          phone: telepon,
          email,
          headName: `PIC ${nama}`,
          nutritionistName: `Ahli Gizi ${nama}`,
          letterheadNote: `Satuan Pelayanan Pemenuhan Gizi — ${nama}`,
        },
      });
      dapurToSppgId.set(finDapurId, created.id);
    }
  }
  console.log(`✓ Dapur/SPPG disinkronkan: ${dapurRows.length}`);

  // 2. Users (preserve h1$ password hashes, username, legacyUserId, role)
  const userRows = readSheetRows("Users", "A1:G500").slice(1).filter((r) => str(r[0]));
  // Rencana dulu, tulis kemudian: hasil akhir admin aktif diperiksa sebelum satu baris
  // pengguna pun diubah, di bawah kunci admin yang sama dengan menu pengguna
  // (review keempat, import-keuangan-sheet.ts:165).
  type RencanaUser =
    | { tolak: true; legacyUserId: string; username: string; peranSheet: string }
    | {
        tolak: false;
        legacyUserId: string;
        data: { username: string; name: string; passwordHash: string; role: UserRole; sppgId: string | null; isActive: boolean };
        email: string;
      };
  const rencanaUser: RencanaUser[] = [];
  for (const r of userRows) {
    const legacyUserId = str(r[0]);
    const username = str(r[1]).toLowerCase();
    const sandiSheet = str(r[2]);
    const nama = str(r[3]) || username;
    const role = mapRole(str(r[4]));
    if (!role) {
      // Akun lama dengan peran tak dikenal dinonaktifkan, jangan dibiarkan dengan peran
      // lamanya (review ketiga, import-keuangan-sheet.ts:165).
      rencanaUser.push({ tolak: true, legacyUserId, username, peranSheet: str(r[4]) });
      continue;
    }
    // Sandi teks biasa di sheet di-hash sebelum disimpan; hash h1$ dan bcrypt dipertahankan.
    const passwordHash =
      !sandiSheet || /^\$2[aby]\$/.test(sandiSheet) || sandiSheet.startsWith("h1$")
        ? sandiSheet
        : await bcrypt.hash(sandiSheet, 10);
    const dapurId = str(r[5]);
    const isActive = str(r[6]).toUpperCase() !== "TIDAK";
    const sppgId = dapurId ? dapurToSppgId.get(dapurId) ?? null : null;
    if (role === "PIC_DAPUR" && !sppgId) {
      // Tetap diimpor untuk Keuangan, tetapi Modul Gizi menolak akses sampai SPPG-nya
      // dihubungkan (review kelima, arsitektur).
      console.warn(`  ! PIC ${username} tidak punya SPPG yang cocok (dapur "${dapurId}"); akses Gizi ditolak.`);
    }
    const email = `${legacyUserId.toLowerCase().replace(/[^a-z0-9_-]/g, "")}@keuangan.mbg.local`;
    rencanaUser.push({
      tolak: false,
      legacyUserId,
      data: { username, name: nama, passwordHash, role, sppgId, isActive },
      email,
    });
  }

  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT 1 AS ok FROM (SELECT pg_advisory_xact_lock(hashtext(${"fin:admin-aktif"}))) AS k`;
      const disentuh = new Set(rencanaUser.map((x) => x.legacyUserId));
      const adminTetap = await tx.user.count({
        where: {
          role: "ADMIN_PUSAT",
          isActive: true,
          OR: [{ legacyUserId: null }, { legacyUserId: { notIn: [...disentuh] } }],
        },
      });
      const adminDariSheet = rencanaUser.filter(
        (x) => !x.tolak && x.data.role === "ADMIN_PUSAT" && x.data.isActive,
      ).length;
      const adminSekarang = await tx.user.count({ where: { role: "ADMIN_PUSAT", isActive: true } });
      if (adminSekarang > 0 && adminTetap + adminDariSheet < 1) {
        throw new Error(
          "Impor dibatalkan: sesudah impor tidak ada admin pusat aktif. Pastikan minimal satu baris Users berperan admin dan aktif.",
        );
      }
      for (const u of rencanaUser) {
        if (u.tolak) {
          const n = await tx.user.updateMany({ where: { legacyUserId: u.legacyUserId }, data: { isActive: false } });
          console.warn(
            `⚠ Pengguna ${u.legacyUserId} (${u.username}) ${n.count ? "dinonaktifkan" : "dilewati"}: peran "${u.peranSheet}" tidak dikenal/kosong.`,
          );
          continue;
        }
        await tx.user.upsert({
          where: { legacyUserId: u.legacyUserId },
          update: u.data,
          create: { legacyUserId: u.legacyUserId, email: u.email, ...u.data },
        });
      }
    },
    { timeout: 120_000 },
  );
  console.log(`✓ Users Keuangan diimpor: ${userRows.length}`);

  // Hapus snapshot lama dan muat yang baru dalam SATU transaksi: bila satu tab gagal
  // dibaca atau disimpan, data lama tetap utuh (temuan 1).
  await prisma.$transaction(
    async (tx) => {
      // Clear staging finance tables before fresh read-only snapshot load
      for (const hapus of [
        tx.finPeriode.deleteMany(),
        tx.finPettyTopup.deleteMany(),
        tx.finVATopup.deleteMany(),
        tx.finTransaksi.deleteMany(),
        tx.finPengajuan.deleteMany(),
        tx.finPengajuanItem.deleteMany(),
        tx.finPerubahanTx.deleteMany(),
        tx.finPenerima.deleteMany(),
        tx.finDataPenerima.deleteMany(),
        tx.finIdentitasLPDH.deleteMany(),
        tx.finLPDHHarian.deleteMany(),
        tx.finLPDHSaldo.deleteMany(),
        tx.finRelawanBayar.deleteMany(),
        tx.finInsentifBayar.deleteMany(),
        tx.finRencanaOps.deleteMany(),
        tx.finKwitansiHarian.deleteMany(),
        tx.finKwitansiFile.deleteMany(),
        tx.finAuditLog.deleteMany(),
      ]) {
        await hapus;
      }

      // 3. Setup -> FinPeriode
      const setupRows = readSheetRows("Setup", "A1:M2000").slice(1).filter((r) => str(r[0]));
      if (setupRows.length) {
        await tx.finPeriode.createMany({
          skipDuplicates: true,
          data: setupRows.map((r) => ({
            id: str(r[0]),
            dapurId: str(r[1]),
            periodeNo: Math.round(num(r[2])),
            tanggalMulai: normDate(r[3]),
            tanggalAkhir: normDate(r[4]),
            penerima: Math.round(num(r[5])),
            saldoVaAwal: num(r[6]),
            saldoPettyAwal: num(r[7]),
            status: str(r[8]) || "AKTIF",
            createdAt: str(r[9]),
            createdBy: str(r[10]),
            updatedAt: str(r[11]),
            updatedBy: str(r[12]),
          })),
        });
      }
      console.log(`✓ Setup/Periode: ${setupRows.length}`);

      // 4. PettyTopup
      const pettyRows = readSheetRows("PettyTopup", "A1:H2000").slice(1).filter((r) => str(r[0]));
      if (pettyRows.length) {
        await tx.finPettyTopup.createMany({
          skipDuplicates: true,
          data: pettyRows.map((r) => ({
            id: str(r[0]),
            dapurId: str(r[1]),
            periodeId: str(r[2]),
            tanggal: normDate(r[3]),
            jumlah: num(r[4]),
            keterangan: str(r[5]),
            createdAt: str(r[6]),
            createdBy: str(r[7]),
          })),
        });
      }
      console.log(`✓ PettyTopup: ${pettyRows.length}`);

      // 5. VATopup
      const vaRows = readSheetRows("VATopup", "A1:K2000").slice(1).filter((r) => str(r[0]));
      if (vaRows.length) {
        await tx.finVATopup.createMany({
          skipDuplicates: true,
          data: vaRows.map((r) => ({
            id: str(r[0]),
            dapurId: str(r[1]),
            periodeId: str(r[2]),
            tanggal: normDate(r[3]),
            jumlah: num(r[4]),
            keterangan: str(r[5]),
            createdAt: str(r[6]),
            createdBy: str(r[7]),
            noSp2d: str(r[8]).replace(/^'/, ""),
            noKuitansi: str(r[9]).replace(/^'/, ""),
            buktiUrl: str(r[10]),
          })),
        });
      }
      console.log(`✓ VATopup: ${vaRows.length}`);

      // 6. Transaksi (6,600+ rows — chunked batch insert)
      const txRows = readSheetRows("Transaksi", "A1:O20000").slice(1);
      const txData: Prisma.FinTransaksiCreateManyInput[] = [];
      const seenTx = new Set<string>();
      for (let i = 0; i < txRows.length; i++) {
        const r = txRows[i];
        const id = str(r[0]);
        if (!id || seenTx.has(id)) continue;
        seenTx.add(id);
        txData.push({
          id,
          seq: i + 1,
          dapurId: str(r[1]),
          tanggal: normDate(r[2]),
          noBukti: str(r[3]),
          jenis: str(r[4]),
          kategori: str(r[5]),
          uraian: str(r[6]),
          sumber: str(r[7]),
          riil: num(r[8]),
          unriil: num(r[9]),
          buktiUrl: str(r[10]),
          createdAt: str(r[11]),
          createdBy: str(r[12]),
          periodeId: str(r[13]),
          pengajuanItemId: str(r[14]),
        });
      }
      for (let i = 0; i < txData.length; i += 1000) {
        await tx.finTransaksi.createMany({
          skipDuplicates: true,
          data: txData.slice(i, i + 1000),
        });
      }
      // Advance autoincrement seq sequence past max imported seq
      await tx.$executeRawUnsafe(
        `SELECT setval(pg_get_serial_sequence('"FinTransaksi"', 'seq'), COALESCE((SELECT MAX(seq) FROM "FinTransaksi"), 1), true)`
      );
      console.log(`✓ Transaksi: ${txData.length}`);

      // 7. Pengajuan
      const pgRows = readSheetRows("Pengajuan", "A1:J5000").slice(1);
      const pgData: Prisma.FinPengajuanCreateManyInput[] = [];
      const seenPg = new Set<string>();
      for (let i = 0; i < pgRows.length; i++) {
        const r = pgRows[i];
        const id = str(r[0]);
        if (!id || seenPg.has(id)) continue;
        seenPg.add(id);
        pgData.push({
          id,
          seq: i + 1,
          nomor: str(r[1]),
          dapurId: str(r[2]),
          periodeId: str(r[3]),
          tanggal: normDate(r[4]),
          status: str(r[5]) || "MENUNGGU",
          createdAt: str(r[6]),
          createdBy: str(r[7]),
          decidedAt: str(r[8]),
          decidedBy: str(r[9]),
        });
      }
      if (pgData.length) {
        await tx.finPengajuan.createMany({ skipDuplicates: true, data: pgData });
        await tx.$executeRawUnsafe(
          `SELECT setval(pg_get_serial_sequence('"FinPengajuan"', 'seq'), COALESCE((SELECT MAX(seq) FROM "FinPengajuan"), 1), true)`
        );
      }
      console.log(`✓ Pengajuan: ${pgData.length}`);

      // 8. PengajuanItem
      const piRows = readSheetRows("PengajuanItem", "A1:AA10000").slice(1).filter((r) => str(r[0]));
      const piData = piRows.map((r) => {
        const nom = num(r[8]);
        const rr = num(r[25]);
        return {
          id: str(r[0]),
          pengajuanId: str(r[1]),
          dapurId: str(r[2]),
          periodeId: str(r[3]),
          urut: Math.round(num(r[4])),
          jenis: str(r[5]),
          kategori: str(r[6]),
          uraian: str(r[7]),
          nominal: nom,
          penerimaId: str(r[9]),
          penerimaNama: str(r[10]),
          bank: str(r[11]),
          noRek: str(r[12]),
          susulan: str(r[13]).toUpperCase() === "YA",
          status: str(r[14]) || "DIAJUKAN",
          catatan: str(r[15]),
          putaran: Math.round(num(r[16])) || 1,
          decidedAt: str(r[17]),
          decidedBy: str(r[18]),
          transaksiId: str(r[19]),
          createdAt: str(r[20]),
          updatedAt: str(r[21]),
          rincianBahan: str(r[22]),
          notaUrl: str(r[23]),
          notaNo: str(r[24]),
          rencanaRiil: rr > 0 ? rr : nom,
          biayaAdmin: num(r[26]),
        };
      });
      for (let i = 0; i < piData.length; i += 1000) {
        await tx.finPengajuanItem.createMany({ skipDuplicates: true, data: piData.slice(i, i + 1000) });
      }
      console.log(`✓ PengajuanItem: ${piData.length}`);

      // 9. PerubahanTx
      const chRows = readSheetRows("PerubahanTx", "A1:N2000").slice(1).filter((r) => str(r[0]));
      if (chRows.length) {
        await tx.finPerubahanTx.createMany({
          skipDuplicates: true,
          data: chRows.map((r) => ({
            id: str(r[0]),
            transaksiId: str(r[1]),
            dapurId: str(r[2]),
            periodeId: str(r[3]),
            aksi: str(r[4]),
            dataLama: str(r[5]) || "{}",
            dataBaru: str(r[6]) || "{}",
            alasan: str(r[7]),
            status: str(r[8]) || "MENUNGGU",
            requestedAt: str(r[9]),
            requestedBy: str(r[10]),
            decidedAt: str(r[11]),
            decidedBy: str(r[12]),
            catatan: str(r[13]),
          })),
        });
      }
      console.log(`✓ PerubahanTx: ${chRows.length}`);

      // 10. Penerima
      const penRows = readSheetRows("Penerima", "A1:I2000").slice(1).filter((r) => str(r[0]));
      if (penRows.length) {
        await tx.finPenerima.createMany({
          skipDuplicates: true,
          data: penRows.map((r) => ({
            id: str(r[0]),
            nama: str(r[1]),
            bank: str(r[2]),
            noRek: str(r[3]),
            aktif: str(r[4]).toUpperCase() !== "TIDAK",
            createdAt: str(r[5]),
            createdBy: str(r[6]),
            updatedAt: str(r[7]),
            updatedBy: str(r[8]),
          })),
        });
      }
      console.log(`✓ Penerima: ${penRows.length}`);

      // 11. DataPenerima
      const dpRows = readSheetRows("DataPenerima", "A1:L5000").slice(1).filter((r) => str(r[0]));
      if (dpRows.length) {
        await tx.finDataPenerima.createMany({
          skipDuplicates: true,
          data: dpRows.map((r) => ({
            id: str(r[0]),
            dapurId: str(r[1]),
            jenis: str(r[2]),
            nama: str(r[3]),
            jabatan: str(r[4]),
            lembaga: str(r[5]),
            pm: Math.round(num(r[6])),
            nominal: num(r[7]),
            metode: str(r[8]),
            aktif: str(r[9]).toUpperCase() !== "TIDAK",
            updatedAt: str(r[10]),
            updatedBy: str(r[11]),
          })),
        });
      }
      console.log(`✓ DataPenerima: ${dpRows.length}`);

      // 12. IdentitasLPDH (supports 17-col legacy & 18-col with bast_folder)
      const idRows = readSheetRows("IdentitasLPDH", "A1:R500").slice(1).filter((r) => str(r[0]));
      for (const r of idRows) {
        const col15 = str(r[15]).replace(/^'/, "");
        const hasBast = /^https:\/\//.test(col15);
        await tx.finIdentitasLPDH.upsert({
          where: { dapurId: str(r[0]) },
          update: {},
          create: {
            dapurId: str(r[0]),
            idSppg: str(r[1]).replace(/^'/, ""),
            desa: str(r[2]),
            kecamatan: str(r[3]),
            kabupaten: str(r[4]),
            provinsi: str(r[5]),
            yayasan: str(r[6]),
            noVa: str(r[7]).replace(/^'/, ""),
            bank: str(r[8]),
            pengawasNama: str(r[9]),
            pengawasNik: str(r[10]).replace(/^'/, ""),
            kepalaNama: str(r[11]),
            kepalaNip: str(r[12]).replace(/^'/, ""),
            wakilNama: str(r[13]),
            wakilNik: str(r[14]).replace(/^'/, ""),
            bastFolder: hasBast ? col15 : "",
            updatedAt: hasBast ? str(r[16]) : str(r[15]),
            updatedBy: hasBast ? str(r[17]) : str(r[16]),
          },
        });
      }
      console.log(`✓ IdentitasLPDH: ${idRows.length}`);

      // 13. LPDHHarian
      const lhRows = readSheetRows("LPDHHarian", "A1:E5000").slice(1).filter((r) => str(r[0]) && str(r[1]));
      const lhMap = new Map<string, (typeof lhRows)[0]>();
      for (const r of lhRows) lhMap.set(`${str(r[0])}|${normDate(r[1])}`, r);
      if (lhMap.size) {
        await tx.finLPDHHarian.createMany({
          skipDuplicates: true,
          data: [...lhMap.values()].map((r) => ({
            dapurId: str(r[0]),
            tanggal: normDate(r[1]),
            dataJson: str(r[2]) || "{}",
            updatedAt: str(r[3]),
            updatedBy: str(r[4]),
          })),
        });
      }
      console.log(`✓ LPDHHarian: ${lhMap.size}`);

      // 14. LPDHSaldo
      const lsRows = readSheetRows("LPDHSaldo", "A1:F5000").slice(1).filter((r) => str(r[0]) && str(r[1]));
      const lsMap = new Map<string, (typeof lsRows)[0]>();
      for (const r of lsRows) lsMap.set(`${str(r[0])}|${normDate(r[1])}`, r);
      if (lsMap.size) {
        await tx.finLPDHSaldo.createMany({
          skipDuplicates: true,
          data: [...lsMap.values()].map((r) => ({
            dapurId: str(r[0]),
            tanggal: normDate(r[1]),
            saldoVa: num(r[2]),
            penjelasan: str(r[3]),
            updatedAt: str(r[4]),
            updatedBy: str(r[5]),
          })),
        });
      }
      console.log(`✓ LPDHSaldo: ${lsMap.size}`);

      // 15. RelawanBayar
      const rbRows = readSheetRows("RelawanBayar", "A1:E5000").slice(1).filter((r) => str(r[0]));
      const rbMap = new Map<string, (typeof rbRows)[0]>();
      for (const r of rbRows) rbMap.set(str(r[0]), r);
      if (rbMap.size) {
        await tx.finRelawanBayar.createMany({
          skipDuplicates: true,
          data: [...rbMap.values()].map((r) => ({
            transaksiId: str(r[0]),
            dapurId: str(r[1]),
            dataJson: str(r[2]) || "[]",
            updatedAt: str(r[3]),
            updatedBy: str(r[4]),
          })),
        });
      }
      console.log(`✓ RelawanBayar: ${rbMap.size}`);

      // 16. InsentifBayar
      const ibRows = readSheetRows("InsentifBayar", "A1:E5000").slice(1).filter((r) => str(r[0]));
      const ibMap = new Map<string, (typeof ibRows)[0]>();
      for (const r of ibRows) ibMap.set(str(r[0]), r);
      if (ibMap.size) {
        await tx.finInsentifBayar.createMany({
          skipDuplicates: true,
          data: [...ibMap.values()].map((r) => ({
            transaksiId: str(r[0]),
            dapurId: str(r[1]),
            dataJson: str(r[2]) || "{}",
            updatedAt: str(r[3]),
            updatedBy: str(r[4]),
          })),
        });
      }
      console.log(`✓ InsentifBayar: ${ibMap.size}`);

      // 17. RencanaOps
      const roRows = readSheetRows("RencanaOps", "A1:E5000").slice(1).filter((r) => str(r[0]) && str(r[1]));
      const roMap = new Map<string, (typeof roRows)[0]>();
      for (const r of roRows) roMap.set(`${str(r[0])}|${str(r[1])}`, r);
      if (roMap.size) {
        await tx.finRencanaOps.createMany({
          skipDuplicates: true,
          data: [...roMap.values()].map((r) => ({
            dapurId: str(r[0]),
            periodeId: str(r[1]),
            dataJson: str(r[2]) || "{}",
            updatedAt: str(r[3]),
            updatedBy: str(r[4]),
          })),
        });
      }
      console.log(`✓ RencanaOps: ${roMap.size}`);

      // 18. KwitansiHarian
      const kwRows = readSheetRows("KwitansiHarian", "A1:Q10000").slice(1).filter((r) => str(r[0]));
      const kwData = kwRows.map((r) => ({
        id: str(r[0]),
        dapurId: str(r[1]),
        tanggal: normDate(r[2]),
        penerimaId: str(r[3]),
        jenis: str(r[4]),
        nomor: str(r[5]),
        seq: Math.round(num(r[6])),
        nama: str(r[7]),
        jabatan: str(r[8]),
        lembaga: str(r[9]),
        pm: Math.round(num(r[10])),
        nominal: num(r[11]),
        keterangan: str(r[12]),
        updatedAt: str(r[13]),
        updatedBy: str(r[14]),
        pengganti: str(r[15]),
        parafBy: str(r[16]),
      }));
      for (let i = 0; i < kwData.length; i += 1000) {
        await tx.finKwitansiHarian.createMany({ skipDuplicates: true, data: kwData.slice(i, i + 1000) });
      }
      console.log(`✓ KwitansiHarian: ${kwData.length}`);

      // 19. KwitansiFile
      const kfRows = readSheetRows("KwitansiFile", "A1:H5000").slice(1).filter((r) => str(r[0]) && str(r[1]) && str(r[2]));
      const kfMap = new Map<string, (typeof kfRows)[0]>();
      for (const r of kfRows) kfMap.set(`${str(r[0])}|${normDate(r[1])}|${str(r[2])}`, r);
      if (kfMap.size) {
        await tx.finKwitansiFile.createMany({
          skipDuplicates: true,
          data: [...kfMap.values()].map((r) => ({
            dapurId: str(r[0]),
            tanggal: normDate(r[1]),
            jenis: str(r[2]),
            url: str(r[3]),
            fileId: str(r[4]),
            updatedAt: str(r[5]),
            updatedBy: str(r[6]),
            sig: str(r[7]),
          })),
        });
      }
      console.log(`✓ KwitansiFile: ${kfMap.size}`);

      // 20. Audit Log (latest 2000 entries for fast dashboard/audit without bloating)
      const logRows = readSheetRows("Log", "A1:D20000").slice(1).filter((r) => str(r[0]) || str(r[2]));
      const recentLogs = logRows.slice(-2000);
      if (recentLogs.length) {
        await tx.finAuditLog.createMany({
          data: recentLogs.map((r) => ({
            timestamp: str(r[0]),
            userId: str(r[1]),
            action: str(r[2]),
            reference: str(r[3]),
          })),
        });
      }
      console.log(`✓ Log (2000 terbaru dari ${logRows.length}): ${recentLogs.length}`);
    },
    { timeout: 15 * 60 * 1000, maxWait: 60 * 1000 }
  );

  // 21. Index TTD_*.png & LOGO_KOP_*.png from Google Drive (READ-ONLY!)
  try {
    const ttdOut = execFileSync("gdrive", ["readonly", "search", "--name-contains", "TTD_", "--json"], {
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
    });
    const ttdFiles = JSON.parse(ttdOut) as { id: string; name: string; mimeType?: string }[];
    const latestByKey = new Map<string, { id: string; name: string; ts: string; mimeType: string }>();
    for (const f of Array.isArray(ttdFiles) ? ttdFiles : []) {
      const m = f.name?.match(/^TTD_(.+)_(\d{14})\.png$/);
      if (!m) continue;
      const key = `TTD_${m[1]}`;
      const ts = m[2];
      const prev = latestByKey.get(key);
      if (!prev || ts > prev.ts) {
        latestByKey.set(key, { id: f.id, name: f.name, ts, mimeType: f.mimeType || "image/png" });
      }
    }
    for (const [key, info] of latestByKey) {
      // Berkas Drive yang berganti membuang salinan gambar lama dan versinya ikut berganti;
      // berkas yang sama mempertahankan salinannya (review ketiga, import:677).
      // Tanda tangan yang tersimpan di database tetapi gagal diunggah ke Drive (driveFileId
      // kosong) atau lebih baru dari berkas Drive terpilih tidak ditimpa berkas Drive lama
      // (review kelima, import:747).
      const ada = await prisma.finAsset.findUnique({
        where: { key },
        select: { driveFileId: true, dataUrl: true, updatedAt: true },
      });
      const waktuAda = String(ada?.updatedAt || "").replace(/\D/g, "").substring(0, 14);
      const dbLebihBaru = Boolean(ada && ada.dataUrl && waktuAda.length === 14 && waktuAda >= info.ts);
      if (ada && ada.driveFileId !== info.id && !dbLebihBaru) {
        await prisma.finAsset.updateMany({
          where: { key, driveFileId: ada.driveFileId, updatedAt: ada.updatedAt },
          data: { driveFileId: info.id, mimeType: info.mimeType, dataUrl: "", updatedAt: info.ts },
        });
      }
      await prisma.finAsset.upsert({
        where: { key },
        update: {},
        create: { key, driveFileId: info.id, mimeType: info.mimeType, dataUrl: "", updatedAt: info.ts },
      });
    }
    console.log(`✓ Index TTD Drive (read-only): ${latestByKey.size} tanda tangan`);
  } catch (e) {
    console.warn("Info: Gagal mengindeks TTD Drive (bisa sinkron nanti):", (e as Error).message);
  }

  console.log("\n=== IMPOR SELESAI! Google Sheet Anggaran MBG tidak diubah sama sekali. ===");
}

importAll()
  .catch((err) => {
    console.error("Impor gagal:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
