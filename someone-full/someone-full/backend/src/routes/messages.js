// Pesan chat lewat REST (cadangan kalau WebSocket putus).
// Jalur utama pengiriman pesan adalah Socket.io — lihat
// src/socket/chat.js. Route ini tetap ada supaya frontend
// bisa mengirim pesan dengan HTTP biasa saat testing.
// FR-03 + FR-05: setiap pesan dicek moderasi dulu sebelum
// disimpan dan diteruskan. Pesan 'diblokir' tetap disimpan
// sebagai bukti moderasi, tetapi isinya tidak diteruskan.
//
// POST /api/messages  { id_sesi, isi }
const express = require('express');
const pool = require('../config/db');
const { auth } = require('../middleware/auth');
const { moderate } = require('../utils/moderation');

const router = express.Router();

router.post('/', auth, async (req, res) => {
  const { id_sesi, isi } = req.body || {};
  if (!id_sesi || !isi) {
    return res.status(400).json({ error: 'id_sesi dan isi wajib diisi.' });
  }

  try {
    const sesi = await pool.query(
      `SELECT id_sesi, status FROM Sesi_Chat
       WHERE id_sesi = $1 AND (id_pengguna_a = $2 OR id_pengguna_b = $2)`,
      [id_sesi, req.user.id_pengguna]
    );
    if (sesi.rows.length === 0) {
      return res.status(404).json({ error: 'Sesi tidak ditemukan.' });
    }
    if (sesi.rows[0].status !== 'aktif') {
      return res.status(400).json({ error: 'Sesi sudah selesai.' });
    }

    const hasil = moderate(isi);
    const simpan = await pool.query(
      `INSERT INTO Pesan (id_sesi, id_pengirim, isi, status_moderasi)
       VALUES ($1, $2, $3, $4)
       RETURNING id_pesan, id_sesi, id_pengirim, isi, status_moderasi, waktu_kirim`,
      [id_sesi, req.user.id_pengguna, hasil.isiBersih || isi, hasil.status]
    );

    if (hasil.status === 'diblokir') {
      return res.status(200).json({
        pesan: simpan.rows[0],
        diteruskan: false,
        alasan: hasil.alasan,
      });
    }
    return res.status(201).json({ pesan: simpan.rows[0], diteruskan: true });
  } catch (err) {
    console.error('[messages]', err);
    return res.status(500).json({ error: 'Gagal mengirim pesan.' });
  }
});

module.exports = router;
