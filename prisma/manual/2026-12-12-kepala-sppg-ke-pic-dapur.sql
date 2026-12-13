-- Migrasi data: peran KEPALA_SPPG diganti PIC_DAPUR (modul keuangan).
-- JALANKAN MANUAL sebelum `prisma db push` dengan skema baru, setelah backup database.
-- Belum pernah dijalankan.

-- Langkah 1 (jalankan sendiri, lalu commit): tambahkan nilai enum baru.
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'PIC_DAPUR';

-- Langkah 2 (transaksi terpisah): pindahkan akun lama.
BEGIN;
SELECT id, email, name FROM "User" WHERE role = 'KEPALA_SPPG';
UPDATE "User" SET role = 'PIC_DAPUR' WHERE role = 'KEPALA_SPPG';
COMMIT;

-- Setelah ini `prisma db push` bisa menghapus KEPALA_SPPG dari enum.
-- Sesi lama yang masih membawa peran KEPALA_SPPG perlu login ulang.
