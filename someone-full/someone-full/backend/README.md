# someOne — Backend

Backend aplikasi **someOne** (Ruang Curhat & Deep Talk), Capstone Kelompok 7,
Teknik Informatika, Universitas Malikussaleh.

Backend ini yang membuat web someOne bisa dipakai **beneran antar pengguna
asli**, bukan simulasi: dua orang yang sama-sama klik "Cari Lawan Bicara"
akan dipertemukan oleh server, lalu bisa chat real-time selama 45 menit.

> Panduan ini ditulis pelan-pelan untuk pemula. Ikuti langkah 0 sampai 6
> secara berurutan. Kalau mentok di satu langkah, jangan loncat — baca
> lagi langkah itu, lalu tanya ke tim.

---

## 1. Gambaran besar (baca dulu, 2 menit)

Web someOne punya 3 bagian:

| Bagian | Tugasnya | Siapa (Tahap 3) |
|---|---|---|
| **Frontend** | Tampilan yang dilihat pengguna (login, beranda, chat) | Wina & Munadia |
| **Backend** (folder ini) | Otaknya: login, token, matching, chat, moderasi, laporan | Bismi |
| **Database** | Tempat menyimpan semua data (PostgreSQL + Redis) | Cut Ulfa |

Alur saat 2 orang chat beneran:

```
Kamu klik "Cari Lawan Bicara"
  -> Backend cek token kamu (masih ada? kalau 0, ditolak)
  -> Kamu masuk antrean Redis
  -> Ada orang lain di antrean yang sama? Ya -> dibuat Sesi_Chat (45 menit)
  -> Kalian berdua masuk 1 ruangan chat (WebSocket)
  -> Kamu kirim pesan -> server cek moderasi dulu
     -> bersih? diteruskan ke lawan bicara
     -> ada nomor HP/email? DIBLOKIR, tidak diteruskan
  -> 45 menit habis -> sesi ditutup otomatis
```

---

## 2. Langkah 0 — Install alatnya dulu

Di laptop masing-masing (cukup sekali):

1. **Node.js** — download di [nodejs.org](https://nodejs.org), pilih versi
   LTS (angka genap, misal 20.x). Setelah install, buka terminal / PowerShell
   dan cek:
   ```bash
   node -v
   npm -v
   ```
   Kalau muncul angka versinya, berarti berhasil.
2. **VS Code** — download di [code.visualstudio.com](https://code.visualstudio.com).
3. **Git** (opsional tapi disarankan) — download di
   [git-scm.com](https://git-scm.com).

---

## 3. Langkah 1 — Buka project ini di VS Code

```bash
# Kalau project ini sudah di-copy ke laptop kamu:
cd someone-backend
code .
```

Struktur foldernya:

```
someone-backend/
├── package.json          # daftar library + perintah npm start / npm run dev
├── .env.example          # contoh isi file .env (JANGAN diedit langsung)
├── .env                  # <- kamu buat sendiri dari .env.example (langkah 3)
├── schema.sql            # semua tabel database (ERD Tahap 3)
├── README.md             # file yang sedang kamu baca ini
└── src/
    ├── server.js         # pintu masuk: Express + Socket.io
    ├── config/
    │   ├── db.js         # koneksi PostgreSQL
    │   └── redis.js      # koneksi Redis
    ├── middleware/
    │   └── auth.js       # cek token JWT + peran user/moderator/admin
    ├── utils/
    │   ├── moderation.js # deteksi nomor HP, email, kontak luar, kata kasar
    │   └── tokens.js     # logika 2 token/hari + premium
    ├── routes/           # API REST (satu file per fitur)
    │   ├── auth.js       # FR-01 register/login
    │   ├── tokens.js     # FR-04 saldo token + daftar topik
    │   ├── matching.js   # FR-02 status/batal antrean
    │   ├── sessions.js   # FR-03 daftar sesi + FR-07 reveal 2 arah
    │   ├── messages.js   # FR-03 + FR-05 kirim pesan (REST)
    │   ├── reports.js    # FR-06 lapor + blokir
    │   ├── premium.js    # FR-07 langganan + swipe to match
    │   └── moderator.js  # FR-06 panel moderator + UC-09 kelola peran
    └── socket/
        └── chat.js       # FR-02 matching antrean Redis + FR-03 chat real-time
```

---

## 4. Langkah 2 — Install library

Di terminal, di dalam folder `someone-backend`:

```bash
npm install
```

Tunggu sampai selesai. Folder `node_modules/` akan muncul — itu normal,
jangan dihapus dan jangan di-upload ke GitHub.

---

## 5. Langkah 3 — Buat file `.env`

```bash
# Windows (PowerShell) / Mac / Linux, di folder someone-backend:
cp .env.example .env
# Kalau di Windows CMD:  copy .env.example .env
```

Lalu buka file `.env` di VS Code dan isi. Untuk **coba di laptop sendiri**
(development lokal), isinya seperti ini:

```env
PORT=3000
DATABASE_URL=postgres://postgres:password@localhost:5432/someone
REDIS_URL=redis://localhost:6379
JWT_SECRET=ganti-dengan-string-acak-yang-panjang-minimal-32-karakter
JWT_EXPIRES_IN=7d
PREMIUM_PRICE_IDR=15000
SESSION_DURATION_MINUTES=45
FREE_TOKENS_PER_DAY=2
```

> ⚠️ `JWT_SECRET` wajib diganti dengan string acak yang panjang.
> Buat dengan perintah ini di terminal:
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```
> Tempel hasilnya ke `JWT_SECRET`. File `.env` **tidak boleh** di-upload
> ke GitHub (sudah ada di `.gitignore`).

---

## 6. Langkah 4 — Buat database PostgreSQL

### Pilihan A — PostgreSQL di laptop sendiri (paling gampang untuk latihan)

1. Install PostgreSQL dari [postgresql.org/download](https://www.postgresql.org/download/).
   Saat install, catat password yang kamu buat untuk user `postgres`.
2. Buka **psql** atau **pgAdmin**, buat database:
   ```sql
   CREATE DATABASE someone;
   ```
3. Jalankan skema (tabel-tabel ERD Tahap 3):
   ```bash
   psql "postgres://postgres:password@localhost:5432/someone" -f schema.sql
   ```
   Ganti `password` dengan password PostgreSQL kamu.
   Atau, kalau `DATABASE_URL` di `.env` sudah benar:
   ```bash
   npm run db:setup
   ```
4. Cek tabelnya sudah ada:
   ```bash
   psql "postgres://postgres:password@localhost:5432/someone" -c "\dt"
   ```
   Harusnya muncul: `Topik, Pengguna, Token, Langganan, Sesi_Chat, Pesan,
   Laporan, Blokir, Swipe, Permintaan_Reveal`.

### Pilihan B — Database online (untuk deploy, tanpa install)

Pakai **Supabase** (gratis) atau **Neon**:

1. Buat project di Supabase → buka **SQL Editor**.
2. Copy-paste seluruh isi `schema.sql` ke sana, klik **Run**.
3. Buka **Project Settings → Database**, salin **Connection string**
   (mode Session / `postgres://...`), tempel ke `DATABASE_URL` di `.env`.

---

## 7. Langkah 5 — Jalankan Redis

Redis dipakai untuk **antrean matching** (FR-02). Tanpa Redis, login dan
API lain tetap jalan, tapi matching tidak akan menemukan lawan bicara.

### Di laptop sendiri

- **Mac:** `brew install redis && brew services start redis`
- **Linux:** `sudo apt install redis-server && sudo service redis-server start`
- **Windows:** install Redis via WSL (`wsl --install`, lalu di dalam WSL:
  `sudo apt install redis-server`), atau pakai Redis Cloud gratis
  (lihat Pilihan B di bawah).

Cek Redis hidup atau tidak:

```bash
redis-cli ping
# Jawaban yang benar: PONG
```

### Tanpa install (online)

Buat Redis gratis di **Upstash** atau **Railway**, salin URL-nya
(misal `rediss://default:xxx@...upstash.io:6379`), tempel ke `REDIS_URL`
di `.env`.

---

## 8. Langkah 6 — Jalankan server

```bash
# Mode development (otomatis restart kalau file diubah):
npm run dev

# Mode biasa:
npm start
```

Kalau berhasil, terminal menampilkan:

```
[redis] Tersambung ke Redis
[server] someOne backend jalan di http://localhost:3000
[server] Cek kesehatan: GET /health
```

Cek di browser: buka `http://localhost:3000/health`.
Harusnya muncul `{"ok": true, "service": "someone-backend", ...}`.

### Kalau server tidak jalan, cek ini dulu (paling sering)

| Pesan error | Artinya | Perbaiki |
|---|---|---|
| `DATABASE_URL belum diisi` | File `.env` belum dibuat / belum diisi | Langkah 3 |
| `password authentication failed` | Password PostgreSQL di `DATABASE_URL` salah | Perbaiki `DATABASE_URL` |
| `connect ECONNREFUSED 5432` | PostgreSQL belum jalan | Nyalakan PostgreSQL |
| `Redis belum tersambung` | Redis belum jalan | Langkah 5 (server tetap jalan, tapi matching tidak bekerja) |
| `JWT_SECRET` kosong | `.env` belum diisi | Langkah 3 |

---

## 9. Cara tes dengan 2 akun (paling penting!)

Ini cara membuktikan chat-nya beneran antar 2 orang asli:

1. Jalankan server (`npm run dev`).
2. Buka **2 browser yang berbeda** (misal Chrome biasa + Chrome Incognito),
   atau 2 tab dengan 2 profil browser yang berbeda. Jangan 2 tab biasa
   dalam 1 browser yang sama — token login-nya akan tercampur.
3. Di browser 1, daftar akun A:
   ```bash
   curl -X POST http://localhost:3000/api/auth/register \
     -H "Content-Type: application/json" \
     -d '{"email":"a@contoh.id","password":"rahasia123","alias":"Pagi_12"}'
   ```
   Simpan `token` dari balasannya.
   (Atau daftar lewat frontend — lihat bagian "Menghubungkan frontend".)
4. Di browser 2, daftar akun B dengan email dan alias yang berbeda.
5. Hubungkan Socket.io dari frontend (lihat bawah), lalu:
   - Akun A klik **Cari Lawan Bicara** (topik Relasi).
   - Akun B klik **Cari Lawan Bicara** (topik Relasi juga).
   - Keduanya harus mendapat event `sesi_dimulai` dengan `id_sesi` yang sama.
6. Akun A kirim pesan `Halo, aku lagi capek banget hari ini`.
   Akun B harus langsung menerima event `pesan_baru`.
7. Akun A kirim pesan berisi nomor HP, misal `WA aku 081234567890`.
   Pesan itu harus **diblokir**: akun A menerima `pesan_diblokir`,
   akun B **tidak** menerima apa-apa.
8. Cek saldo token: `GET /api/tokens/saldo` (dengan header
   `Authorization: Bearer <token>`). Setelah 1 sesi, saldo harus
   berkurang dari 2 menjadi 1.

### Tes cepat pakai curl (tanpa frontend)

```bash
# 1. Daftar (lakukan 2x dengan email berbeda, simpan token masing-masing)
curl -X POST http://localhost:3000/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"a@contoh.id","password":"rahasia123","alias":"Pagi_12"}'

# 2. Login
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"a@contoh.id","password":"rahasia123"}'

# 3. Cek saldo token (ganti TOKEN_A dengan token dari langkah 1/2)
curl http://localhost:3000/api/tokens/saldo \
  -H "Authorization: Bearer TOKEN_A"

# 4. Lihat daftar topik
curl http://localhost:3000/api/tokens/topik \
  -H "Authorization: Bearer TOKEN_A"

# 5. Aktifkan premium (untuk tes reveal & swipe)
curl -X POST http://localhost:3000/api/premium/aktifkan \
  -H "Authorization: Bearer TOKEN_A" \
  -H "Content-Type: application/json" -d '{"bulan":1}'
```

---

## 10. Menghubungkan frontend

Frontend (file HTML / React milik Wina & Munadia) harus:

1. **Login / daftar** ke `POST /api/auth/login` atau `/register`,
   simpan `token` yang didapat (misal di `localStorage`).
2. **Setiap request API** menyertakan header:
   ```
   Authorization: Bearer <token>
   ```
3. **Chat real-time** memakai Socket.io:
   ```js
   import { io } from 'socket.io-client';
   const socket = io('http://localhost:3000', {
     auth: { token: tokenJwt }
   });

   // Cari lawan bicara (id_topik null = acak)
   socket.emit('cari_lawan', { id_topik: 1 });

   // Server membalas salah satu dari ini:
   socket.on('mencari_lawan', () => { /* tampilkan "Mencari..." */ });
   socket.on('sesi_dimulai', (sesi) => { /* buka ruang chat, mulai timer 45 menit */ });
   socket.on('token_habis', () => { /* tampilkan ajakan upgrade Premium */ });

   // Kirim pesan
   socket.emit('kirim_pesan', { id_sesi: sesi.id_sesi, isi: 'Halo!' });

   // Terima pesan
   socket.on('pesan_baru', (pesan) => { /* tampilkan di chat */ });
   socket.on('pesan_diblokir', (info) => { /* tampilkan "Pesan diblokir: ..." */ });
   socket.on('sesi_berakhir', () => { /* tutup chat, tampilkan "Sesi selesai" */ });
   ```
4. **Ganti URL backend** saat deploy: `http://localhost:3000` diganti
   dengan URL backend yang sudah di-deploy (lihat bagian Deploy).

Daftar endpoint lengkap ada di komentar paling atas `src/server.js`.

---

## 11. Deploy singkat (biar bisa dibuka orang lain)

### Backend — Railway atau Render (pilih salah satu)

1. Upload folder ini ke GitHub (repo baru, **jangan** sertakan file `.env`).
2. Di Railway / Render, buat **New Project → Deploy from GitHub**,
   pilih repo ini.
3. Isi **Environment Variables** di dashboard Railway/Render dengan
   isi yang sama seperti `.env` (tapi `DATABASE_URL` dan `REDIS_URL`
   diisi URL dari Supabase/Neon dan Upstash/Railway Redis — jangan
   `localhost`).
4. Start Command: `npm start`. Port: biarkan platform yang mengatur
   (kode sudah membaca `PORT` dari environment).
5. Salin URL backend-nya, misal `https://someone-backend.up.railway.app`,
   lalu ganti URL di frontend dari `http://localhost:3000` ke URL itu.

### Database online

- **PostgreSQL:** Supabase / Neon (gratis). Jalankan `schema.sql`
  di SQL Editor mereka (lihat Langkah 4 Pilihan B).
- **Redis:** Upstash / Railway Redis (gratis). Salin URL-nya ke `REDIS_URL`.

### Frontend

Upload file HTML / project React ke **Netlify** atau **Vercel**
(drag-and-drop folder juga bisa). Jangan lupa ganti URL backend
di kode frontend ke URL backend yang sudah di-deploy.

---

## 12. Akun moderator (untuk demo ke dosen)

Akun yang daftar lewat `/api/auth/register` selalu dibuat dengan peran
`user`. Untuk membuat akun moderator/admin untuk demo:

**Cara 1 — lewat database (paling gampang):**

```sql
-- Daftar dulu lewat aplikasi, lalu jalankan ini di psql / Supabase:
UPDATE Pengguna SET peran = 'moderator' WHERE email = 'moderator@contoh.id';
-- atau 'admin' untuk peran admin.
```

**Cara 2 — lewat API (harus sudah ada 1 admin):**

```bash
curl -X POST http://localhost:3000/api/moderator/pengguna/2/peran \
  -H "Authorization: Bearer TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{"peran":"moderator"}'
```

Setelah itu, akun moderator bisa membuka:
`GET /api/moderator/laporan` dan `GET /api/moderator/statistik`.

---

## 13. Yang belum ada di backend ini (jujur, biar tidak kaget)

- **Pembayaran sungguhan** (QRIS / transfer / payment gateway).
  `POST /api/premium/aktifkan` adalah aktivasi manual untuk demo dan
  pengujian. Untuk produksi, ganti dengan webhook payment gateway.
- **Video call, group chat, dan konseling profesional** — memang di luar
  lingkup versi awal (Tahap 3).
- **Notifikasi push / email** — belum ada di Tahap 3.

---

## 14. Daftar endpoint (ringkas)

| Method | Endpoint | Fitur |
|---|---|---|
| POST | `/api/auth/register` | FR-01 daftar |
| POST | `/api/auth/login` | FR-01 login |
| GET | `/api/tokens/saldo` | FR-04 saldo token |
| GET | `/api/tokens/topik` | FR-02 daftar topik |
| GET | `/api/matching/status` | FR-02 status antrean |
| POST | `/api/matching/batal` | FR-02 batal antrean |
| GET | `/api/sessions` | FR-03 daftar sesi saya |
| GET | `/api/sessions/:id` | FR-03 detail sesi + pesan |
| POST | `/api/sessions/:id/akhiri` | FR-03 akhiri sesi |
| POST | `/api/sessions/:id/reveal` | FR-07 reveal 2 arah |
| POST | `/api/messages` | FR-03 + FR-05 kirim pesan (REST) |
| POST | `/api/reports` | FR-06 laporkan |
| POST | `/api/reports/blokir` | FR-06 blokir pengguna |
| GET | `/api/reports/saya` | FR-06 laporan saya |
| GET | `/api/premium/status` | FR-07 status premium |
| POST | `/api/premium/aktifkan` | FR-07 aktifkan premium |
| POST | `/api/premium/swipe` | FR-07 swipe to match |
| GET | `/api/premium/swipe/saya` | FR-07 kartu swipe |
| GET | `/api/moderator/laporan` | FR-06 antrean laporan |
| POST | `/api/moderator/laporan/:id/putuskan` | FR-06 putusan moderator |
| GET | `/api/moderator/statistik` | Statistik moderator |
| POST | `/api/moderator/pengguna/:id/peran` | UC-09 ubah peran (admin) |
| GET | `/health` | Cek server hidup |

Semua endpoint `/api/*` kecuali `/api/auth/*` butuh header
`Authorization: Bearer <token>`.

---

Selamat mencoba! Kalau server sudah jalan dan 2 akun bisa chat beneran,
berarti backend ini sudah bekerja. Langkah berikutnya: hubungkan dengan
frontend, lalu latihan presentasi.
