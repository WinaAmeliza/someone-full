// Middleware autentikasi JWT (NFR-01).
// Cara pakai di route:
//   const { auth, requireRole } = require('../middleware/auth');
//   router.get('/moderator/laporan', auth, requireRole('moderator', 'admin'), handler);
//
// Header yang diharapkan dari frontend:
//   Authorization: Bearer <token-jwt>
// Token didapat dari POST /api/auth/login atau /api/auth/register.
const jwt = require('jsonwebtoken');

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Token tidak ditemukan. Silakan login dulu.' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    // payload berisi: { id_pengguna, email, alias, peran, status_premium }
    req.user = payload;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token tidak valid atau sudah kedaluwarsa.' });
  }
}

// Batasi route hanya untuk peran tertentu.
// Contoh: requireRole('moderator', 'admin')
function requireRole(...peranDiizinkan) {
  return (req, res, next) => {
    if (!req.user || !peranDiizinkan.includes(req.user.peran)) {
      return res.status(403).json({ error: 'Akses ditolak: peran kamu tidak diizinkan.' });
    }
    next();
  };
}

module.exports = { auth, requireRole };
