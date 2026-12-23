-- Tahap 4 (Pilihan B): Modul Struk Operasional (ESC/POS), Berita Acara, dan LPDH
-- Seluruh angka Berita Acara & LPDH dihasilkan dari tabel Nota per periode (bukan diketik ulang).

CREATE TYPE "StatusBeritaAcara" AS ENUM ('DRAF', 'DISETUJUI');
CREATE TYPE "StatusLpdh" AS ENUM ('DRAF', 'FINAL');

CREATE TABLE "StrukKatalog" (
    "id" TEXT NOT NULL,
    "dapurId" TEXT,
    "nama" TEXT NOT NULL,
    "kategori" TEXT NOT NULL,
    "satuan" TEXT NOT NULL,
    "hargaDefault" INTEGER NOT NULL,
    "posBiayaId" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrukKatalog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StrukKatalog_dapurId_isActive_idx" ON "StrukKatalog"("dapurId", "isActive");
CREATE INDEX "StrukKatalog_posBiayaId_idx" ON "StrukKatalog"("posBiayaId");

ALTER TABLE "StrukKatalog"
    ADD CONSTRAINT "StrukKatalog_dapurId_fkey" FOREIGN KEY ("dapurId") REFERENCES "DapurInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "StrukKatalog_posBiayaId_fkey" FOREIGN KEY ("posBiayaId") REFERENCES "PosBiaya"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "StrukTemplate" (
    "id" TEXT NOT NULL,
    "dapurId" TEXT NOT NULL,
    "ukuranKertas" TEXT NOT NULL DEFAULT '58mm',
    "namaToko" TEXT NOT NULL,
    "alamat" TEXT NOT NULL DEFAULT '',
    "telepon" TEXT NOT NULL DEFAULT '',
    "judulDokumen" TEXT NOT NULL DEFAULT 'STRUK BELANJA OPERASIONAL',
    "footer" TEXT NOT NULL DEFAULT 'Terima kasih',
    "catatan" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrukTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StrukTemplate_dapurId_key" ON "StrukTemplate"("dapurId");

ALTER TABLE "StrukTemplate"
    ADD CONSTRAINT "StrukTemplate_dapurId_fkey" FOREIGN KEY ("dapurId") REFERENCES "DapurInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "BeritaAcara" (
    "id" TEXT NOT NULL,
    "nomor" TEXT NOT NULL,
    "dapurId" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "tanggalCetak" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "StatusBeritaAcara" NOT NULL DEFAULT 'DRAF',
    "jumlahNota" INTEGER NOT NULL,
    "totalNominal" INTEGER NOT NULL,
    "kodeVerifikasi" TEXT NOT NULL,
    "snapshotJson" JSONB NOT NULL,
    "catatan" TEXT,
    "dibuatOlehId" TEXT NOT NULL,
    "disetujuiOlehId" TEXT,
    "disetujuiAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BeritaAcara_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BeritaAcara_nomor_key" ON "BeritaAcara"("nomor");
CREATE INDEX "BeritaAcara_dapurId_periodeId_idx" ON "BeritaAcara"("dapurId", "periodeId");

ALTER TABLE "BeritaAcara"
    ADD CONSTRAINT "BeritaAcara_dapurId_fkey" FOREIGN KEY ("dapurId") REFERENCES "DapurInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "BeritaAcara_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "BeritaAcara_dibuatOlehId_fkey" FOREIGN KEY ("dibuatOlehId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "BeritaAcara_disetujuiOlehId_fkey" FOREIGN KEY ("disetujuiOlehId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "LpdhPeriode" (
    "id" TEXT NOT NULL,
    "nomor" TEXT NOT NULL,
    "dapurId" TEXT NOT NULL,
    "periodeId" TEXT NOT NULL,
    "status" "StatusLpdh" NOT NULL DEFAULT 'DRAF',
    "totalPmSps" INTEGER NOT NULL DEFAULT 0,
    "totalBahanBaku" INTEGER NOT NULL DEFAULT 0,
    "totalOperasional" INTEGER NOT NULL DEFAULT 0,
    "totalRelawan" INTEGER NOT NULL DEFAULT 0,
    "totalInsentif" INTEGER NOT NULL DEFAULT 0,
    "totalBelanja" INTEGER NOT NULL DEFAULT 0,
    "jumlahNota" INTEGER NOT NULL DEFAULT 0,
    "jumlahNotaTelat" INTEGER NOT NULL DEFAULT 0,
    "kodeVerifikasi" TEXT NOT NULL,
    "catatan" TEXT,
    "disusunOlehId" TEXT NOT NULL,
    "difinalisasiOlehId" TEXT,
    "difinalisasiAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LpdhPeriode_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LpdhPeriode_nomor_key" ON "LpdhPeriode"("nomor");
CREATE UNIQUE INDEX "LpdhPeriode_dapurId_periodeId_key" ON "LpdhPeriode"("dapurId", "periodeId");
CREATE INDEX "LpdhPeriode_periodeId_status_idx" ON "LpdhPeriode"("periodeId", "status");

ALTER TABLE "LpdhPeriode"
    ADD CONSTRAINT "LpdhPeriode_dapurId_fkey" FOREIGN KEY ("dapurId") REFERENCES "DapurInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "LpdhPeriode_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "LpdhPeriode_disusunOlehId_fkey" FOREIGN KEY ("disusunOlehId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "LpdhPeriode_difinalisasiOlehId_fkey" FOREIGN KEY ("difinalisasiOlehId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
