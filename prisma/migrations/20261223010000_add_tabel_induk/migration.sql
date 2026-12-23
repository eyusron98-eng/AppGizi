-- Migrasi Tahap 2: Tabel Induk Bersama (acuan kamus-data.md bagian 1 s.d. 7)

CREATE TYPE "StatusDapur" AS ENUM ('AKTIF', 'BERHENTI_SEMENTARA', 'NONAKTIF');
CREATE TYPE "JenjangLayanan" AS ENUM ('PAUD_KB_TK', 'SD', 'SMP', 'SMA_SMK', 'TIGA_B');
CREATE TYPE "JenisPemasok" AS ENUM ('KOPERASI', 'USAHA_UMUM', 'UMKM_LOKAL', 'POKTAN');

CREATE TABLE "Entitas" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "bukuSendiri" BOOLEAN NOT NULL DEFAULT true,
    "catatan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Entitas_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Entitas_kode_key" ON "Entitas"("kode");

CREATE TABLE "DapurInduk" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "entitasId" TEXT NOT NULL,
    "namaResmi" TEXT NOT NULL,
    "aliasNamaLama" TEXT,
    "kodeBgn" TEXT,
    "status" "StatusDapur" NOT NULL DEFAULT 'AKTIF',
    "sppgId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DapurInduk_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DapurInduk_kode_key" ON "DapurInduk"("kode");
CREATE UNIQUE INDEX "DapurInduk_sppgId_key" ON "DapurInduk"("sppgId");
CREATE INDEX "DapurInduk_entitasId_idx" ON "DapurInduk"("entitasId");
CREATE INDEX "DapurInduk_status_idx" ON "DapurInduk"("status");
ALTER TABLE "DapurInduk" ADD CONSTRAINT "DapurInduk_entitasId_fkey" FOREIGN KEY ("entitasId") REFERENCES "Entitas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DapurInduk" ADD CONSTRAINT "DapurInduk_sppgId_fkey" FOREIGN KEY ("sppgId") REFERENCES "Sppg"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Periode" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "tanggalMulai" TIMESTAMP(3) NOT NULL,
    "tanggalSelesai" TIMESTAMP(3) NOT NULL,
    "hariLayanan" INTEGER NOT NULL DEFAULT 10,
    "catatan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Periode_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Periode_kode_key" ON "Periode"("kode");
CREATE INDEX "Periode_tanggalMulai_tanggalSelesai_idx" ON "Periode"("tanggalMulai", "tanggalSelesai");

CREATE TABLE "TitikLayanan" (
    "id" TEXT NOT NULL,
    "kodeTitik" TEXT NOT NULL,
    "dapurId" TEXT NOT NULL,
    "namaTitik" TEXT NOT NULL,
    "jenjang" "JenjangLayanan" NOT NULL,
    "pmSps" INTEGER NOT NULL,
    "spsVersi" TEXT NOT NULL,
    "berlakuMulai" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TitikLayanan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TitikLayanan_kodeTitik_key" ON "TitikLayanan"("kodeTitik");
CREATE INDEX "TitikLayanan_dapurId_jenjang_idx" ON "TitikLayanan"("dapurId", "jenjang");
ALTER TABLE "TitikLayanan" ADD CONSTRAINT "TitikLayanan_dapurId_fkey" FOREIGN KEY ("dapurId") REFERENCES "DapurInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "Pemasok" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "jenis" "JenisPemasok" NOT NULL,
    "pihakBerelasi" BOOLEAN NOT NULL DEFAULT false,
    "komoditas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dapurDilayani" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "catatan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Pemasok_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Pemasok_kode_key" ON "Pemasok"("kode");
CREATE INDEX "Pemasok_jenis_pihakBerelasi_idx" ON "Pemasok"("jenis", "pihakBerelasi");

CREATE TABLE "BahanInduk" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "kelompok" TEXT NOT NULL,
    "satuanBaku" TEXT NOT NULL,
    "keterangan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BahanInduk_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BahanInduk_kode_key" ON "BahanInduk"("kode");

CREATE TABLE "KonversiSatuanBahan" (
    "id" TEXT NOT NULL,
    "bahanId" TEXT NOT NULL,
    "satuanPemasok" TEXT NOT NULL,
    "faktorKeSatuanBaku" DOUBLE PRECISION NOT NULL,
    "catatan" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "KonversiSatuanBahan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "KonversiSatuanBahan_bahanId_satuanPemasok_key" ON "KonversiSatuanBahan"("bahanId", "satuanPemasok");
CREATE INDEX "KonversiSatuanBahan_bahanId_idx" ON "KonversiSatuanBahan"("bahanId");
ALTER TABLE "KonversiSatuanBahan" ADD CONSTRAINT "KonversiSatuanBahan_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanInduk"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "PosBiaya" (
    "id" TEXT NOT NULL,
    "kode" TEXT NOT NULL,
    "nama" TEXT NOT NULL,
    "kelompokPos" TEXT NOT NULL,
    "lpdhSheet" TEXT NOT NULL,
    "lpdhBaris" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PosBiaya_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PosBiaya_kode_key" ON "PosBiaya"("kode");
CREATE INDEX "PosBiaya_kelompokPos_idx" ON "PosBiaya"("kelompokPos");
CREATE INDEX "PosBiaya_lpdhSheet_lpdhBaris_idx" ON "PosBiaya"("lpdhSheet", "lpdhBaris");
