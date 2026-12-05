// Logika token sesi (FR-04) — dipakai oleh route dan socket.
// Aturan Tahap 3:
//  - 2 token gratis per hari, reset tiap 00:00 (sumber 'harian').
//  - 1 token = 1 sesi 45 menit.
//  - Pengguna premium tidak memakai token (chat tanpa batas).
const pool = require('../config/db');

const FREE_TOKENS_PER_DAY = Number(process.env.FREE_TOKENS_PER_DAY || 2);

// Ambil saldo token harian hari ini. Kalau belum ada barisnya,
// buatkan baris baru berisi 2 token (grant harian otomatis).
async function getSaldoTokenHariIni(idPengguna) {
  const hariIni = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const hasil = await pool.query(
    `INSERT INTO Token (id_pengguna, jumlah, sumber, tanggal)
     VALUES ($1, $2, 'harian', $3)
     ON CONFLICT (id_pengguna, tanggal, sumber)
     DO UPDATE SET jumlah = Token.jumlah
     RETURNING jumlah`,
    [idPengguna, FREE_TOKENS_PER_DAY, hariIni]
  );
  return hasil.rows[0].jumlah;
}

// Apakah pengguna ini premium aktif hari ini?
async function isPremiumAktif(idPengguna) {
  const hasil = await pool.query(
    `SELECT 1 FROM Langganan
     WHERE id_pengguna = $1 AND status = 'aktif'
       AND mulai <= CURRENT_DATE AND berakhir >= CURRENT_DATE
     LIMIT 1`,
    [idPengguna]
  );
  return hasil.rows.length > 0;
}

// Potong 1 token harian. Mengembalikan true kalau berhasil,
// false kalau saldo sudah 0. Dipanggil di dalam transaksi
// oleh pemanggil (lihat src/socket/chat.js) agar tidak
// terjadi pemotongan ganda saat dua permintaan bersamaan.
async function potongSatuToken(client, idPengguna) {
  const hariIni = new Date().toISOString().slice(0, 10);
  const hasil = await client.query(
    `UPDATE Token SET jumlah = jumlah - 1
     WHERE id_pengguna = $1 AND tanggal = $2 AND sumber = 'harian'
       AND jumlah > 0
     RETURNING jumlah`,
    [idPengguna, hariIni]
  );
  return hasil.rows.length > 0;
}

module.exports = { getSaldoTokenHariIni, isPremiumAktif, potongSatuToken, FREE_TOKENS_PER_DAY };
