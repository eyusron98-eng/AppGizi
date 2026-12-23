-- Tambah penanda wajib ganti kata sandi saat login pertama
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
