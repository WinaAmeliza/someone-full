// Sesi chat (FR-02, FR-03, FR-07 reveal).
// GET  /api/sessions            -> daftar sesi saya (aktif + riwayat)
// GET  /api/sessions/:id       -> detail 1 sesi + daftar pesan (hanya peserta)
// POST /api/sessions/:id/akhiri -> akhiri sesi (status 'selesai')
// POST /api/sessions/:id/reveal -> minta reveal identitas (FR-07)
//      Identitas hanya terbuka bila KEDUA pihak menyetujui.
//      Balasan: { status: 'menunggu' | 'disetujui' }.
//      Kalau sudah disetujui kedua pihak, balasan menyertakan
//      alias + email lawan bicara.
const express = require('express');
const pool = require('../config/db');
const { auth } = require('../middleware/auth');

const router = express.Router();

async function ambilSesiUntukUser(idSesi, idPengguna) {
  const hasil = await pool.query(
    `SELECT s.*, s.waktu_mulai AT TIME ZONE 'UTC' AS waktu_mulai_utc, a.alias AS alias_a, b.alias AS alias_b,
            t.nama AS nama_topik
     FROM Sesi_Chat s
     JOIN Pengguna a ON a.id_pengguna = s.id_pengguna_a
     JOIN Pengguna b ON b.id_pengguna = s.id_pengguna_b
     LEFT JOIN Topik t ON t.id_topik = s.id_topik
     WHERE s.id_sesi = $1 AND (s.id_pengguna_a = $2 OR s.id_pengguna_b = $2)`,
    [idSesi, idPengguna]
  );
  const row = hasil.rows[0] || null;
if (row) row.waktu_mulai = row.waktu_mulai_utc;
return row;
}

// GET /api/sessions
router.get('/', auth, async (req, res) => {
  try {
    const hasil = await pool.query(
      `SELECT s.id_sesi, s.waktu_mulai AT TIME ZONE 'UTC' AS waktu_mulai, s.durasi_menit, s.status,
              t.nama AS nama_topik,
              CASE WHEN s.id_pengguna_a = $1 THEN b.alias ELSE a.alias END AS alias_lawan
       FROM Sesi_Chat s
       JOIN Pengguna a ON a.id_pengguna = s.id_pengguna_a
       JOIN Pengguna b ON b.id_pengguna = s.id_pengguna_b
       LEFT JOIN Topik t ON t.id_topik = s.id_topik
       WHERE s.id_pengguna_a = $1 OR s.id_pengguna_b = $1
       ORDER BY s.waktu_mulai DESC
       LIMIT 50`,
      [req.user.id_pengguna]
    );
    return res.json({ sesi: hasil.rows });
  } catch (err) {
    console.error('[sessions/list]', err);
    return res.status(500).json({ error: 'Gagal mengambil daftar sesi.' });
  }
});

// GET /api/sessions/:id
router.get('/:id', auth, async (req, res) => {
  try {
    const sesi = await ambilSesiUntukUser(req.params.id, req.user.id_pengguna);
    if (!sesi) return res.status(404).json({ error: 'Sesi tidak ditemukan.' });

    const pesan = await pool.query(
      `SELECT id_pesan, id_pengirim, isi, status_moderasi, waktu_kirim
       FROM Pesan WHERE id_sesi = $1 ORDER BY waktu_kirim ASC`,
      [sesi.id_sesi]
    );

    const sayaA = sesi.id_pengguna_a === req.user.id_pengguna;
    const lawan = {
      id_pengguna: sayaA ? sesi.id_pengguna_b : sesi.id_pengguna_a,
      alias: sayaA ? sesi.alias_b : sesi.alias_a,
    };

    return res.json({
      sesi: {
        id_sesi: sesi.id_sesi,
        waktu_mulai: sesi.waktu_mulai,
        durasi_menit: sesi.durasi_menit,
        status: sesi.status,
        nama_topik: sesi.nama_topik,
      },
      lawan,
      pesan: pesan.rows,
    });
  } catch (err) {
    console.error('[sessions/detail]', err);
    return res.status(500).json({ error: 'Gagal mengambil detail sesi.' });
  }
});

// POST /api/sessions/:id/akhiri
router.post('/:id/akhiri', auth, async (req, res) => {
  try {
    const hasil = await pool.query(
      `UPDATE Sesi_Chat SET status = 'selesai'
       WHERE id_sesi = $1 AND (id_pengguna_a = $2 OR id_pengguna_b = $2)
         AND status = 'aktif'
       RETURNING id_sesi, status`,
      [req.params.id, req.user.id_pengguna]
    );
    if (hasil.rows.length === 0) {
      return res.status(404).json({ error: 'Sesi tidak ditemukan atau sudah selesai.' });
    }
    return res.json({ ok: true, sesi: hasil.rows[0] });
  } catch (err) {
    console.error('[sessions/akhiri]', err);
    return res.status(500).json({ error: 'Gagal mengakhiri sesi.' });
  }
});

// POST /api/sessions/:id/reveal — FR-07, reveal 2 arah.
router.post('/:id/reveal', auth, async (req, res) => {
  try {
    const sesi = await ambilSesiUntukUser(req.params.id, req.user.id_pengguna);
    if (!sesi) return res.status(404).json({ error: 'Sesi tidak ditemukan.' });

    // Reveal hanya untuk pengguna premium aktif.
    const premium = await pool.query(
      `SELECT 1 FROM Langganan
       WHERE id_pengguna = $1 AND status = 'aktif'
         AND mulai <= CURRENT_DATE AND berakhir >= CURRENT_DATE LIMIT 1`,
      [req.user.id_pengguna]
    );
    if (premium.rows.length === 0) {
      return res.status(403).json({ error: 'Reveal identitas hanya untuk pelanggan Premium.' });
    }

    await pool.query(
      `INSERT INTO Permintaan_Reveal (id_sesi, id_peminta, status)
       VALUES ($1, $2, 'menunggu')
       ON CONFLICT (id_sesi, id_peminta) DO NOTHING`,
      [sesi.id_sesi, req.user.id_pengguna]
    );

    const setuju = await pool.query(
      'SELECT COUNT(*)::int AS jumlah FROM Permintaan_Reveal WHERE id_sesi = $1 AND status = $2',
      [sesi.id_sesi, 'menunggu']
    );
    // Kedua pihak harus mengirim permintaan (2 baris 'menunggu').
    // Setelah itu, keduanya dianggap menyetujui.
    if (setuju.rows[0].jumlah < 2) {
      return res.json({ status: 'menunggu', pesan: 'Menunggu lawan bicara menyetujui reveal.' });
    }

    await pool.query(
      "UPDATE Permintaan_Reveal SET status = 'disetujui' WHERE id_sesi = $1",
      [sesi.id_sesi]
    );

    const sayaA = sesi.id_pengguna_a === req.user.id_pengguna;
    const lawanId = sayaA ? sesi.id_pengguna_b : sesi.id_pengguna_a;
    const lawan = await pool.query(
      'SELECT email, alias FROM Pengguna WHERE id_pengguna = $1',
      [lawanId]
    );
    return res.json({
      status: 'disetujui',
      lawan: lawan.rows[0],
      pesan: 'Kedua pihak setuju. Identitas terbuka.',
    });
  } catch (err) {
    console.error('[sessions/reveal]', err);
    return res.status(500).json({ error: 'Gagal memproses reveal.' });
  }
});

module.exports = router;
