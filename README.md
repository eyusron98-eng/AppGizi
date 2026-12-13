# AppGizi SPPG — Sistem Pencatatan, Perhitungan & Pelaporan Gizi Multi-SPPG

Platform web responsif (PWA) berbasis **Next.js (App Router) + TypeScript + PostgreSQL + Prisma** untuk perhitungan gizi otomatis dari spreadsheet menu Google Drive setiap dapur, konfirmasi harian oleh Ahli Gizi (AG), pencatatan dapur, dan pelaporan periodik multi-SPPG.

## Unit SPPG Terdaftar
- **SPPG Cipaku 2** (`SPPG-CPK-02` — Dapur Cipaku 2)
- **SPPG Cipeujeuh 2** (`SPPG-CPJ-02` — Dapur Cipeujeuh 2)
- **SPPG Mekarsari** (`SPPG-MKS-01` — Dapur Mekarsari)
- **SPPG Sukamukti** (`SPPG-SKM-01` — Dapur Sukamukti)

## Fitur Utama
- **Menu Google Drive & Konfirmasi Harian AG (`/drive-sync`):**
  - Membaca langsung struktur folder dapur → spreadsheet periode → tab tanggal harian dari Google Drive.
  - Parsing otomatis **Porsi Besar (PB)** & **Porsi Kecil (PK)**, jumlah porsi, anggaran, konversi satuan (`pcs` → gram, estimasi serapan minyak), dan pencocokan bahan otomatis ke master **TKPI / DKBM / ING**.
  - Pelacakan progres konfirmasi per hari (`✓ Terkonfirmasi`) + tombol *Lanjut ke Hari Berikutnya* + pencegahan duplikasi saat konfirmasi ulang.
- **Database Pangan Berjenjang (`/foods`):** 85+ bahan pangan kurasi **TKPI Kemenkes**, **DKBM**, **Custom / Label ING Kemasan**, satuan **URT Indonesia**, dan **Import CSV**.
- **Kalkulator Gizi & Resep Standar (`/calculator`):** Input Berat Kotor (+BDD%), Berat Bersih, Berat Matang ($F_k$), URT, Serapan Minyak, scaling porsi, panel transparansi rumus, dan evaluasi `% AKG` (Permenkes No. 28/2019) untuk 8 kelompok sasaran MBG.
- **Sinkronisasi Excel `.xlsx` (`/excel-sync`):** Template `.xlsx` siap unduh, pembaca multi-sheet, *Smart Column Mapper*, upsert ke PostgreSQL, dan export penuh 3-sheet.
- **Pencatatan Dapur (`/kitchen-logs`), Siklus Menu (`/menu-cycles`), Dashboard Analitik (`/`), & Laporan Periodik SPPG (`/reports`):** Export **PDF A4 siap cetak** (Kop SPPG & blok tanda tangan) dan **Excel `.xlsx` multi-sheet**.

## Menjalankan Secara Lokal
```bash
docker compose up -d
cp .env.example .env
npm install
npm run db:push
npm run db:seed
npm test
npm run dev
```

## Akun Demo dan Admin Pertama
Seed ikut berjalan di build produksi, dan repo ini publik, jadi seed **tidak** membuat akun
apa pun kecuali `SEED_DEMO_PASSWORD` diatur (minimal 12 karakter). Akun yang sudah ada tidak
pernah diubah oleh seed.

- **Lokal:** atur `SEED_DEMO_PASSWORD` di `.env`, lalu jalankan `npm run db:seed`. Semua akun
  di bawah memakai kata sandi itu.
- **Produksi baru (database kosong):** belum ada admin yang bisa masuk. Untuk membuat admin
  pertama, jalankan seed sekali dari komputer sendiri terhadap database produksi dengan
  `SEED_DEMO_PASSWORD` sementara, masuk sebagai `admin@appgizi.id`, segera ganti kata
  sandinya, nonaktifkan akun demo lain lewat menu Pengguna di Modul Keuangan, dan jangan simpan
  `SEED_DEMO_PASSWORD` di pengaturan Vercel.

| Role | Email | Cakupan |
| :--- | :--- | :--- |
| Admin Pusat | `admin@appgizi.id` | Seluruh SPPG & Master |
| PIC Dapur | `pic.cipaku@appgizi.id` | SPPG Cipaku 2 |
| Ahli Gizi (AG) | `ag.cipaku@appgizi.id` | SPPG Cipaku 2 |
| Ahli Gizi (AG) | `ag.cipeujeuh@appgizi.id` | SPPG Cipeujeuh 2 |
| Ahli Gizi (AG) | `ag.mekarsari@appgizi.id` | SPPG Mekarsari |
| Ahli Gizi (AG) | `ag.sukamukti@appgizi.id` | SPPG Sukamukti |
| Operator Dapur | `dapur.cipaku@appgizi.id` | Dapur Cipaku 2 |
| Auditor | `auditor@appgizi.id` | Read-only Pusat |

Mengubah peran sebuah akun membuat sesi akun itu berakhir; pemiliknya perlu masuk lagi.
