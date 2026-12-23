# Panduan Deploy AppGizi SPPG (Vercel + PostgreSQL + Google Drive)

Panduan ini menjelaskan langkah publikasi **AppGizi SPPG** dengan tetap menjaga seluruh kredensial, rahasia, dan ID sumber daya di **Environment Variables** (bukan di repositori publik).

---

## Langkah 1 — Siapkan Database PostgreSQL
1. Buat database PostgreSQL (misalnya Neon atau Supabase) pada region terdekat.
2. Catat connection string PostgreSQL untuk diisi ke variabel lingkungan `DATABASE_URL`.
3. Jangan jalankan migrasi atau seed ke database produksi secara otomatis saat preview build (`vercel.json` hanya menjalankan `prisma generate && next build`). Terapkan migrasi secara sadar setelah backup database selesai.

---

## Langkah 2 — Siapkan Koneksi Google Drive & Sheets (Read-Only)
1. Di Google Cloud Console, aktifkan **Google Drive API** dan **Google Sheets API**.
2. Buat **Service Account** dengan akses **Viewer (Pelihat)** pada folder induk menu Google Drive Anda.
3. Simpan nilai berikut di tempat aman untuk dimasukkan ke Environment Variables:
   - `GOOGLE_DRIVE_MENU_FOLDER_ID`: ID folder induk menu Google Drive Anda (diambil dari segmen akhir URL folder Drive).
   - `GOOGLE_SERVICE_ACCOUNT_EMAIL`: nilai `client_email` dari berkas kunci JSON Service Account.
   - `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY`: nilai `private_key` dari berkas kunci JSON Service Account.

---

## Langkah 3 — Atur Environment Variables di Vercel
Pada pengaturan proyek Vercel (**Settings → Environment Variables**), isi variabel berikut tanpa menyimpannya di git:

| Variabel | Keterangan |
| :--- | :--- |
| `DATABASE_URL` | Connection string PostgreSQL |
| `JWT_SECRET` | String acak kriptografis minimal 32 karakter (wajib) |
| `GOOGLE_DRIVE_MENU_FOLDER_ID` | ID folder induk menu Google Drive |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Email Service Account (untuk folder privat) |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | Private key Service Account |

---

## Langkah 4 — Pengelolaan Akun Awal
- Akun tidak lagi menggunakan kata sandi bawaan tetap.
- Untuk lingkungan lokal/uji baru, `npm run db:seed` menghasilkan kata sandi acak unik per akun dan mencetaknya sekali di terminal lokal saja (tidak pernah dicetak pada log build Vercel/CI).
- Saat pengguna masuk untuk pertama kalinya, aplikasi mewajibkan penggantian kata sandi melalui `/ganti-sandi` sebelum menu utama atau API lainnya dapat diakses.
- Jika menambahkan akun baru melalui menu **SPPG, Dapur & Pengguna**, gunakan tombol **Acak Sandi** untuk membuat kata sandi awal yang unik bagi setiap pengguna.
