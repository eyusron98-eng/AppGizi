-- Tahap 3: Buku Nota Dapur SPPG & Bukti Privat (acuan kamus-data.md Bagian 8 & 10)
-- Non-breaking: menambahkan peran AKUNTAN_SPPG dan PETUGAS_BELANJA ke UserRole,
-- serta tabel Nota (tanpa hapus, koreksi = baris baru) dan NotaBukti (privat).

ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'AKUNTAN_SPPG';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'PETUGAS_BELANJA';

CREATE TYPE "JenisNota" AS ENUM ('RUTIN', 'TAMBAHAN');
CREATE TYPE "StatusNota" AS ENUM ('DRAF', 'FINAL', 'KOREKSI');

CREATE TABLE "Nota" (
    "id" TEXT NOT NULL,
    "noNota" TEXT NOT NULL,
    "tglBelanja" TIMESTAMP(3) NOT NULL,
    "tglInput" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isTelat" BOOLEAN NOT NULL DEFAULT false,
    "selisihHariInput" INTEGER NOT NULL DEFAULT 0,
    "periodeId" TEXT NOT NULL,
    "dapurId" TEXT NOT NULL,
    "pemasokId" TEXT NOT NULL,
    "bahanId" TEXT,
    "posBiayaId" TEXT NOT NULL,
    "uraian" TEXT NOT NULL,
    "qty" DOUBLE PRECISION NOT NULL,
    "satuan" TEXT NOT NULL,
    "hargaSatuan" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "jenis" "JenisNota" NOT NULL DEFAULT 'RUTIN',
    "pencatatId" TEXT NOT NULL,
    "pencatatPeran" TEXT NOT NULL,
    "status" "StatusNota" NOT NULL DEFAULT 'DRAF',
    "koreksiDariId" TEXT,
    "koreksiDariNoNota" TEXT,
    "alasanKoreksi" TEXT,
    "keterangan" TEXT,
    "idempotencyKey" TEXT,
    "importBatchId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Nota_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Nota_noNota_key" ON "Nota"("noNota");
CREATE UNIQUE INDEX "Nota_idempotencyKey_key" ON "Nota"("idempotencyKey");
CREATE INDEX "Nota_dapurId_periodeId_tglBelanja_idx" ON "Nota"("dapurId", "periodeId", "tglBelanja");
CREATE INDEX "Nota_dapurId_status_idx" ON "Nota"("dapurId", "status");
CREATE INDEX "Nota_dapurId_isTelat_idx" ON "Nota"("dapurId", "isTelat");
CREATE INDEX "Nota_pemasokId_idx" ON "Nota"("pemasokId");
CREATE INDEX "Nota_posBiayaId_idx" ON "Nota"("posBiayaId");
CREATE INDEX "Nota_koreksiDariId_idx" ON "Nota"("koreksiDariId");
CREATE INDEX "Nota_importBatchId_idx" ON "Nota"("importBatchId");

ALTER TABLE "Nota"
    ADD CONSTRAINT "Nota_periodeId_fkey" FOREIGN KEY ("periodeId") REFERENCES "Periode"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Nota_dapurId_fkey" FOREIGN KEY ("dapurId") REFERENCES "DapurInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Nota_pemasokId_fkey" FOREIGN KEY ("pemasokId") REFERENCES "Pemasok"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Nota_bahanId_fkey" FOREIGN KEY ("bahanId") REFERENCES "BahanInduk"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Nota_posBiayaId_fkey" FOREIGN KEY ("posBiayaId") REFERENCES "PosBiaya"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Nota_pencatatId_fkey" FOREIGN KEY ("pencatatId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "Nota_koreksiDariId_fkey" FOREIGN KEY ("koreksiDariId") REFERENCES "Nota"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "NotaBukti" (
    "id" TEXT NOT NULL,
    "notaId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotaBukti_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "NotaBukti_notaId_idx" ON "NotaBukti"("notaId");

ALTER TABLE "NotaBukti"
    ADD CONSTRAINT "NotaBukti_notaId_fkey" FOREIGN KEY ("notaId") REFERENCES "Nota"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "NotaBukti_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
