// FR-04: Token sesi (2 token gratis/hari, 1 token = 45 menit).
// GET /api/tokens/saldo  -> { saldo, total_hari_ini, premium, tanpa_batas }
const express = require('express');
const { auth } = require('../middleware/auth');
const { getSaldoTokenHariIni, isPremiumAktif, FREE_TOKENS_PER_DAY } = require('../utils/tokens');

const router = express.Router();

router.get('/saldo', auth, async (req, res) => {
  try {
    const premium = await isPremiumAktif(req.user.id_pengguna);
    if (premium) {
      return res.json({
        saldo: null,
        total_hari_ini: FREE_TOKENS_PER_DAY,
        premium: true,
        tanpa_batas: true,
      });
    }
    const saldo = await getSaldoTokenHariIni(req.user.id_pengguna);
    return res.json({
      saldo,
      total_hari_ini: FREE_TOKENS_PER_DAY,
      premium: false,
      tanpa_batas: false,
    });
  } catch (err) {
    console.error('[tokens/saldo]', err);
    return res.status(500).json({ error: 'Gagal mengambil saldo token.' });
  }
});

// GET /api/tokens/topik — daftar topik untuk layar pilih topik (FR-02).
router.get('/topik', auth, async (req, res) => {
  const pool = require('../config/db');
  try {
    const hasil = await pool.query('SELECT id_topik, nama FROM Topik ORDER BY id_topik');
    return res.json({ topik: hasil.rows });
  } catch (err) {
    console.error('[tokens/topik]', err);
    return res.status(500).json({ error: 'Gagal mengambil daftar topik.' });
  }
});

module.exports = router;
