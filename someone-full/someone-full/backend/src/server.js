// Entry point backend someOne.
// Menjalankan:  npm run dev   (development, auto-restart)
//              npm start      (production)
// Server jalan di http://localhost:3000 (atau PORT di .env).
//
// Endpoint:
//   GET  /health                 -> cek server hidup
//   POST /api/auth/register      -> FR-01
//   POST /api/auth/login         -> FR-01
//   GET  /api/tokens/saldo       -> FR-04
//   GET  /api/tokens/topik       -> FR-02 (daftar topik)
//   GET  /api/matching/status   -> FR-02
//   POST /api/matching/batal     -> FR-02
//   GET  /api/sessions           -> FR-03
//   GET  /api/sessions/:id       -> FR-03
//   POST /api/sessions/:id/akhiri
//   POST /api/sessions/:id/reveal -> FR-07 (reveal 2 arah)
//   POST /api/messages           -> FR-03 + FR-05
//   POST /api/reports            -> FR-06
//   POST /api/reports/blokir     -> FR-06
//   GET  /api/reports/saya
//   GET  /api/premium/status     -> FR-07
//   POST /api/premium/aktifkan   -> FR-07
//   POST /api/premium/swipe      -> FR-07
//   GET  /api/premium/swipe/saya -> FR-07
//   GET  /api/moderator/laporan  -> FR-06 (moderator/admin)
//   POST /api/moderator/laporan/:id/putuskan
//   GET  /api/moderator/statistik
//   POST /api/moderator/pengguna/:id/peran (admin)
//
// Socket.io (chat real-time, FR-02 + FR-03):
//   Event dari frontend: 'cari_lawan', 'gabung_sesi',
//   'kirim_pesan', 'akhiri_sesi'
//   Event ke frontend: 'mencari_lawan', 'sesi_dimulai',
//   'pesan_baru', 'pesan_diblokir', 'sesi_berakhir',
//   'token_habis', 'gagal_matching'
require('dotenv').config();

const http = require('http');
const path = require('path');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const { connectRedis } = require('./config/redis');
const { daftarkanSocket } = require('./socket/chat');

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// Sajikan frontend (folder ../../frontend) dari alamat yang sama,
// jadi frontend dan backend cukup jalan di satu port saja.
// Buka http://localhost:3000 — tidak perlu Live Server terpisah.
// File index.html di folder frontend otomatis jadi halaman utama.
app.use(express.static(path.join(__dirname, '..', '..', 'frontend')));

// Health check — dipakai Railway/Render untuk mengecek server hidup.
app.get('/health', (req, res) => {
  res.json({ ok: true, service: 'someone-backend', waktu: new Date().toISOString() });
});

// Routes REST
app.use('/api/auth', require('./routes/auth'));
app.use('/api/tokens', require('./routes/tokens'));
app.use('/api/matching', require('./routes/matching'));
app.use('/api/sessions', require('./routes/sessions'));
app.use('/api/messages', require('./routes/messages'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/premium', require('./routes/premium'));
app.use('/api/moderator', require('./routes/moderator'));

// Fallback: semua GET di luar /api, /health, dan /socket.io
// dikembalikan ke frontend (index.html).
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
  res.sendFile(path.join(__dirname, '..', '..', 'frontend', 'index.html'));
});

// 404 untuk route yang tidak dikenal
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint tidak ditemukan.' });
});

// Error handler terakhir
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[server]', err);
  res.status(500).json({ error: 'Terjadi kesalahan di server.' });
});

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});
daftarkanSocket(io);

const PORT = Number(process.env.PORT || 3000);

async function mulai() {
  // Redis penting untuk matching, TETAPI server harus tetap menyala
  // walau Redis belum jalan — kalau tidak, pemula akan mengira
  // servernya rusak. Jadi: coba sambung maksimal 5 detik, kalau
  // gagal, nyalakan server dulu dan biarkan Redis menyusul
  // (client Redis akan terus mencoba tersambung di latar belakang).
  try {
    await Promise.race([
      connectRedis(),
      new Promise((_, tolak) =>
        setTimeout(() => tolak(new Error('Redis timeout 5 detik')), 5000)
      ),
    ]);
  } catch (err) {
    console.error('[server] Redis belum tersambung — matching tidak akan jalan sampai Redis hidup:', err.message);
  }
  server.listen(PORT, () => {
    console.log(`[server] someOne backend jalan di http://localhost:${PORT}`);
    console.log('[server] Cek kesehatan: GET /health');
  });
}

mulai();
