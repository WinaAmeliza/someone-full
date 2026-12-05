// FR-06: Laporkan dan blokir pengguna.
// POST /api/reports            { id_pesan?, id_sesi, alasan, catatan? }
//      alasan: 'hate_speech' | 'bullying' | 'pelecehan' | 'spam' | 'lainnya'
//      Laporan masuk antrean moderator (status 'baru').
// POST /api/reports/blokir     { id_diblokir } — blokir pengguna,
//      supaya tidak dicocokkan lagi dengan kita di matching.
// GET  /api/reports/saya       -> laporan yang pernah saya buat.
const express = require('express');
const pool = require('../config/db');
const { auth } = require('../middleware/auth');

const router = express.Router();

const ALASAN_VALID = ['hate_speech', 'bullying', 'pelecehan', 'spam', 'lainnya'];

router.post('/', auth, async (req, res) => {
  const { id_pesan, id_sesi, alasan, catatan } = req.body || {};

  if (!ALASAN_VALID.includes(alasan)) {
    return res.status(400).json({ error: 'Alasan tidak valid.', alasan_valid: ALASAN_VALID });
  }
  if (!id_sesi) {
    return res.status(400).json({ error: 'id_sesi wajib diisi.' });
  }

  try {
    // Pastikan pelapor adalah peserta sesi yang dilaporkan.
    const sesi = await pool.query(
      `SELECT id_pengguna_a, id_pengguna_b FROM Sesi_Chat
       WHERE id_sesi = $1 AND (id_pengguna_a = $2 OR id_pengguna_b = $2)`,
      [id_sesi, req.user.id_pengguna]
    );
    if (sesi.rows.length === 0) {
      return res.status(404).json({ error: 'Sesi tidak ditemukan.' });
    }

    // Kalau id_pesan diisi, pastikan pesan itu memang dari sesi ini.
    if (id_pesan) {
      const pesan = await pool.query(
        'SELECT id_pesan FROM Pesan WHERE id_pesan = $1 AND id_sesi = $2',
        [id_pesan, id_sesi]
      );
      if (pesan.rows.length === 0) {
        return res.status(400).json({ error: 'Pesan tidak ditemukan di sesi ini.' });
      }
    }

    const hasil = await pool.query(
      `INSERT INTO Laporan (id_pesan, id_pelapor, alasan, catatan, status)
       VALUES ($1, $2, $3, $4, 'baru')
       RETURNING id_laporan, id_pesan, id_pelapor, alasan, catatan, status`,
      [id_pesan || null, req.user.id_pengguna, alasan, catatan || null]
    );

    // Tandai sesi sebagai 'dilaporkan' supaya moderator mudah menemukannya.
    await pool.query(
      "UPDATE Sesi_Chat SET status = 'dilaporkan' WHERE id_sesi = $1 AND status = 'aktif'",
      [id_sesi]
    );

    return res.status(201).json({
      laporan: hasil.rows[0],
      pesan: 'Laporan terkirim dan masuk antrean moderator.',
    });
  } catch (err) {
    console.error('[reports]', err);
    return res.status(500).json({ error: 'Gagal mengirim laporan.' });
  }
});

router.post('/blokir', auth, async (req, res) => {
  const { id_diblokir } = req.body || {};
  if (!id_diblokir) {
    return res.status(400).json({ error: 'id_diblokir wajib diisi.' });
  }
  if (Number(id_diblokir) === req.user.id_pengguna) {
    return res.status(400).json({ error: 'Tidak bisa memblokir diri sendiri.' });
  }

  try {
    await pool.query(
      `INSERT INTO Blokir (id_pemblokir, id_diblokir)
       VALUES ($1, $2) ON CONFLICT (id_pemblokir, id_diblokir) DO NOTHING`,
      [req.user.id_pengguna, id_diblokir]
    );
    return res.json({ ok: true, pesan: 'Pengguna diblokir. Kamu tidak akan dicocokkan lagi dengannya.' });
  } catch (err) {
    console.error('[reports/blokir]', err);
    return res.status(500).json({ error: 'Gagal memblokir pengguna.' });
  }
});

router.get('/saya', auth, async (req, res) => {
  try {
    const hasil = await pool.query(
      `SELECT id_laporan, id_pesan, alasan, catatan, status, putusan
       FROM Laporan WHERE id_pelapor = $1 ORDER BY id_laporan DESC`,
      [req.user.id_pengguna]
    );
    return res.json({ laporan: hasil.rows });
  } catch (err) {
    console.error('[reports/saya]', err);
    return res.status(500).json({ error: 'Gagal mengambil laporan saya.' });
  }
});

module.exports = router;
