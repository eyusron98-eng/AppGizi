# AppGizi SPPG — Sistem Pencatatan, Perhitungan & Pelaporan Gizi Multi-SPPG

Platform web responsif (PWA) berbasis **Next.js (App Router) + TypeScript + PostgreSQL + Prisma** untuk perhitungan gizi otomatis dari spreadsheet menu Google Drive setiap dapur, konfirmasi harian oleh Ahli Gizi (AG), pencatatan dapur, dan pelaporan periodik multi-SPPG.

## Unit SPPG
- **SPPG Bandung Paseh Cipaku 2** (`CPK2`)
- **SPPG Bandung Pacet Cipeujeuh 2** (`CPJ2`)
- **SPPG Bandung Pacet Mekarsari 1** (`MKS`)
- **SPPG Wangisagara** (`WGS`, alias lama: Sukamukti)

## Fitur Utama
- **Menu Google Drive & Konfirmasi Harian AG (`/drive-sync`):**
  - Membaca struktur folder dapur → spreadsheet periode → tab tanggal harian dari Google Drive berdasarkan variabel lingkungan `GOOGLE_DRIVE_MENU_FOLDER_ID`.
  - Parsing otomatis **Porsi Besar (PB)** & **Porsi Kecil (PK)**, konversi satuan, estimasi serapan minyak, dan pencocokan bahan otomatis ke master **TKPI / DKBM / ING**.
- **Database Pangan Berjenjang (`/foods`):** Bahan pangan kurasi **TKPI Kemenkes**, **DKBM**, **Custom / Label ING Kemasan**, satuan **URT Indonesia**, dan **Import CSV**.
- **Kalkulator Gizi & Resep Standar (`/calculator`):** Input Berat Kotor (+BDD%), Berat Bersih, Berat Matang ($F_k$), URT, Serapan Minyak, scaling porsi, dan evaluasi `% AKG` (Permenkes No. 28/2019).
- **Sinkronisasi Excel `.xlsx` (`/excel-sync`):** Template `.xlsx`, pembaca multi-sheet, *Smart Column Mapper*, upsert ke PostgreSQL, dan ekspor 3-sheet.
- **Pencatatan Dapur (`/kitchen-logs`), Siklus Menu (`/menu-cycles`), Dashboard Analitik (`/`), & Laporan Periodik SPPG (`/reports`):** Ekspor **PDF A4 siap cetak** dan **Excel `.xlsx` multi-sheet**.

## Menjalankan Secara Lokal (Data Contoh)
1. Siapkan database lokal dan salin templat variabel lingkungan:
   ```bash
   docker compose up -d
   cp .env.example .env
   ```
2. Isi variabel wajib di `.env` (`DATABASE_URL`, `JWT_SECRET` minimal 32 karakter acak, dan `GOOGLE_DRIVE_MENU_FOLDER_ID` bila menguji Drive Sync).
3. Pasang dependensi, terapkan skema lokal, dan jalankan seed lokal:
   ```bash
   npm install
   npm run db:push
   npm run db:seed
   npm test
   npm run dev
   ```

## Keamanan Akun & Kata Sandi Awal
- Tidak ada kata sandi bawaan tetap di kode maupun dokumentasi.
- Saat `npm run db:seed` dijalankan **di terminal lokal**, skrip membangkitkan kata sandi acak unik per akun contoh baru dan mencetaknya **satu kali saja** di terminal lokal.
- Setiap akun baru (dari seed maupun form tambah pengguna Admin Pusat) ditandai wajib mengganti kata sandi saat login pertama melalui halaman `/ganti-sandi`.
