-- ============================================================
-- someOne — Skema Database PostgreSQL
-- Capstone Kelompok 7, Teknik Informatika Unimal
-- Sesuai ERD Tahap 3 (Analisis dan Desain Sistem).
-- Dirancang hingga 3NF: tidak ada atribut berulang dan
-- tidak ada data turunan yang disimpan ganda.
--
-- Cara menjalankan (pilih salah satu):
--   1. psql "postgres://postgres:password@localhost:5432/someone" -f schema.sql
--   2. npm run db:setup   (butuh DATABASE_URL di .env)
--   3. Buka file ini di pgAdmin / Supabase SQL Editor, lalu Run.
-- File ini aman dijalankan ulang (IF NOT EXISTS).
-- ============================================================

-- ------------------------------------------------------------
-- Tabel: Topik
-- Topik deep talk. Sesuai Tahap 3: Relasi, Karier,
-- Kesehatan Mental, Keluarga, Perkuliahan, Diri Sendiri.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Topik (
    id_topik   SERIAL PRIMARY KEY,
    nama       VARCHAR(50) NOT NULL UNIQUE
);

INSERT INTO Topik (nama) VALUES
    ('Relasi'),
    ('Karier'),
    ('Kesehatan Mental'),
    ('Keluarga'),
    ('Perkuliahan'),
    ('Diri Sendiri')
ON CONFLICT (nama) DO NOTHING;

-- ------------------------------------------------------------
-- Tabel: Pengguna
-- NFR-01: autentikasi + role (user / moderator / admin)
-- dan anonimitas data. Email unik, password hanya disimpan
-- dalam bentuk hash (bcrypt), tidak pernah plaintext.
-- Alias = nama panggilan anonim, bukan nama asli.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Pengguna (
    id_pengguna    SERIAL PRIMARY KEY,
    email          VARCHAR(100) NOT NULL UNIQUE,
    password_hash  VARCHAR(255) NOT NULL,
    alias          VARCHAR(50) NOT NULL,
    peran          VARCHAR(20) NOT NULL DEFAULT 'user'
                   CHECK (peran IN ('user', 'moderator', 'admin')),
    status_premium BOOLEAN NOT NULL DEFAULT FALSE,
    dibuat_pada    TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pengguna_email ON Pengguna (email);
CREATE INDEX IF NOT EXISTS idx_pengguna_peran ON Pengguna (peran);

-- ------------------------------------------------------------
-- Tabel: Token
-- FR-04: 2 token gratis/hari. Satu baris = saldo token
-- seorang pengguna pada satu tanggal.
-- sumber: 'harian' (reset tiap 00:00), 'beli', 'bonus'.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Token (
    id_token    SERIAL PRIMARY KEY,
    id_pengguna INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    jumlah      INT NOT NULL DEFAULT 0 CHECK (jumlah >= 0),
    sumber      VARCHAR(20) NOT NULL DEFAULT 'harian'
                CHECK (sumber IN ('harian', 'beli', 'bonus')),
    tanggal     DATE NOT NULL DEFAULT CURRENT_DATE,
    UNIQUE (id_pengguna, tanggal, sumber)
);

CREATE INDEX IF NOT EXISTS idx_token_pengguna_tanggal
    ON Token (id_pengguna, tanggal);

-- ------------------------------------------------------------
-- Tabel: Langganan
-- FR-07: Premium Rp15.000/bulan. Chat tanpa batas,
-- reveal identitas 2 arah, swipe to match.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Langganan (
    id_langganan SERIAL PRIMARY KEY,
    id_pengguna  INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    mulai        DATE NOT NULL DEFAULT CURRENT_DATE,
    berakhir     DATE NOT NULL,
    status       VARCHAR(20) NOT NULL DEFAULT 'aktif'
                 CHECK (status IN ('aktif', 'berakhir', 'batal'))
);

CREATE INDEX IF NOT EXISTS idx_langganan_pengguna_status
    ON Langganan (id_pengguna, status);

-- ------------------------------------------------------------
-- Tabel: Sesi_Chat
-- FR-02 + FR-03: satu sesi mempertemukan dua pengguna
-- (id_pengguna_a dan id_pengguna_b). id_topik boleh NULL
-- untuk matching acak. durasi_menit = 45 (Tahap 3).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Sesi_Chat (
    id_sesi        SERIAL PRIMARY KEY,
    id_pengguna_a  INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    id_pengguna_b  INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    id_topik       INT REFERENCES Topik (id_topik) ON DELETE SET NULL,
    waktu_mulai    TIMESTAMP NOT NULL DEFAULT NOW(),
    durasi_menit   INT NOT NULL DEFAULT 45 CHECK (durasi_menit > 0),
    status         VARCHAR(20) NOT NULL DEFAULT 'aktif'
                   CHECK (status IN ('aktif', 'selesai', 'dilaporkan')),
    CHECK (id_pengguna_a <> id_pengguna_b)
);

CREATE INDEX IF NOT EXISTS idx_sesi_pengguna_a ON Sesi_Chat (id_pengguna_a, status);
CREATE INDEX IF NOT EXISTS idx_sesi_pengguna_b ON Sesi_Chat (id_pengguna_b, status);
CREATE INDEX IF NOT EXISTS idx_sesi_topik ON Sesi_Chat (id_topik);

-- ------------------------------------------------------------
-- Tabel: Pesan
-- FR-03 + FR-05: isi pesan + hasil moderasi.
-- status_moderasi: 'lolos' (diteruskan), 'disensor'
-- (kata kasar diganti ***, tetap diteruskan),
-- 'diblokir' (mengandung PII/kontak, tidak diteruskan).
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Pesan (
    id_pesan        BIGSERIAL PRIMARY KEY,
    id_sesi         INT NOT NULL REFERENCES Sesi_Chat (id_sesi) ON DELETE CASCADE,
    id_pengirim     INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    isi             TEXT NOT NULL,
    status_moderasi VARCHAR(20) NOT NULL DEFAULT 'lolos'
                    CHECK (status_moderasi IN ('lolos', 'disensor', 'diblokir')),
    waktu_kirim     TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pesan_sesi_waktu
    ON Pesan (id_sesi, waktu_kirim);
CREATE INDEX IF NOT EXISTS idx_pesan_moderasi
    ON Pesan (status_moderasi, waktu_kirim);

-- ------------------------------------------------------------
-- Tabel: Laporan
-- FR-06: laporkan pengguna (hate speech / bullying).
-- id_pesan boleh NULL kalau laporan dibuat dari sesi
-- tanpa menunjuk satu pesan tertentu.
-- id_peninjau NULL sebelum ditinjau moderator.
-- Putusan moderator: peringatan, blokir, atau tolak laporan.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Laporan (
    id_laporan  SERIAL PRIMARY KEY,
    id_pesan    BIGINT REFERENCES Pesan (id_pesan) ON DELETE SET NULL,
    id_pelapor  INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    id_peninjau INT REFERENCES Pengguna (id_pengguna) ON DELETE SET NULL,
    alasan      VARCHAR(50) NOT NULL
                CHECK (alasan IN ('hate_speech', 'bullying', 'pelecehan', 'spam', 'lainnya')),
    catatan     TEXT,
    status      VARCHAR(20) NOT NULL DEFAULT 'baru'
                CHECK (status IN ('baru', 'diproses', 'selesai')),
    putusan     VARCHAR(20) CHECK (putusan IN ('peringatan', 'blokir', 'tolak'))
);

CREATE INDEX IF NOT EXISTS idx_laporan_status ON Laporan (status);
CREATE INDEX IF NOT EXISTS idx_laporan_pelapor ON Laporan (id_pelapor);
CREATE INDEX IF NOT EXISTS idx_laporan_peninjau ON Laporan (id_peninjau);

-- ------------------------------------------------------------
-- Tabel: Blokir
-- FR-06 (pendukung Laporan): daftar pengguna yang diblokir
-- oleh pengguna lain. Bukan bagian ERD Tahap 3, tetapi
-- diperlukan agar "blokir" benar-benar mencegah matching
-- ulang dengan orang yang sama. Satu baris = satu relasi
-- blokir satu arah.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Blokir (
    id_blokir    SERIAL PRIMARY KEY,
    id_pemblokir INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    id_diblokir  INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    dibuat_pada  TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (id_pemblokir, id_diblokir),
    CHECK (id_pemblokir <> id_diblokir)
);

CREATE INDEX IF NOT EXISTS idx_blokir_pemblokir ON Blokir (id_pemblokir);
CREATE INDEX IF NOT EXISTS idx_blokir_diblokir ON Blokir (id_diblokir);

-- ------------------------------------------------------------
-- Tabel: Swipe dan Permintaan_Reveal
-- FR-07 (Should, belum masuk ERD Tahap 3 — ditambahkan
-- di sini karena diperlukan agar fitur premium di dokumen
-- Tahap 3 bisa berjalan; strukturnya mengikuti pola yang
-- sama dengan tabel lain).
-- Swipe: kartu minat & gaya cerita tanpa foto. Match
-- terjadi saat kedua pengguna saling swipe kanan.
-- Permintaan_Reveal: identitas hanya terbuka bila DUA
-- belah pihak setuju — bukan sepihak.
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Swipe (
    id_swipe     SERIAL PRIMARY KEY,
    id_pemberi   INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    id_penerima  INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    arah         VARCHAR(10) NOT NULL CHECK (arah IN ('kanan', 'kiri')),
    dibuat_pada  TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (id_pemberi, id_penerima),
    CHECK (id_pemberi <> id_penerima)
);

CREATE INDEX IF NOT EXISTS idx_swipe_pemberi ON Swipe (id_pemberi);
CREATE INDEX IF NOT EXISTS idx_swipe_penerima ON Swipe (id_penerima);

CREATE TABLE IF NOT EXISTS Permintaan_Reveal (
    id_permintaan SERIAL PRIMARY KEY,
    id_sesi      INT NOT NULL REFERENCES Sesi_Chat (id_sesi) ON DELETE CASCADE,
    id_peminta   INT NOT NULL REFERENCES Pengguna (id_pengguna) ON DELETE CASCADE,
    status       VARCHAR(20) NOT NULL DEFAULT 'menunggu'
                 CHECK (status IN ('menunggu', 'disetujui', 'ditolak')),
    dibuat_pada  TIMESTAMP NOT NULL DEFAULT NOW(),
    UNIQUE (id_sesi, id_peminta)
);

CREATE INDEX IF NOT EXISTS idx_reveal_sesi ON Permintaan_Reveal (id_sesi, status);
