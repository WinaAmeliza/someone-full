// Socket.io — matching + chat real-time (FR-02, FR-03, FR-04, FR-05).
//
// Cara kerja matching (sesuai Sequence S1 Tahap 3):
//  1. Frontend kirim event 'cari_lawan' { id_topik } (null = acak).
//  2. Server cek: premium? Kalau bukan premium, cek saldo token.
//     Saldo 0 -> kirim 'token_habis' + tawarkan premium, berhenti.
//  3. Server masukkan user ke antrean Redis (list per topik).
//  4. Server ambil 1 orang lain dari antrean yang sama.
//     - Kalau ada: potong 1 token (bukan premium), buat Sesi_Chat
//       di PostgreSQL (durasi 45 menit), kirim 'sesi_dimulai'
//       ke kedua socket, jalankan timer 45 menit.
//     - Kalau belum ada: user menunggu di antrean.
//  5. Pesan dikirim lewat event 'kirim_pesan' { id_sesi, isi }.
//     Server cek moderasi DULU (FR-05): kalau 'diblokir', pesan
//     disimpan sebagai bukti tetapi TIDAK diteruskan, pengirim
//     diberi tahu alasannya. Kalau 'lolos'/'disensor', pesan
//     disimpan lalu diteruskan ke lawan bicara lewat event
//     'pesan_baru'.
//  6. Setelah 45 menit, server kirim 'sesi_berakhir' ke kedua
//     pihak dan menandai sesi 'selesai' di database.
//
// Autentikasi socket: frontend mengirim token JWT saat connect:
//   const socket = io(URL, { auth: { token: tokenJwt } });
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { redis } = require('../config/redis');
const { moderate } = require('../utils/moderation');
const { getSaldoTokenHariIni, isPremiumAktif, potongSatuToken } = require('../utils/tokens');

const DURASI_MENIT = Number(process.env.SESSION_DURATION_MINUTES || 45);

// userId -> socket.id (untuk mengirim ke 1 orang tertentu)
const socketPerUser = new Map();
// id_sesi -> timeout timer 45 menit
const timerPerSesi = new Map();

function kunciAntrean(idTopik) {
  return `someone:antrean:${idTopik || 'acak'}`;
}

function pasangTimerSesi(io, idSesi) {
  if (timerPerSesi.has(idSesi)) return;
  const timeout = setTimeout(async () => {
    timerPerSesi.delete(idSesi);
    try {
      await pool.query(
        "UPDATE Sesi_Chat SET status = 'selesai' WHERE id_sesi = $1 AND status = 'aktif'",
        [idSesi]
      );
    } catch (err) {
      console.error('[socket/timer]', err);
    }
    io.to(`sesi:${idSesi}`).emit('sesi_berakhir', {
      id_sesi: idSesi,
      pesan: 'Waktu sesi 45 menit sudah habis. Terima kasih sudah berbagi.',
    });
  }, DURASI_MENIT * 60 * 1000);
  // Jangan biarkan timer menahan proses Node tetap hidup saat testing.
  if (typeof timeout.unref === 'function') timeout.unref();
  timerPerSesi.set(idSesi, timeout);
}

function daftarkanSocket(io) {
  // Middleware auth: tolak koneksi tanpa JWT yang valid.
  io.use((socket, next) => {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    if (!token) return next(new Error('Token JWT tidak ditemukan.'));
    try {
      socket.user = jwt.verify(token, process.env.JWT_SECRET);
      next();
    } catch (err) {
      next(new Error('Token JWT tidak valid.'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.user;
    socketPerUser.set(user.id_pengguna, socket.id);
    socket.join(`user:${user.id_pengguna}`);
    console.log(`[socket] ${user.alias} (${user.id_pengguna}) tersambung: ${socket.id}`);

    // ---------- Cari lawan bicara ----------
    socket.on('cari_lawan', async (data) => {
      const idTopik = data && data.id_topik ? Number(data.id_topik) : null;
      try {
        // 1) Validasi topik (kalau diisi, harus ada di tabel Topik).
        if (idTopik) {
          const cek = await pool.query('SELECT id_topik FROM Topik WHERE id_topik = $1', [idTopik]);
          if (cek.rows.length === 0) {
            socket.emit('gagal_matching', { error: 'Topik tidak ditemukan.' });
            return;
          }
        }

        // 2) Cek token (premium tidak memakai token).
        const premium = await isPremiumAktif(user.id_pengguna);
        if (!premium) {
          const saldo = await getSaldoTokenHariIni(user.id_pengguna);
          if (saldo <= 0) {
            socket.emit('token_habis', {
              pesan: 'Token hari ini habis. Tunggu besok atau upgrade ke Premium.',
            });
            return;
          }
        }

        // 3) Jangan masuk antrean dua kali.
        const sudahAntre = await redis.lPos(kunciAntrean(idTopik), String(user.id_pengguna));
        if (sudahAntre === null) {
          await redis.rPush(kunciAntrean(idTopik), String(user.id_pengguna));
        }
        socket.emit('mencari_lawan', { id_topik: idTopik });

        // 4) Coba ambil 1 orang lain dari antrean yang sama.
        //    Ambil dari ujung yang berlawanan agar tidak mengambil diri sendiri.
        let calonId = await redis.lPop(kunciAntrean(idTopik));
        // Kalau yang terambil adalah diri sendiri, kembalikan dan coba lagi.
        if (calonId === String(user.id_pengguna)) {
          await redis.rPush(kunciAntrean(idTopik), calonId);
          calonId = await redis.lPop(kunciAntrean(idTopik));
          if (calonId === String(user.id_pengguna)) {
            await redis.rPush(kunciAntrean(idTopik), calonId);
            return; // belum ada lawan — tetap menunggu di antrean
          }
        }
        if (!calonId) return; // antrean kosong selain kita

        const lawanId = Number(calonId);

        // 5) Jangan cocokkan dengan orang yang saling blokir.
        const blokir = await pool.query(
          `SELECT 1 FROM Blokir
           WHERE (id_pemblokir = $1 AND id_diblokir = $2)
              OR (id_pemblokir = $2 AND id_diblokir = $1) LIMIT 1`,
          [user.id_pengguna, lawanId]
        );
        if (blokir.rows.length > 0) {
          // Kembalikan lawan ke antrean, kita tetap menunggu.
          await redis.rPush(kunciAntrean(idTopik), String(lawanId));
          return;
        }

        // 6) Buat sesi + potong token dalam 1 transaksi.
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          if (!premium) {
            const terpotong = await potongSatuToken(client, user.id_pengguna);
            if (!terpotong) {
              await client.query('ROLLBACK');
              await redis.rPush(kunciAntrean(idTopik), String(lawanId));
              socket.emit('token_habis', { pesan: 'Token habis saat matching.' });
              return;
            }
          }
          // Lawan bicara juga memakai tokennya sendiri (kalau bukan premium).
          const lawanPremium = await isPremiumAktif(lawanId);
          if (!lawanPremium) {
            const terpotongLawan = await potongSatuToken(client, lawanId);
            if (!terpotongLawan) {
              // Lawan kehabisan token di tengah jalan: batalkan,
              // kembalikan lawan ke antrean, kita tetap menunggu.
              await client.query('ROLLBACK');
              await redis.rPush(kunciAntrean(idTopik), String(lawanId));
              return;
            }
          }
          const sesi = await client.query(
            `INSERT INTO Sesi_Chat (id_pengguna_a, id_pengguna_b, id_topik, durasi_menit, status)
             VALUES ($1, $2, $3, $4, 'aktif')
             RETURNING id_sesi, waktu_mulai AT TIME ZONE 'UTC' AS waktu_mulai, durasi_menit`,
            [user.id_pengguna, lawanId, idTopik, DURASI_MENIT]
          );
          await client.query('COMMIT');

          const sesiBaru = sesi.rows[0];
          const lawan = await pool.query(
            'SELECT alias FROM Pengguna WHERE id_pengguna = $1',
            [lawanId]
          );
          const saya = await pool.query(
            'SELECT alias FROM Pengguna WHERE id_pengguna = $1',
            [user.id_pengguna]
          );

          // Gabungkan kedua socket ke room sesi yang sama.
          const socketLawanId = socketPerUser.get(lawanId);
          const socketLawan = socketLawanId ? io.sockets.sockets.get(socketLawanId) : null;
          socket.join(`sesi:${sesiBaru.id_sesi}`);
          if (socketLawan) socketLawan.join(`sesi:${sesiBaru.id_sesi}`);

          pasangTimerSesi(io, sesiBaru.id_sesi);

          const payloadUntukSaya = {
            id_sesi: sesiBaru.id_sesi,
            waktu_mulai: sesiBaru.waktu_mulai,
            durasi_menit: sesiBaru.durasi_menit,
            alias_lawan: lawan.rows[0].alias,
          };
          const payloadUntukLawan = {
            id_sesi: sesiBaru.id_sesi,
            waktu_mulai: sesiBaru.waktu_mulai,
            durasi_menit: sesiBaru.durasi_menit,
            alias_lawan: saya.rows[0].alias,
          };
          socket.emit('sesi_dimulai', payloadUntukSaya);
          if (socketLawan) socketLawan.emit('sesi_dimulai', payloadUntukLawan);
        } catch (err) {
          await client.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      } catch (err) {
        console.error('[socket/cari_lawan]', err);
        socket.emit('gagal_matching', { error: 'Gagal mencari lawan bicara. Coba lagi.' });
      }
    });

    // ---------- Gabung ke sesi yang sudah ada (misal refresh halaman) ----------
    socket.on('gabung_sesi', async (data) => {
      const idSesi = data && data.id_sesi;
      if (!idSesi) return;
      try {
        const sesi = await pool.query(
          `SELECT id_sesi FROM Sesi_Chat
           WHERE id_sesi = $1 AND (id_pengguna_a = $2 OR id_pengguna_b = $2)
             AND status = 'aktif'`,
          [idSesi, user.id_pengguna]
        );
        if (sesi.rows.length > 0) {
          socket.join(`sesi:${idSesi}`);
          pasangTimerSesi(io, Number(idSesi));
        }
      } catch (err) {
        console.error('[socket/gabung_sesi]', err);
      }
    });

    // ---------- Kirim pesan ----------
    socket.on('kirim_pesan', async (data) => {
      const idSesi = data && data.id_sesi;
      const isi = data && data.isi;
      if (!idSesi || !isi) return;
      try {
        const sesi = await pool.query(
          `SELECT id_sesi, status FROM Sesi_Chat
           WHERE id_sesi = $1 AND (id_pengguna_a = $2 OR id_pengguna_b = $2)`,
          [idSesi, user.id_pengguna]
        );
        if (sesi.rows.length === 0 || sesi.rows[0].status !== 'aktif') {
          socket.emit('pesan_gagal', { error: 'Sesi tidak aktif.' });
          return;
        }

        // Moderasi DULU sebelum diteruskan (FR-05).
        const hasil = moderate(isi);
        const simpan = await pool.query(
          `INSERT INTO Pesan (id_sesi, id_pengirim, isi, status_moderasi)
           VALUES ($1, $2, $3, $4)
           RETURNING id_pesan, id_sesi, id_pengirim, isi, status_moderasi, waktu_kirim`,
          [idSesi, user.id_pengguna, hasil.isiBersih || isi, hasil.status]
        );
        const pesan = simpan.rows[0];

        if (hasil.status === 'diblokir') {
          // Tidak diteruskan ke lawan bicara.
          socket.emit('pesan_diblokir', {
            id_pesan: pesan.id_pesan,
            alasan: hasil.alasan,
            pesan: 'Pesan diblokir karena mengandung informasi pribadi / kontak.',
          });
          return;
        }

        io.to(`sesi:${idSesi}`).emit('pesan_baru', {
          id_pesan: pesan.id_pesan,
          id_sesi: pesan.id_sesi,
          id_pengirim: pesan.id_pengirim,
          isi: pesan.isi,
          status_moderasi: pesan.status_moderasi,
          waktu_kirim: pesan.waktu_kirim,
        });
      } catch (err) {
        console.error('[socket/kirim_pesan]', err);
        socket.emit('pesan_gagal', { error: 'Gagal mengirim pesan.' });
      }
    });

    // ---------- Akhiri sesi ----------
    socket.on('akhiri_sesi', async (data) => {
      const idSesi = data && data.id_sesi;
      if (!idSesi) return;
      try {
        await pool.query(
          `UPDATE Sesi_Chat SET status = 'selesai'
           WHERE id_sesi = $1 AND (id_pengguna_a = $2 OR id_pengguna_b = $2)`,
          [idSesi, user.id_pengguna]
        );
        io.to(`sesi:${idSesi}`).emit('sesi_berakhir', {
          id_sesi: idSesi,
          pesan: 'Sesi diakhiri oleh salah satu pihak.',
        });
      } catch (err) {
        console.error('[socket/akhiri_sesi]', err);
      }
    });

    // ---------- Putus koneksi ----------
    socket.on('disconnect', async () => {
      socketPerUser.delete(user.id_pengguna);
      // Keluar dari semua antrean matching supaya tidak
      // dicocokkan saat sudah offline.
      try {
        const topik = await pool.query('SELECT id_topik FROM Topik');
        for (const t of topik.rows) {
          await redis.lRem(kunciAntrean(t.id_topik), 0, String(user.id_pengguna));
        }
        await redis.lRem(kunciAntrean(null), 0, String(user.id_pengguna));
      } catch (err) {
        console.error('[socket/disconnect]', err);
      }
      console.log(`[socket] ${user.alias} (${user.id_pengguna}) terputus`);
    });
  });
}

module.exports = { daftarkanSocket };
