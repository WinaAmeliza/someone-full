// FR-02: Pencocokan acak atau per topik (REST pendamping Socket.io).
// Alur nyata matching ada di src/socket/chat.js (antrean Redis).
// Route di sini untuk: melihat antrean saya, dan membatalkan antrean.
// Frontend memakai Socket.io untuk 'cari_lawan' — lihat README
// bagian "Cara kerja matching" untuk alur lengkapnya.
//
// GET    /api/matching/status   -> { sedang_mencari, id_topik }
// POST   /api/matching/batal    -> keluar dari antrean
const express = require('express');
const { auth } = require('../middleware/auth');
const { redis } = require('../config/redis');

const router = express.Router();

function kunciAntrean(idTopik) {
  // Antrean per topik; id_topik null = acak -> kunci 'acak'
  return `someone:antrean:${idTopik || 'acak'}`;
}

router.get('/status', auth, async (req, res) => {
  try {
    const topik = await require('../config/db').query(
      'SELECT id_topik, nama FROM Topik ORDER BY id_topik'
    );
    const status = [];
    for (const t of topik.rows) {
      const posisi = await redis.lPos(kunciAntrean(t.id_topik), String(req.user.id_pengguna));
      if (posisi !== null) status.push({ id_topik: t.id_topik, nama: t.nama, posisi });
    }
    const posisiAcak = await redis.lPos(kunciAntrean(null), String(req.user.id_pengguna));
    if (posisiAcak !== null) status.push({ id_topik: null, nama: 'Acak', posisi: posisiAcak });

    return res.json({ sedang_mencari: status.length > 0, antrean: status });
  } catch (err) {
    console.error('[matching/status]', err);
    return res.status(500).json({ error: 'Gagal memeriksa status antrean.' });
  }
});

router.post('/batal', auth, async (req, res) => {
  try {
    const { id_topik } = req.body || {};
    // Hapus dari antrean topik yang diminta, atau dari semua antrean
    // kalau id_topik tidak dikirim.
    const pool = require('../config/db');
    const daftar = id_topik
      ? [{ id_topik }]
      : (await pool.query('SELECT id_topik FROM Topik')).rows;
    let dihapus = 0;
    for (const t of daftar) {
      dihapus += await redis.lRem(kunciAntrean(t.id_topik), 0, String(req.user.id_pengguna));
    }
    dihapus += await redis.lRem(kunciAntrean(null), 0, String(req.user.id_pengguna));
    return res.json({ ok: true, dihapus });
  } catch (err) {
    console.error('[matching/batal]', err);
    return res.status(500).json({ error: 'Gagal membatalkan antrean.' });
  }
});

module.exports = router;
