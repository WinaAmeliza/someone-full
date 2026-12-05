# someOne — Paket Terpadu (Frontend + Backend + Database)

Aplikasi **someOne** (Ruang Curhat & Deep Talk Anonim), Capstone Kelompok 7,
Teknik Informatika, Universitas Malikussaleh.

Paket ini sudah **tersambung**: frontend memanggil backend asli (bukan
simulasi), dan dua pengguna asli yang sama-sama klik "Cari Lawan Bicara"
akan dipertemukan server lalu bisa chat real-time selama 45 menit.

> Panduan ini ditulis pelan-pelan untuk pemula. Ikuti langkah 0 sampai 6
> secara berurutan. Kalau mentok di satu langkah, jangan loncat — baca
> lagi langkah itu, lalu tanya ke tim.

---

## 1. Isi paket ini

```
someone-full/
├── README.md               <- file yang sedang kamu baca
├── frontend/
│   └── index.html          <- tampilan web (satu file, warna merah hati #7B1E26,
│                               web biasa lebar penuh, menu Beranda/Obrolan/
│                               Jelajahi/Premium/Profil, onboarding 3 langkah)
└── backend/
    ├── package.json        <- library: express, pg, redis, socket.io, jsonwebtoken
    ├── .env.example        <- contoh isi file .env (JANGAN diedit langsung)
    ├── schema.sql          <- semua tabel database (ERD Tahap 3)
    ├── README.md           <- panduan backend yang lebih detail
    └── src/
        ├── server.js       <- pintu masuk: Express + Socket.io + menyajikan frontend
        ├── config/         <- koneksi PostgreSQL (db.js) & Redis (redis.js)
        ├── middleware/     <- cek token JWT + peran (auth.js)
        ├── utils/          <- moderasi PII & logika token 2/hari
        ├── routes/         <- API REST (auth, token, matching, sesi, pesan,
        │                      laporan, premium, moderator)
        └── socket/chat.js  <- matching antrean Redis + chat real-time
```

Tidak ada `node_modules/` dan tidak ada file `.env` di paket ini — sengaja.
Kamu yang membuatnya sendiri di langkah 2 dan 3.

---

## 2. Langkah 0 — Install alatnya dulu (cukup sekali)

1. **Node.js** — download di [nodejs.org](https://nodejs.org), pilih versi
   LTS (misal 20.x). Setelah install, buka terminal dan cek:
   ```bash
   node -v
   npm -v
   ```
   Kalau muncul angka versinya, berarti berhasil.
2. **VS Code** — download di
   [code.visualstudio.com](https://code.visualstudio.com).
3. **Git** (opsional tapi disarankan) — download di
   [git-scm.com](https://git-scm.com).

---

## 3. Langkah 1 — Buka paket ini di VS Code

```bash
cd someone-full
code .
```

---

## 4. Langkah 2 — Install library backend

Di terminal, di dalam folder `backend`:

```bash
cd backend
npm install
```

Tunggu sampai selesai. Folder `node_modules/` akan muncul — itu normal,
jangan dihapus dan jangan di-upload ke GitHub.

---

## 5. Langkah 3 — Buat file `.env`

Masih di folder `backend`:

```bash
cp .env.example .env
# Kalau di Windows CMD:  copy .env.example .env
```

Lalu buka file `.env` dan isi 3 hal ini:

| Isi | Contoh lokal | Contoh online |
|---|---|---|
| `DATABASE_URL` | `postgres://postgres:password@localhost:5432/someone` | Connection string dari Supabase / Neon |
| `REDIS_URL` | `redis://localhost:6379` | URL dari Railway / Upstash |
| `JWT_SECRET` | string acak yang panjang | Buat dengan `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

Yang lain (`PORT=3000`, `SESSION_DURATION_MINUTES=45`,
`FREE_TOKENS_PER_DAY=2`, `PREMIUM_PRICE_IDR=15000`) sudah benar,
tidak perlu diubah.

> Jangan pernah mengunggah file `.env` ke GitHub. Isinya rahasia.

---

## 6. Langkah 4 — Buat database (PostgreSQL)

Pilih **salah satu**:

**A. PostgreSQL di laptop sendiri** — install PostgreSQL, buat database
bernama `someone`, lalu jalankan:

```bash
psql "postgres://postgres:password@localhost:5432/someone" -f schema.sql
# atau, kalau DATABASE_URL sudah diisi di .env:
npm run db:setup
```

**B. Supabase / Neon (gratis, tanpa install)** — buat project gratis,
buka SQL Editor, salin seluruh isi `schema.sql`, lalu Run. Setelah itu
salin connection string-nya ke `DATABASE_URL` di `.env`.

File `schema.sql` aman dijalankan ulang. Tabel yang dibuat: Topik (6 topik
di-seed: Relasi, Karier, Kesehatan Mental, Keluarga, Perkuliahan,
Diri Sendiri), Pengguna, Token, Langganan, Sesi_Chat, Pesan, Laporan,
Blokir, Swipe, Permintaan_Reveal.

---

## 7. Langkah 5 — Jalankan Redis

Matching antar pengguna memakai antrean Redis. Pilih **salah satu**:

**A. Redis di laptop sendiri** — install Redis, lalu jalankan
`redis-server` (biarkan terminalnya tetap terbuka).

**B. Upstash / Railway (gratis)** — buat database Redis gratis, salin
URL-nya ke `REDIS_URL` di `.env`.

> Kalau Redis belum jalan, server tetap menyala, tapi matching tidak
> akan menemukan lawan bicara. Server akan menulis peringatan
> "Redis belum tersambung" di terminal — itu tandanya Redis yang
> harus dinyalakan, bukan servernya yang rusak.

---

## 8. Langkah 6 — Jalankan server (backend + frontend sekaligus)

Masih di folder `backend`:

```bash
npm run dev
```

Kalau berhasil, terminal menampilkan:

```
[server] someOne backend jalan di http://localhost:3000
```

Lalu buka browser ke:

```
http://localhost:3000
```

Frontend langsung terbuka dari alamat yang sama — **tidak perlu
Live Server terpisah**. Cek juga `http://localhost:3000/health`:
harus menampilkan `{"ok":true,"service":"someone-backend",...}`.

> Jangan buka `frontend/index.html` dengan double-click (file://).
> Kalau dibuka begitu, browser memblokir panggilan API dan aplikasi
> akan memberi tahu kamu untuk membuka lewat `http://localhost:3000`.

---

## 9. Cara tes dengan 2 akun (paling penting!)

Tes ini membuktikan matching-nya nyata, bukan simulasi:

1. Buka **Browser A** (misal Chrome) ke `http://localhost:3000`,
   daftar akun 1 (misal `wina@email.com`, alias `Wina_01`).
2. Buka **Browser B** (misal Firefox, atau jendela Incognito Chrome)
   ke `http://localhost:3000`, daftar akun 2
   (misal `bismi@email.com`, alias `Bismi_02`).
   > Harus 2 browser berbeda (atau 1 biasa + 1 Incognito), karena
   > login disimpan per browser.
3. Di **kedua** browser: pilih peran (satu Talker, satu Listener),
   pilih topik yang **sama** (misal Kesehatan Mental), lalu klik
   **Cari Lawan Bicara** di keduanya.
4. Keduanya harus masuk ke ruang chat yang sama, dengan nama alias
   lawan bicara yang benar, dan timer 45:00 berjalan.
5. Kirim pesan dari akun 1 — harus muncul di akun 2, dan sebaliknya.
6. Coba kirim `WA aku 081234567890` — pesan harus **diblokir**
   moderasi dan tidak sampai ke lawan bicara.
7. Cek token: setelah 1 sesi dimulai, saldo masing-masing berkurang
   dari 2 menjadi 1 (lihat Beranda → Token Sesi Hari Ini).
8. Coba tombol Laporkan di ruang chat, lalu cek Panel Moderator
   (akun moderator — lihat bawah).

Kalau langkah 4 tidak terjadi (salah satu terus "Mencari lawan
bicara…"), periksa: apakah kedua akun memilih topik yang sama?
Apakah Redis sudah jalan? Apakah keduanya menekan tombol cari
dalam waktu yang berdekatan?

---

## 10. Cara kerja matching & chat (ringkas)

```
Kamu klik "Cari Lawan Bicara"
  -> Frontend kirim event Socket.io 'cari_lawan' { id_topik }
  -> Backend cek token (premium? kalau bukan, saldo harus > 0)
  -> Kamu masuk antrean Redis (satu antrean per topik)
  -> Ada orang lain di antrean yang sama? Ya -> potong 1 token
     tiap pihak, buat Sesi_Chat (45 menit), kirim 'sesi_dimulai'
     ke kedua socket
  -> Kalian masuk 1 ruangan chat (WebSocket)
  -> Kamu kirim 'kirim_pesan' -> server cek moderasi DULU
       -> bersih? simpan ke tabel Pesan, teruskan sebagai 'pesan_baru'
       -> ada nomor HP/email? simpan sebagai bukti, kirim
          'pesan_diblokir' ke pengirim, TIDAK diteruskan
  -> 45 menit habis -> server kirim 'sesi_berakhir', sesi 'selesai'
```

Endpoint REST yang dipakai frontend (semua butuh header
`Authorization: Bearer <token JWT>` kecuali register/login):

| Endpoint | Fungsi |
|---|---|
| `POST /api/auth/register` · `POST /api/auth/login` | FR-01 |
| `GET /api/tokens/saldo` · `GET /api/tokens/topik` | FR-04, FR-02 |
| `GET /api/sessions` · `GET /api/sessions/:id` | FR-03 daftar & riwayat sesi |
| `POST /api/sessions/:id/akhiri` · `POST .../reveal` | FR-03, FR-07 reveal 2 arah |
| `POST /api/messages` | FR-03 + FR-05 (cadangan kalau socket putus) |
| `POST /api/reports` · `POST /api/reports/blokir` | FR-06 |
| `GET /api/premium/status` · `POST /api/premium/aktifkan` | FR-07 |
| `GET /api/premium/swipe/saya` · `POST /api/premium/swipe` | FR-07 |
| `GET /api/moderator/laporan` · `GET /api/moderator/statistik` | FR-06 |
| `POST /api/moderator/laporan/:id/putuskan` | FR-06 |

---

## 11. Akun moderator

Akun yang baru daftar selalu berperan `user` biasa. Untuk membuka
Panel Moderator, ubah peran salah satu akun di database:

```sql
UPDATE Pengguna SET peran = 'moderator' WHERE email = 'wina@email.com';
```

Lalu login ulang dengan akun itu — tombol Panel Moderator di Profil
akan terbuka. Akun `admin` bisa mengubah peran pengguna lain lewat
`POST /api/moderator/pengguna/:id/peran`.

---

## 12. Deploy (biar bisa dibuka orang lain)

Singkatnya (detail ada di README backend):

1. Upload folder ini ke GitHub (jangan sertakan `node_modules/` dan `.env`).
2. **Backend** → Railway / Render: sambungkan repo GitHub, isi
   variabel `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` di dashboardnya.
3. **Database** → Supabase / Neon (PostgreSQL) dan Upstash (Redis):
   gratis untuk tugas kuliah.
4. **Frontend** — tidak perlu di-deploy terpisah: backend sudah
   menyajikan `frontend/index.html` dari alamat yang sama, jadi
   cukup buka alamat backend-nya (misal `https://someone.up.railway.app`).

---

## 13. Apa yang masih belum / masih manual (jujur)

- **Pembayaran premium masih aktivasi manual.** `POST /api/premium/aktifkan`
  mengaktifkan premium seketika tanpa pembayaran, untuk keperluan
  presentasi. Pembayaran sungguhan (QRIS / payment gateway) tidak
  ada di Tahap 3 — untuk produksi, ganti endpoint ini dengan
  webhook dari payment gateway pilihan tim.
- **Tidak ada pendengar simulasi lagi.** Kalau tidak ada pengguna lain
  yang sedang mencari dengan topik yang sama, layar akan menampilkan
  status "Mencari lawan bicara…" sampai ada lawan atau sampai kamu
  menekan "Batalkan Pencarian". Ini perilaku yang benar untuk aplikasi
  nyata — untuk demo presentasi, pastikan 2 akun online bersamaan
  (lihat langkah tes di atas).
- **Laporan menandai sesi sebagai 'dilaporkan'.** Sesuai route backend,
  setelah kamu mengirim laporan, sesi itu ditandai `dilaporkan` di
  database. Chat di sesi itu bisa berhenti berfungsi setelah laporan
  dikirim — itu perilaku backend yang sudah ada sejak awal, bukan
  bug frontend.
- **Indikator "sedang mengetik"** di ruang chat hanya transisi tampilan
  sesaat sebelum pesan asli lawan bicara muncul — bukan mengetik
  palsu dan bukan balasan buatan. Isi pesannya selalu dari pengguna
  asli.
- **Uji end-to-end penuh belum dilakukan di VM ini**, karena VM ini
  tidak punya PostgreSQL dan Redis. Yang sudah diverifikasi di sini:
  semua file JS lolos `node --check`; server menyala dan
  `GET /health` mengembalikan `{"ok":true,...}`; frontend tersaji di
  `/` dengan judul yang benar; `GET /api/tokens/saldo` tanpa token
  menolak dengan 401; `POST /api/auth/register` tanpa database
  gagal dengan rapi (error 500 tertangani) dan server tetap hidup.
  Uji 2 akun sampai ketemu dan chat **harus** dilakukan di laptop
  tim setelah langkah 4–5 selesai (lihat "Cara tes dengan 2 akun").

---

## 14. Kalau ada error

| Gejala | Kemungkinan penyebab |
|---|---|
| `DATABASE_URL belum diisi` saat `npm run dev` | File `.env` belum dibuat / belum diisi (langkah 3) |
| `Redis belum tersambung` di terminal | Redis belum jalan (langkah 5) — matching tidak akan menemukan lawan |
| `Token tidak ditemukan` / kembali ke halaman login | Token JWT kedaluwarsa atau `.env` `JWT_SECRET` berubah — login ulang |
| Terus "Mencari lawan bicara…" | Tidak ada pengguna lain di antrean topik yang sama, atau Redis mati |
| `Gagal mendaftar. Coba lagi.` | Database belum dibuat / `DATABASE_URL` salah (langkah 4) |
| Halaman putih saat dibuka lewat file | Buka lewat `http://localhost:3000`, bukan double-click file HTML |
