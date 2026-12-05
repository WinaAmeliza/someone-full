// Koneksi PostgreSQL — satu pool untuk seluruh aplikasi.
// DATABASE_URL dibaca dari file .env (lihat .env.example).
const { Pool } = require('pg');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL belum diisi di file .env. Lihat .env.example.');
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase / Neon / Railway memakai SSL. Di lokal, SSL dimatikan
  // otomatis karena DATABASE_URL lokal tidak mengandung "sslmode".
  ssl: /sslmode=require/i.test(process.env.DATABASE_URL)
    ? { rejectUnauthorized: false }
    : false,
  max: 10,
});

pool.on('error', (err) => {
  console.error('[db] Kesalahan pool PostgreSQL:', err.message);
});

module.exports = pool;
