// Koneksi Redis — dipakai untuk antrean matching (FR-02).
// REDIS_URL dibaca dari file .env (lihat .env.example).
// Kalau Redis belum jalan, server tetap bisa start, tetapi
// matching real-time tidak akan bekerja sampai Redis tersambung.
const { createClient } = require('redis');

if (!process.env.REDIS_URL) {
  throw new Error('REDIS_URL belum diisi di file .env. Lihat .env.example.');
}

const redis = createClient({ url: process.env.REDIS_URL });

redis.on('error', (err) => {
  console.error('[redis] Kesalahan Redis:', err.message);
});

redis.on('connect', () => {
  console.log('[redis] Tersambung ke Redis');
});

async function connectRedis() {
  if (!redis.isOpen) {
    await redis.connect();
  }
  return redis;
}

module.exports = { redis, connectRedis };
