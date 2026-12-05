// Panel moderator / admin (FR-06 + NFR-01).
// Semua route di sini butuh login DAN peran 'moderator'/'admin'.
// UC-08 Tinjau laporan, UC-09 Kelola pengguna dan peran.
//
// GET  /api/moderator/laporan?status=baru
// POST /api/moderator/laporan/:id/putuskan  { putusan: 'peringatan'|'blokir'|'tolak' }
//      Putusan 'blokir' akan memblokir terlapor dari semua
//      pengguna (dicatat di tabel Blokir atas nama moderator)
//      dan menutup sesi yang dilaporkan.
// GET  /api/moderator/statistik
// POST /api/moderator/pengguna/:id/peran  { peran: 'user'|'moderator'|'admin' }
const express = require('express');
const pool = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

router.use(auth, requireRole('moderator', 'admin'));

router.get('/laporan', async (req, res) => {
  const status = req.query.status || null;
  try {
    const hasil = await pool.query(
      `SELECT l.id_laporan, l.id_pesan, l.alasan, l.catatan, l.status, l.putusan,
              l.id_pelapor, pl.alias AS alias_pelapor,
              p.isi AS isi_pesan, p.status_moderasi
       FROM Laporan l
       JOIN Pengguna pl ON pl.id_pengguna = l.id_pelapor
       LEFT JOIN Pesan p ON p.id_pesan = l.id_pesan
       WHERE ($1::text IS NULL OR l.status = $1)
       ORDER BY l.id_laporan DESC`,
      [status]
    );
    return res.json({ laporan: hasil.rows });
  } catch (err) {
    console.error('[moderator/laporan]', err);
    return res.status(500).json({ error: 'Gagal mengambil antrean laporan.' });
  }
});

router.post('/laporan/:id/putuskan', async (req, res) => {
  const { putusan } = req.body || {};
  if (!['peringatan', 'blokir', 'tolak'].includes(putusan)) {
    return res.status(400).json({ error: "putusan harus 'peringatan', 'blokir', atau 'tolak'." });
  }

  try {
    const laporan = await pool.query(
      'SELECT * FROM Laporan WHERE id_laporan = $1',
      [req.params.id]
    );
    if (laporan.rows.length === 0) {
      return res.status(404).json({ error: 'Laporan tidak ditemukan.' });
    }
    const lap = laporan.rows[0];
    if (lap.status === 'selesai') {
      return res.status(400).json({ error: 'Laporan ini sudah diputuskan.' });
    }

    await pool.query(
      `UPDATE Laporan
       SET status = 'selesai', putusan = $1, id_peninjau = $2
       WHERE id_laporan = $3`,
      [putusan, req.user.id_pengguna, lap.id_laporan]
    );

    // Kalau putusannya 'blokir', blokir pengirim pesan yang
    // dilaporkan dari semua pengguna: catat di tabel Blokir
    // dengan moderator sebagai pemblokir, dan tutup sesinya.
    if (putusan === 'blokir' && lap.id_pesan) {
      const pesan = await pool.query(
        'SELECT id_pengirim, id_sesi FROM Pesan WHERE id_pesan = $1',
        [lap.id_pesan]
      );
      if (pesan.rows.length > 0) {
        const terlapor = pesan.rows[0].id_pengirim;
        const semuaPengguna = await pool.query('SELECT id_pengguna FROM Pengguna');
        for (const u of semuaPengguna.rows) {
          if (u.id_pengguna === terlapor) continue;
          await pool.query(
            `INSERT INTO Blokir (id_pemblokir, id_diblokir)
             VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [u.id_pengguna, terlapor]
          );
        }
        await pool.query(
          "UPDATE Sesi_Chat SET status = 'selesai' WHERE id_sesi = $1",
          [pesan.rows[0].id_sesi]
        );
      }
    }

    return res.json({ ok: true, putusan, pesan: 'Putusan moderator tersimpan.' });
  } catch (err) {
    console.error('[moderator/putuskan]', err);
    return res.status(500).json({ error: 'Gagal menyimpan putusan.' });
  }
});

router.get('/statistik', async (req, res) => {
  try {
    const [pengguna, sesi, pesan, laporan, diblokir] = await Promise.all([
      pool.query('SELECT COUNT(*)::int AS jumlah FROM Pengguna'),
      pool.query('SELECT COUNT(*)::int AS jumlah FROM Sesi_Chat'),
      pool.query("SELECT COUNT(*)::int AS jumlah FROM Pesan WHERE status_moderasi = 'diblokir'"),
      pool.query("SELECT COUNT(*)::int AS jumlah FROM Laporan WHERE status = 'baru'"),
      pool.query('SELECT COUNT(*)::int AS jumlah FROM Blokir'),
    ]);
    return res.json({
      total_pengguna: pengguna.rows[0].jumlah,
      total_sesi: sesi.rows[0].jumlah,
      pesan_diblokir: pesan.rows[0].jumlah,
      laporan_baru: laporan.rows[0].jumlah,
      total_blokir: diblokir.rows[0].jumlah,
    });
  } catch (err) {
    console.error('[moderator/statistik]', err);
    return res.status(500).json({ error: 'Gagal mengambil statistik.' });
  }
});

// UC-09: ubah peran pengguna (hanya admin).
router.post('/pengguna/:id/peran', requireRole('admin'), async (req, res) => {
  const { peran } = req.body || {};
  if (!['user', 'moderator', 'admin'].includes(peran)) {
    return res.status(400).json({ error: "peran harus 'user', 'moderator', atau 'admin'." });
  }
  try {
    const hasil = await pool.query(
      'UPDATE Pengguna SET peran = $1 WHERE id_pengguna = $2 RETURNING id_pengguna, email, alias, peran',
      [peran, req.params.id]
    );
    if (hasil.rows.length === 0) {
      return res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    }
    return res.json({ pengguna: hasil.rows[0] });
  } catch (err) {
    console.error('[moderator/peran]', err);
    return res.status(500).json({ error: 'Gagal mengubah peran.' });
  }
});

module.exports = router;
