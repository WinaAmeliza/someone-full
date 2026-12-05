// FR-07: Premium Rp15.000/bulan.
//  - Chat tanpa batas token (tidak memotong token harian).
//  - Reveal identitas 2 arah (lihat src/routes/sessions.js).
//  - Swipe to match (kartu minat & gaya cerita, tanpa foto).
//
// Catatan jujur untuk tim: file ini adalah logika langganan
// di sisi server (aktivasi + status + swipe). Pembayaran
// sungguhan (QRIS / transfer / payment gateway) TIDAK ada
// di Tahap 3, jadi aktivasi di sini dibuat manual/demo:
// POST /api/premium/aktifkan — dipakai saat presentasi dan
// saat tim menguji. Untuk produksi, ganti endpoint ini dengan
// webhook dari payment gateway pilihan tim.
//
// GET  /api/premium/status
// POST /api/premium/aktifkan   { bulan?: 1 }
// POST /api/premium/swipe      { id_penerima, arah: 'kanan'|'kiri' }
// GET  /api/premium/swipe/saya -> kartu yang belum saya swipe
const express = require('express');
const pool = require('../config/db');
const { auth, requireRole } = require('../middleware/auth');

const router = express.Router();

const HARGA_PREMIUM = Number(process.env.PREMIUM_PRICE_IDR || 15000);

router.get('/status', auth, async (req, res) => {
  try {
    const bukti = (req.body || {}).bukti || null;
if (bukti && (typeof bukti !== "string" || !bukti.startsWith("data:image/") || bukti.length > 2500000)) {
  return res.status(400).json({ error: "Foto bukti terlalu besar (maks ~2 MB)." });
}
const hasil = await pool.query(
  `INSERT INTO Langganan (id_pengguna, mulai, berakhir, status, bukti)
   VALUES ($1, $2, $3, 'menunggu', $4)
   RETURNING id_langganan, mulai, berakhir, status`,
    );
    const langganan = hasil.rows[0] || null;
    const aktif = !!langganan
  && langganan.status === 'aktif'
  && new Date(langganan.berakhir) >= new Date(new Date().toISOString().slice(0, 10));
const menunggu = !!langganan && langganan.status === 'menunggu';
return res.json({
  premium: aktif,
  menunggu,
  harga_rp: HARGA_PREMIUM,
  langganan,
});
  } catch (err) {
    console.error('[premium/status]', err);
    return res.status(500).json({ error: 'Gagal mengambil status premium.' });
  }
});
// POST /api/premium/ajukan — pengguna mengajukan premium setelah bayar.
// Premium TIDAK langsung aktif. Admin cek mutasi DANA dulu, baru setujui
// manual di Supabase (Langganan.status 'menunggu' -> 'aktif' +
// Pengguna.status_premium = TRUE).
router.post('/ajukan', auth, async (req, res) => {
  const bulan = Number((req.body || {}).bulan) || 1;
  if (bulan < 1 || bulan > 12) {
    return res.status(400).json({ error: 'Bulan harus 1–12.' });
  }
  try {
    const ada = await pool.query(
      `SELECT id_langganan FROM Langganan WHERE id_pengguna = $1 AND status = 'menunggu' LIMIT 1`,
      [req.user.id_pengguna]
    );
    if (ada.rows.length > 0) {
      return res.status(400).json({ error: 'Pengajuanmu masih menunggu verifikasi admin.' });
    }
    const mulai = new Date();
    const berakhir = new Date(mulai);
    berakhir.setMonth(berakhir.getMonth() + bulan);
    const hasil = await pool.query(
      `INSERT INTO Langganan (id_pengguna, mulai, berakhir, status)
       VALUES ($1, $2, $3, 'menunggu')
       RETURNING id_langganan, mulai, berakhir, status`,
      [
        req.user.id_pengguna,
        mulai.toISOString().slice(0, 10),
        berakhir.toISOString().slice(0, 10),
      ]
    );
    return res.status(201).json({
      langganan: hasil.rows[0],
      harga_rp: HARGA_PREMIUM * bulan,
      pesan: 'Pengajuan premium dikirim. Menunggu verifikasi admin.',
    });
  } catch (err) {
    console.error('[premium/ajukan]', err);
    return res.status(500).json({ error: 'Gagal mengirim pengajuan premium.' });
  }
});
// GET /api/premium/pengajuan — daftar pengajuan premium yang masih menunggu, hanya untuk moderator/admin.
router.get('/pengajuan', auth, requireRole('moderator', 'admin'), async (req, res) => {
  try {
    const hasil = await pool.query(
      `SELECT l.id_langganan, l.id_pengguna, l.mulai, l.berakhir, l.status, l.bukti,
              p.alias, p.email
       FROM Langganan l
       JOIN Pengguna p ON p.id_pengguna = l.id_pengguna
       WHERE l.status = 'menunggu'
       ORDER BY l.id_langganan ASC`
    );
    return res.json({ pengajuan: hasil.rows });
  } catch (err) {
    console.error('[premium/pengajuan]', err);
    return res.status(500).json({ error: 'Gagal mengambil pengajuan premium.' });
  }
});

// POST /api/premium/pengajuan/:id/setujui
router.post('/pengajuan/:id/setujui', auth, requireRole('moderator', 'admin'), async (req, res) => {
  try {
    const hasil = await pool.query(
      `UPDATE Langganan SET status = 'aktif'
       WHERE id_langganan = $1 AND status = 'menunggu'
       RETURNING id_langganan, id_pengguna, mulai, berakhir, status`,
      [req.params.id]
    );
    if (hasil.rows.length === 0) {
      return res.status(404).json({ error: 'Pengajuan tidak ditemukan atau sudah diproses.' });
    }
    await pool.query(
      'UPDATE Pengguna SET status_premium = TRUE WHERE id_pengguna = $1',
      [hasil.rows[0].id_pengguna]
    );
    return res.json({ ok: true, langganan: hasil.rows[0] });
  } catch (err) {
    console.error('[premium/pengajuan/setujui]', err);
    return res.status(500).json({ error: 'Gagal menyetujui pengajuan.' });
  }
});
// POST /api/premium/pengajuan/:id/tolak
router.post('/pengajuan/:id/tolak', auth, requireRole('moderator', 'admin'), async (req, res) => {
  try {
    const hasil = await pool.query(
      `UPDATE Langganan SET status = 'batal'
       WHERE id_langganan = $1 AND status = 'menunggu'
       RETURNING id_langganan, id_pengguna, mulai, berakhir, status`,
      [req.params.id]
    );
    if (hasil.rows.length === 0) {
      return res.status(404).json({ error: 'Pengajuan tidak ditemukan atau sudah diproses.' });
    }
    return res.json({ ok: true, langganan: hasil.rows[0] });
  } catch (err) {
    console.error('[premium/pengajuan/tolak]', err);
    return res.status(500).json({ error: 'Gagal menolak pengajuan.' });
  }
});
// POST /api/premium/aktifkan — aktivasi manual (demo / presentasi).
router.post('/aktifkan', auth, async (req, res) => {
  const bulan = Number((req.body || {}).bulan) || 1;
  if (bulan < 1 || bulan > 12) {
    return res.status(400).json({ error: 'Bulan harus 1–12.' });
  }

  try {
    const mulai = new Date();
    const berakhir = new Date(mulai);
    berakhir.setMonth(berakhir.getMonth() + bulan);

    const hasil = await pool.query(
      `INSERT INTO Langganan (id_pengguna, mulai, berakhir, status)
       VALUES ($1, $2, $3, 'aktif')
       RETURNING id_langganan, mulai, berakhir, status`,
      [
        req.user.id_pengguna,
        mulai.toISOString().slice(0, 10),
        berakhir.toISOString().slice(0, 10),
      ]
    );
    await pool.query(
      'UPDATE Pengguna SET status_premium = TRUE WHERE id_pengguna = $1',
      [req.user.id_pengguna]
    );
    return res.status(201).json({
      langganan: hasil.rows[0],
      harga_rp: HARGA_PREMIUM * bulan,
      pesan: 'Premium aktif. Chat tanpa batas, reveal, dan swipe to match terbuka.',
    });
  } catch (err) {
    console.error('[premium/aktifkan]', err);
    return res.status(500).json({ error: 'Gagal mengaktifkan premium.' });
  }
});

// POST /api/premium/swipe — hanya untuk pelanggan premium aktif.
router.post('/swipe', auth, async (req, res) => {
  const { id_penerima, arah } = req.body || {};
  if (!id_penerima || !['kanan', 'kiri'].includes(arah)) {
    return res.status(400).json({ error: "arah harus 'kanan' atau 'kiri'." });
  }
  if (Number(id_penerima) === req.user.id_pengguna) {
    return res.status(400).json({ error: 'Tidak bisa swipe diri sendiri.' });
  }

  try {
    const premium = await pool.query(
      `SELECT 1 FROM Langganan
       WHERE id_pengguna = $1 AND status = 'aktif'
         AND mulai <= CURRENT_DATE AND berakhir >= CURRENT_DATE LIMIT 1`,
      [req.user.id_pengguna]
    );
    if (premium.rows.length === 0) {
      return res.status(403).json({ error: 'Swipe to match hanya untuk pelanggan Premium.' });
    }

    await pool.query(
      `INSERT INTO Swipe (id_pemberi, id_penerima, arah)
       VALUES ($1, $2, $3)
       ON CONFLICT (id_pemberi, id_penerima)
       DO UPDATE SET arah = EXCLUDED.arah`,
      [req.user.id_pengguna, id_penerima, arah]
    );

    // Match terjadi saat kedua pengguna saling swipe kanan.
    let match = false;
    if (arah === 'kanan') {
      const balik = await pool.query(
        `SELECT 1 FROM Swipe
         WHERE id_pemberi = $1 AND id_penerima = $2 AND arah = 'kanan'`,
        [id_penerima, req.user.id_pengguna]
      );
      match = balik.rows.length > 0;
    }
    return res.json({ ok: true, match, pesan: match ? 'Match! Kalian saling swipe kanan.' : 'Swipe tersimpan.' });
  } catch (err) {
    console.error('[premium/swipe]', err);
    return res.status(500).json({ error: 'Gagal menyimpan swipe.' });
  }
});

// GET /api/premium/swipe/saya — kartu pengguna lain (tanpa foto,
// hanya alias). Dipakai frontend untuk layar swipe to match.
router.get('/swipe/saya', auth, async (req, res) => {
  try {
    const hasil = await pool.query(
      `SELECT p.id_pengguna, p.alias
       FROM Pengguna p
       WHERE p.id_pengguna <> $1
         AND p.id_pengguna NOT IN (SELECT id_penerima FROM Swipe WHERE id_pemberi = $1)
         AND p.id_pengguna NOT IN (SELECT id_diblokir FROM Blokir WHERE id_pemblokir = $1)
         AND p.id_pengguna NOT IN (SELECT id_pemblokir FROM Blokir WHERE id_diblokir = $1)
       ORDER BY p.dibuat_pada DESC
       LIMIT 20`,
      [req.user.id_pengguna]
    );
    return res.json({ kartu: hasil.rows });
  } catch (err) {
    console.error('[premium/swipe/saya]', err);
    return res.status(500).json({ error: 'Gagal mengambil kartu swipe.' });
  }
});

module.exports = router;
