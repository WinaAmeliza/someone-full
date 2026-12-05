// Deteksi PII & moderasi otomatis (FR-05).
// Aturan sesuai Tahap 3: pesan yang mengandung nomor HP / WhatsApp,
// email, atau ajakan pindah ke kontak luar (IG, Telegram, WA, dsb.)
// harus DIBLOKIR dan tidak diteruskan ke lawan bicara.
// Kata kasar DISENSOR (diganti ***) tetapi tetap diteruskan.
// Pesan bersih statusnya 'lolos'.
//
// Fungsi utama: moderate(isi) -> { status, isiBersih, alasan }
//   status: 'lolos' | 'disensor' | 'diblokir'
//   isiBersih: teks yang boleh diteruskan (kosong kalau diblokir)
//   alasan: penjelasan singkat, disimpan untuk log moderator

// Nomor HP Indonesia: 08xx..., +62..., 62... (minimal 9 digit setelah awalan)
const POLA_NOMOR_HP = /(?:\+?62|0)8\d{7,12}\b|(?:\+?62|0)\d{8,13}\b/;
// Email: sesuatu@sesuatu.com
const POLA_EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
// Ajakan pindah ke platform luar / berbagi kontak
const POLA_KONTAK_LUAR = /\b(wa|whatsapp|telegram|tele|ig|instagram|line|discord|dm\s*(aku|gue|gw|saya)|hubungi|chat\s*(aku|gue|gw|saya)|nomor\s*(hp|wa|telepon)|no\s*wa|kontak)\b/i;

// Daftar kata kasar — sengaja singkat. Tim boleh menambah sendiri
// di sini, tetapi JANGAN memasukkan kata yang bukan kata kasar.
const KATA_KASAR = [
  'anjing', 'bangsat', 'bajingan', 'tolol', 'goblok', 'idiot',
  'kampret', 'brengsek', 'sialan', 'bego', 'kontol', 'memek',
  'babi', 'setan',
];

function sensorKataKasar(teks) {
  let hasil = teks;
  for (const kata of KATA_KASAR) {
    const pola = new RegExp(`\\b${kata}\\b`, 'gi');
    hasil = hasil.replace(pola, '***');
  }
  return hasil;
}

function moderate(isi) {
  const teks = String(isi || '').trim();

  if (!teks) {
    return { status: 'diblokir', isiBersih: '', alasan: 'pesan kosong' };
  }

  if (POLA_NOMOR_HP.test(teks)) {
    return { status: 'diblokir', isiBersih: '', alasan: 'nomor HP / WhatsApp' };
  }
  if (POLA_EMAIL.test(teks)) {
    return { status: 'diblokir', isiBersih: '', alasan: 'alamat email' };
  }
  if (POLA_KONTAK_LUAR.test(teks)) {
    return { status: 'diblokir', isiBersih: '', alasan: 'ajakan berbagi kontak luar' };
  }

  const disensor = sensorKataKasar(teks);
  if (disensor !== teks) {
    return { status: 'disensor', isiBersih: disensor, alasan: 'kata kasar disensor' };
  }

  return { status: 'lolos', isiBersih: teks, alasan: null };
}

module.exports = { moderate, sensorKataKasar };
