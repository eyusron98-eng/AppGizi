# Panduan Deploy Gratis AppGizi SPPG (Vercel + Neon PostgreSQL + Google Drive)

Panduan ini membantu Anda mempublikasikan **AppGizi SPPG** agar memiliki **URL internet permanen gratis** (contoh: `https://appgizi-sppg.vercel.app`) yang dapat dibuka oleh seluruh tim Ahli Gizi (AG), Kepala SPPG, dan Dapur dari HP maupun laptop.

---

## Langkah 1 — Buat Database PostgreSQL Gratis di Neon (2 Menit)
1. Buka [https://neon.tech](https://neon.tech) → login dengan akun GitHub Anda.
2. Klik **Create Project** → beri nama `appgizi-sppg` → pilih region terdekat (`Singapore / ap-southeast-1`) → klik **Create**.
3. Salin **Connection String** (format: `postgresql://neondb_owner:...@ep-xxx.aws.neon.tech/neondb?sslmode=require`).
4. Simpan sementara — ini adalah nilai `DATABASE_URL` Anda.

*(Alternatif gratis lain: [Supabase](https://supabase.com) → gunakan Session/Transaction Pooler URI).*

---

## Langkah 2 — Buat Google Service Account Gratis untuk Membaca Folder Menu Drive (4 Menit)
Agar server Vercel dapat membaca langsung folder Google Drive Menu Anda (`1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG`) secara aman dan otomatis:

1. Buka [Google Cloud Console](https://console.cloud.google.com/) → buat project baru bernama `AppGizi-SPPG` (gratis, tanpa kartu kredit).
2. Di menu kiri pilih **APIs & Services → Library**, lalu klik **Enable** pada 2 API berikut:
   - **Google Drive API**
   - **Google Sheets API**
3. Di menu kiri pilih **IAM & Admin → Service Accounts** → klik **Create Service Account**:
   - Nama: `appgizi-reader`
   - Klik **Create and Continue** → klik **Done**.
4. Klik email service account yang baru dibuat (contoh: `appgizi-reader@appgizi-sppg.iam.gserviceaccount.com`):
   - Masuk ke tab **Keys** → **Add Key → Create new key → JSON** → file `.json` akan terunduh.
   - Buka file `.json` tersebut dengan Notepad/VSCode; catat 2 nilai:
     - `client_email` → untuk `GOOGLE_SERVICE_ACCOUNT_EMAIL`
     - `private_key` (mulai `-----BEGIN PRIVATE KEY-----` sampai `-----END PRIVATE KEY-----\n`) → untuk `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`
5. **Bagikan Folder Google Drive Menu ke Service Account (Sangat Penting!):**
   - Buka folder Google Drive induk Anda: https://drive.google.com/drive/folders/1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG
   - Klik kanan folder **Menu** → **Share / Bagikan**.
   - Masukkan email `client_email` Service Account di atas → pilih peran **Viewer (Pelihat)** → klik **Share** (tidak perlu centang *Notify people*).
   - Selesai! Otomatis seluruh subfolder dapur (`Cipaku 2`, `Cipeujeuh 2`, `Mekarsari`, `Sukamukti`) beserta spreadsheet di dalamnya bisa dibaca otomatis oleh AppGizi.

---

## Langkah 3 — Deploy ke Vercel Gratis (2 Menit)
1. Buka [https://vercel.com](https://vercel.com) → login dengan akun GitHub Anda.
2. Klik **Add New → Project** → pilih repositori **`eyusron98-eng/AppGizi`** → klik **Import**.
3. Buka bagian **Environment Variables** lalu tambahkan variabel berikut:

| Name | Value |
| :--- | :--- |
| `DATABASE_URL` | Connection String PostgreSQL dari Neon (Langkah 1) |
| `JWT_SECRET` | String acak panjang (misal: `appgizi-sppg-rahasia-2026-aman-982341`) |
| `GOOGLE_DRIVE_MENU_FOLDER_ID` | `1PUmMn8SyISrASb_YN-UlJCy1uo7lh4OG` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Nilai `client_email` dari file JSON (Langkah 2) |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Nilai `private_key` dari file JSON (Langkah 2) |

4. Klik **Deploy** → tunggu ~1–2 menit sampai selesai. Anda langsung mendapatkan link publik seperti `https://app-gizi-xxx.vercel.app`!

---

## Langkah 4 — Inisialisasi Tabel & Seed 4 SPPG Asli ke Database Neon (1 Menit)
Cukup jalankan **1 kali saja** dari terminal di laptop/komputer Anda (atau GitHub Codespaces) menggunakan `DATABASE_URL` Neon Anda:

```bash
git clone https://github.com/eyusron98-eng/AppGizi.git
cd AppGizi
npm install
DATABASE_URL="PASTE_CONNECTION_STRING_NEON_DISINI" npm run db:push
DATABASE_URL="PASTE_CONNECTION_STRING_NEON_DISINI" npm run db:seed
```

Perintah di atas otomatis membuat seluruh tabel dan mengisi:
- 4 SPPG & Dapur asli (`Cipaku 2`, `Cipeujeuh 2`, `Mekarsari`, `Sukamukti`)
- 85+ Bahan Pangan TKPI/DKBM/ING + Satuan URT
- 8 Kelompok Sasaran AKG Permenkes No. 28/2019
- Akun RBAC (Admin Pusat, Kepala SPPG, Ahli Gizi per SPPG, Operator Dapur, Auditor)

---

## Langkah 5 — Login & Mulai Pakai
1. Buka URL Vercel Anda (`https://...vercel.app`).
2. Login dengan `admin@appgizi.id` (kata sandi awal: `password123`) atau akun Ahli Gizi masing-masing SPPG.
3. Buka menu **Menu Drive & Konfirmasi AG** → pilih folder dapur → pilih spreadsheet periode → konfirmasi gizi setiap harinya!
