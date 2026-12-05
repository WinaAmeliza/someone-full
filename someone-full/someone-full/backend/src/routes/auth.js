// FR-01: Registrasi dan login email (NFR-01: JWT + hash password).
// POST /api/auth/register  { email, password, alias }
// POST /api/auth/login     { email, password }
// Balasan: { token, user: { id_pengguna, email, alias, peran, status_premium } }
// Akun pertama yang dibuat TIDAK otomatis jadi admin — peran
// 'moderator'/'admin' hanya bisa diubah lewat Panel Moderator
// atau langsung di database oleh dosen/tim (lihat README).
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const router = express.Router();

function buatTokenJwt(user) {
  return jwt.sign(
    {
      id_pengguna: user.id_pengguna,
      email: user.email,
      alias: user.alias,
      peran: user.peran,
      status_premium: user.status_premium,
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function bentukUser(user) {
  return {
    id_pengguna: user.id_pengguna,
    email: user.email,
    alias: user.alias,
    peran: user.peran,
    status_premium: user.status_premium,
  };
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  const { email, password, alias } = req.body || {};

  if (!email || !password || !alias) {
    return res.status(400).json({ error: 'Email, password, dan alias wajib diisi.' });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: 'Password minimal 6 karakter.' });
  }
  if (String(alias).trim().length < 2 || String(alias).length > 50) {
    return res.status(400).json({ error: 'Alias 2–50 karakter.' });
  }

  try {
    const ada = await pool.query('SELECT id_pengguna FROM Pengguna WHERE email = $1', [email]);
    if (ada.rows.length > 0) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan login.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const hasil = await pool.query(
      `INSERT INTO Pengguna (email, password_hash, alias)
       VALUES ($1, $2, $3)
       RETURNING id_pengguna, email, alias, peran, status_premium`,
      [email, passwordHash, String(alias).trim()]
    );
    const user = hasil.rows[0];

    // Beri 2 token harian langsung saat daftar (FR-04).
    await pool.query(
      `INSERT INTO Token (id_pengguna, jumlah, sumber, tanggal)
       VALUES ($1, $2, 'harian', CURRENT_DATE)
       ON CONFLICT (id_pengguna, tanggal, sumber) DO NOTHING`,
      [user.id_pengguna, Number(process.env.FREE_TOKENS_PER_DAY || 2)]
    );

    return res.status(201).json({ token: buatTokenJwt(user), user: bentukUser(user) });
  } catch (err) {
    console.error('[auth/register]', err);
    return res.status(500).json({ error: 'Gagal mendaftar. Coba lagi.' });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({ error: 'Email dan password wajib diisi.' });
  }

  try {
    const hasil = await pool.query('SELECT * FROM Pengguna WHERE email = $1', [email]);
    if (hasil.rows.length === 0) {
      return res.status(401).json({ error: 'Email atau password salah.' });
    }
    const user = hasil.rows[0];
    const cocok = await bcrypt.compare(password, user.password_hash);
    if (!cocok) {
      return res.status(401).json({ error: 'Email atau password salah.' });
    }

    // Sinkronkan status_premium dengan Langganan yang masih aktif.
    const premium = await pool.query(
      `SELECT 1 FROM Langganan
       WHERE id_pengguna = $1 AND status = 'aktif'
         AND mulai <= CURRENT_DATE AND berakhir >= CURRENT_DATE LIMIT 1`,
      [user.id_pengguna]
    );
    const statusPremium = premium.rows.length > 0;
    if (statusPremium !== user.status_premium) {
      await pool.query(
        'UPDATE Pengguna SET status_premium = $1 WHERE id_pengguna = $2',
        [statusPremium, user.id_pengguna]
      );
      user.status_premium = statusPremium;
    }

    return res.json({ token: buatTokenJwt(user), user: bentukUser(user) });
  } catch (err) {
    console.error('[auth/login]', err);
    return res.status(500).json({ error: 'Gagal login. Coba lagi.' });
  }
});

module.exports = router;
