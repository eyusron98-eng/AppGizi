import { PrismaClient, JenisPemasok, JenjangLayanan, StatusDapur } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Seed data CONTOH BUATAN untuk 7 tabel induk (Tahap 2 — acuan kamus-data.md).
 * PENTING: Hanya untuk database lokal / preview. Jangan dijalankan ke database produksi.
 * Nilai yang bertanda "(isi)" atau "belum diputuskan" di kamus-data.md dibiarkan null atau ditandai contoh.
 */
async function main() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production") {
    throw new Error("Seed tabel induk hanya boleh dijalankan di database lokal atau preview, bukan produksi.");
  }

  console.log("Menyiapkan seed CONTOH BUATAN untuk 7 Tabel Induk (kamus-data.md)...");

  // 1. Entitas (YYS, KOP, PTN-TL) — buku terpisah, tidak pernah disatukan
  const entitasSeed = [
    { kode: "YYS", nama: "Yayasan Sinergi Insan Cendekia", bukuSendiri: true, catatan: "Menaungi 4 SPPG" },
    { kode: "KOP", nama: "Koperasi Konsumen ISS", bukuSendiri: true, catatan: "Pemasok ke SPPG; pihak berelasi" },
    { kode: "PTN-TL", nama: "Poktan Tani Lestari", bukuSendiri: true, catatan: "Pemasok gabah (rencana)" },
  ];
  const entitasMap = new Map<string, string>();
  for (const e of entitasSeed) {
    const saved = await prisma.entitas.upsert({
      where: { kode: e.kode },
      update: { nama: e.nama, bukuSendiri: e.bukuSendiri, catatan: e.catatan },
      create: e,
    });
    entitasMap.set(saved.kode, saved.id);
  }

  // 2. Dapur (SPPG) — kodeBgn MKS & WGS dibiarkan null karena berstatus (isi) di kamus-data.md
  const sppgRows = await prisma.sppg.findMany({ select: { id: true, code: true } });
  const sppgByCode = new Map(sppgRows.map((s) => [s.code, s.id]));

  const dapurSeed: {
    kode: string;
    namaResmi: string;
    aliasNamaLama: string | null;
    kodeBgn: string | null;
    status: StatusDapur;
    sppgCode: string;
  }[] = [
    { kode: "MKS", namaResmi: "SPPG Bandung Pacet Mekarsari 1", aliasNamaLama: null, kodeBgn: null, status: "AKTIF", sppgCode: "SPPG-MKS-01" },
    { kode: "CPK2", namaResmi: "SPPG Bandung Paseh Cipaku 2", aliasNamaLama: null, kodeBgn: "MZCVMZQO", status: "AKTIF", sppgCode: "SPPG-CPK-02" },
    { kode: "CPJ2", namaResmi: "SPPG Bandung Pacet Cipeujeuh 2", aliasNamaLama: null, kodeBgn: "BNDOZFPK", status: "AKTIF", sppgCode: "SPPG-CPJ-02" },
    { kode: "WGS", namaResmi: "SPPG Wangisagara", aliasNamaLama: "Sukamukti (berkas s.d. Juli 2026)", kodeBgn: null, status: "BERHENTI_SEMENTARA", sppgCode: "SPPG-SKM-01" },
  ];
  const dapurMap = new Map<string, string>();
  const yysId = entitasMap.get("YYS")!;
  for (const d of dapurSeed) {
    const saved = await prisma.dapurInduk.upsert({
      where: { kode: d.kode },
      update: {
        namaResmi: d.namaResmi,
        aliasNamaLama: d.aliasNamaLama,
        kodeBgn: d.kodeBgn,
        status: d.status,
        sppgId: sppgByCode.get(d.sppgCode) ?? null,
      },
      create: {
        kode: d.kode,
        entitasId: yysId,
        namaResmi: d.namaResmi,
        aliasNamaLama: d.aliasNamaLama,
        kodeBgn: d.kodeBgn,
        status: d.status,
        sppgId: sppgByCode.get(d.sppgCode) ?? null,
      },
    });
    dapurMap.set(saved.kode, saved.id);
  }

  // 3. Periode (data contoh buatan; tanggal resmi menunggu dokumen BGN)
  const periodeSeed = [
    {
      kode: "2026-30",
      tanggalMulai: new Date("2026-11-09T00:00:00.000Z"),
      tanggalSelesai: new Date("2026-11-20T00:00:00.000Z"),
      hariLayanan: 10,
      catatan: "Data contoh buatan — sesuaikan dengan kalender resmi BGN",
    },
    {
      kode: "2026-31",
      tanggalMulai: new Date("2026-11-23T00:00:00.000Z"),
      tanggalSelesai: new Date("2026-12-04T00:00:00.000Z"),
      hariLayanan: 10,
      catatan: "Data contoh buatan — sesuaikan dengan kalender resmi BGN",
    },
    {
      kode: "2026-32",
      tanggalMulai: new Date("2026-12-07T00:00:00.000Z"),
      tanggalSelesai: new Date("2026-12-18T00:00:00.000Z"),
      hariLayanan: 10,
      catatan: "Data contoh buatan — sesuaikan dengan kalender resmi BGN",
    },
  ];
  for (const p of periodeSeed) {
    await prisma.periode.upsert({
      where: { kode: p.kode },
      update: { tanggalMulai: p.tanggalMulai, tanggalSelesai: p.tanggalSelesai, hariLayanan: p.hariLayanan, catatan: p.catatan },
      create: p,
    });
  }

  // 4. Titik layanan & PM (data contoh buatan; angka pm_sps resmi diisi dari SPS BGN)
  const titikSeed: {
    kodeTitik: string;
    dapurKode: string;
    namaTitik: string;
    jenjang: JenjangLayanan;
    pmSps: number;
    spsVersi: string;
    berlakuMulai: Date;
  }[] = [
    { kodeTitik: "CPK2-S01", dapurKode: "CPK2", namaTitik: "SDN Contoh Cipaku 1", jenjang: "SD", pmSps: 250, spsVersi: "SPS Contoh", berlakuMulai: new Date("2026-11-01T00:00:00.000Z") },
    { kodeTitik: "CPK2-S02", dapurKode: "CPK2", namaTitik: "KB Contoh Cipaku 2", jenjang: "PAUD_KB_TK", pmSps: 60, spsVersi: "SPS Contoh", berlakuMulai: new Date("2026-11-01T00:00:00.000Z") },
    { kodeTitik: "CPK2-P01", dapurKode: "CPK2", namaTitik: "Posyandu Contoh Cipaku 1", jenjang: "TIGA_B", pmSps: 110, spsVersi: "SPS Contoh", berlakuMulai: new Date("2026-11-01T00:00:00.000Z") },
    { kodeTitik: "MKS-S01", dapurKode: "MKS", namaTitik: "SDN Contoh Mekarsari 1", jenjang: "SD", pmSps: 280, spsVersi: "SPS Contoh", berlakuMulai: new Date("2026-11-01T00:00:00.000Z") },
    { kodeTitik: "CPJ2-S01", dapurKode: "CPJ2", namaTitik: "SDN Contoh Cipeujeuh 1", jenjang: "SD", pmSps: 240, spsVersi: "SPS Contoh", berlakuMulai: new Date("2026-11-01T00:00:00.000Z") },
  ];
  for (const t of titikSeed) {
    await prisma.titikLayanan.upsert({
      where: { kodeTitik: t.kodeTitik },
      update: { namaTitik: t.namaTitik, jenjang: t.jenjang, pmSps: t.pmSps, spsVersi: t.spsVersi, berlakuMulai: t.berlakuMulai },
      create: {
        kodeTitik: t.kodeTitik,
        dapurId: dapurMap.get(t.dapurKode)!,
        namaTitik: t.namaTitik,
        jenjang: t.jenjang,
        pmSps: t.pmSps,
        spsVersi: t.spsVersi,
        berlakuMulai: t.berlakuMulai,
      },
    });
  }

  // 5. Pemasok (data contoh buatan; pihakBerelasi KOP = true)
  const pemasokSeed: {
    kode: string;
    nama: string;
    jenis: JenisPemasok;
    pihakBerelasi: boolean;
    komoditas: string[];
    dapurDilayani: string[];
    catatan: string;
  }[] = [
    { kode: "SUP-001", nama: "Koperasi Konsumen ISS", jenis: "KOPERASI", pihakBerelasi: true, komoditas: ["SYR", "BRS"], dapurDilayani: ["MKS", "CPK2", "CPJ2"], catatan: "Pihak berelasi (entitas KOP)" },
    { kode: "SUP-002", nama: "Pemasok Contoh Ayam & Daging", jenis: "USAHA_UMUM", pihakBerelasi: false, komoditas: ["AYM"], dapurDilayani: ["MKS", "CPK2", "CPJ2"], catatan: "Data contoh buatan" },
    { kode: "SUP-003", nama: "Pemasok Contoh Buah Lokal", jenis: "UMKM_LOKAL", pihakBerelasi: false, komoditas: ["BUA"], dapurDilayani: ["MKS", "CPK2"], catatan: "Data contoh buatan" },
    { kode: "SUP-004", nama: "Pemasok Contoh Tahu Tempe", jenis: "UMKM_LOKAL", pihakBerelasi: false, komoditas: ["THU", "TMP"], dapurDilayani: ["MKS", "CPK2", "CPJ2"], catatan: "Data contoh buatan" },
    { kode: "SUP-005", nama: "Poktan Contoh Gabah", jenis: "POKTAN", pihakBerelasi: false, komoditas: ["BRS"], dapurDilayani: ["MKS", "CPK2", "CPJ2"], catatan: "Data contoh buatan" },
  ];
  for (const s of pemasokSeed) {
    await prisma.pemasok.upsert({
      where: { kode: s.kode },
      update: { nama: s.nama, jenis: s.jenis, pihakBerelasi: s.pihakBerelasi, komoditas: s.komoditas, dapurDilayani: s.dapurDilayani, catatan: s.catatan },
      create: s,
    });
  }

  // 6. Bahan & satuan baku (14 kode sesuai kamus-data.md) + contoh tabel konversi satuan
  const bahanSeed = [
    { kode: "BRS", kelompok: "beras", satuanBaku: "kg", keterangan: null, konversi: [{ satuanPemasok: "karung 25 kg", faktorKeSatuanBaku: 25, catatan: "1 karung = 25 kg" }, { satuanPemasok: "karung 50 kg", faktorKeSatuanBaku: 50, catatan: "1 karung = 50 kg" }] },
    { kode: "SYR", kelompok: "sayur", satuanBaku: "kg", keterangan: null, konversi: [{ satuanPemasok: "ikat", faktorKeSatuanBaku: 0.25, catatan: "Contoh konversi ikat sayur" }] },
    { kode: "BUA", kelompok: "buah", satuanBaku: "kg", keterangan: "Atau butir bila dibeli per buah", konversi: [{ satuanPemasok: "dus 10 kg", faktorKeSatuanBaku: 10, catatan: "Contoh dus buah" }] },
    { kode: "AYM", kelompok: "ayam dan daging", satuanBaku: "kg", keterangan: null, konversi: [] },
    { kode: "IKN", kelompok: "ikan", satuanBaku: "kg", keterangan: null, konversi: [] },
    { kode: "TLR", kelompok: "telur", satuanBaku: "kg", keterangan: "Jumlah butir dicatat di keterangan", konversi: [{ satuanPemasok: "peti 15 kg", faktorKeSatuanBaku: 15, catatan: "Contoh peti telur" }, { satuanPemasok: "tray 30 butir", faktorKeSatuanBaku: 1.8, catatan: "Contoh rata-rata 1 tray ≈ 1,8 kg" }] },
    { kode: "THU", kelompok: "tahu", satuanBaku: "potong", keterangan: null, konversi: [{ satuanPemasok: "papan 10 potong", faktorKeSatuanBaku: 10, catatan: "Contoh 1 papan = 10 potong" }] },
    { kode: "TMP", kelompok: "tempe", satuanBaku: "papan", keterangan: "Dipilih konsisten papan (atau kg jika disepakati)", konversi: [] },
    { kode: "FRZ", kelompok: "bahan beku", satuanBaku: "kg", keterangan: null, konversi: [{ satuanPemasok: "pak 500 g", faktorKeSatuanBaku: 0.5, catatan: "1 pak 500 g = 0,5 kg" }] },
    { kode: "BMB", kelompok: "bumbu", satuanBaku: "kg", keterangan: "Atau bungkus untuk bumbu kemasan", konversi: [] },
    { kode: "RMP", kelompok: "rempah", satuanBaku: "kg", keterangan: "Dipisah dari bumbu karena pemasok berbeda", konversi: [] },
    { kode: "ROT", kelompok: "roti", satuanBaku: "bungkus", keterangan: "Atau lembar", konversi: [] },
    { kode: "MNY", kelompok: "minyak goreng", satuanBaku: "liter", keterangan: null, konversi: [{ satuanPemasok: "jerigen 5 liter", faktorKeSatuanBaku: 5, catatan: "1 jerigen = 5 liter" }, { satuanPemasok: "jerigen 18 liter", faktorKeSatuanBaku: 18, catatan: "1 jerigen = 18 liter" }] },
    { kode: "SUS", kelompok: "susu", satuanBaku: "kotak", keterangan: null, konversi: [{ satuanPemasok: "karton 24 kotak", faktorKeSatuanBaku: 24, catatan: "1 karton = 24 kotak" }] },
  ];
  for (const b of bahanSeed) {
    const saved = await prisma.bahanInduk.upsert({
      where: { kode: b.kode },
      update: { kelompok: b.kelompok, satuanBaku: b.satuanBaku, keterangan: b.keterangan },
      create: { kode: b.kode, kelompok: b.kelompok, satuanBaku: b.satuanBaku, keterangan: b.keterangan },
    });
    for (const k of b.konversi) {
      await prisma.konversiSatuanBahan.upsert({
        where: { bahanId_satuanPemasok: { bahanId: saved.id, satuanPemasok: k.satuanPemasok } },
        update: { faktorKeSatuanBaku: k.faktorKeSatuanBaku, catatan: k.catatan, isActive: true },
        create: { bahanId: saved.id, satuanPemasok: k.satuanPemasok, faktorKeSatuanBaku: k.faktorKeSatuanBaku, catatan: k.catatan },
      });
    }
  }

  // 7. Pos biaya (18 pos selaras dengan templat LPDH PPK di mbg-keuangan)
  const posBiayaSeed = [
    { kode: "BB", nama: "Bahan Baku", kelompokPos: "BB", lpdhSheet: "B_BahanBaku", lpdhBaris: null },
    { kode: "SDM-REL", nama: "Insentif Relawan", kelompokPos: "SDM-REL", lpdhSheet: "C1_Relawan", lpdhBaris: null },
    { kode: "SDM-PIC", nama: "Insentif Penanggung Jawab Satuan Pendidikan", kelompokPos: "SDM-PIC", lpdhSheet: "C_Operasional", lpdhBaris: 7 },
    { kode: "SDM-KAD", nama: "Insentif Kader Posyandu", kelompokPos: "SDM-PIC", lpdhSheet: "C_Operasional", lpdhBaris: 8 },
    { kode: "SDM-BPJS", nama: "BPJS Ketenagakerjaan", kelompokPos: "SDM-BPJS", lpdhSheet: "C_Operasional", lpdhBaris: 9 },
    { kode: "OP-LIS", nama: "Listrik", kelompokPos: "OP-UTL", lpdhSheet: "C_Operasional", lpdhBaris: 10 },
    { kode: "OP-AIR", nama: "Air PDAM", kelompokPos: "OP-UTL", lpdhSheet: "C_Operasional", lpdhBaris: 11 },
    { kode: "OP-GAL", nama: "Air Minum / Galon", kelompokPos: "OP-UTL", lpdhSheet: "C_Operasional", lpdhBaris: 12 },
    { kode: "OP-GAS", nama: "Gas", kelompokPos: "OP-GAS", lpdhSheet: "C_Operasional", lpdhBaris: 13 },
    { kode: "OP-KND", nama: "Sewa Kendaraan", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: 14 },
    { kode: "OP-BBM", nama: "BBM Distribusi", kelompokPos: "OP-BBM", lpdhSheet: "C_Operasional", lpdhBaris: 15 },
    { kode: "OP-NET", nama: "Pulsa dan Internet", kelompokPos: "OP-UTL", lpdhSheet: "C_Operasional", lpdhBaris: 16 },
    { kode: "OP-ATK", nama: "ATK", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: 17 },
    { kode: "OP-KBR", nama: "Alat Kebersihan", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: 18 },
    { kode: "OP-APD", nama: "APD (Masker, Sarung Tangan, Penutup Kepala)", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: 19 },
    { kode: "OP-RPT", nama: "Biaya Rapat Koordinasi", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: 20 },
    { kode: "OP-LAIN", nama: "Operasional Lain-lain", kelompokPos: "OP-LAIN", lpdhSheet: "C_Operasional", lpdhBaris: 21 },
    { kode: "FAS-SEWA", nama: "Insentif Fasilitas SPPG / Sewa Gedung", kelompokPos: "FAS-SEWA", lpdhSheet: "D_Insentif", lpdhBaris: null },
  ];
  for (const pb of posBiayaSeed) {
    await prisma.posBiaya.upsert({
      where: { kode: pb.kode },
      update: { nama: pb.nama, kelompokPos: pb.kelompokPos, lpdhSheet: pb.lpdhSheet, lpdhBaris: pb.lpdhBaris },
      create: pb,
    });
  }

  console.log("✓ Seed contoh buatan 7 tabel induk selesai.");
}

main()
  .catch((err) => {
    console.error("Gagal menjalankan seed tabel induk:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
