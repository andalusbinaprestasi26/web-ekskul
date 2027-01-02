import * as cfg from './config.js';
import { muatDaftarPrestasi } from './bina-prestasi.js';

const { supabase, $, showToast, escapeHtml, getTodayISO, formatTanggalSingkatID, formatWaktuWIB } = cfg;

const GAS_WEBAPP_URL = Object.values(cfg).find(
  (v) => typeof v === 'string' && v.includes('script.google.com/macros/s/')
) || '';

const WA_ADMIN_BINPRES = '6285657176295';
const WA_ADMIN_DISPLAY = '+62 856-5717-6295';
const MAX_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

const BULAN_PANJANG_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const BULAN_ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

let ctx = { profile: null, onDataChanged: () => {} };
let cachedInfoLomba = [];
let cachedPengajuan = [];
let cachedEkskulList = [];
let cachedSiswaAll = [];
let cachedAnggotaMap = new Map(); // ekskul_id -> Set(siswa_id)
let draftPeserta = []; // [{ siswa_id, nama_siswa, kelas, cabang_tanding, peran }]
let activeHasilPengajuan = null;
let activeSuratPengajuan = null;
let tampilkanInfoTutup = false;
let uiMounted = false;

const STATUS_META = {
  diajukan:         { label: 'Diajukan',              cls: 'badge-menunggu' },
  revisi:           { label: 'Perlu Revisi',          cls: 'badge-ditolak' },
  disetujui:        { label: 'Disetujui (ACC)',       cls: 'badge-disetujui' },
  hasil_dilaporkan: { label: 'Menunggu Penyelesaian', cls: 'badge-menunggu' },
  ditolak:          { label: 'Ditolak',               cls: 'badge-ditolak' },
  selesai:          { label: 'Selesai',               cls: 'badge-disetujui' }
};

function isAdmin() {
  return ctx.profile?.role === 'admin';
}

function isKepsek() {
  return document.body.classList.contains('mode-kepsek')
    || /kepala\s*sekolah|pimpinan/i.test(ctx.profile?.jabatan || '');
}

function formatTanggalPanjangID(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '';
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${BULAN_PANJANG_ID[m - 1] || m} ${y}`;
}

function hitungTahunPelajaran(isoDate) {
  const src = isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? isoDate : getTodayISO();
  const [y, m] = src.split('-').map(Number);
  return m >= 7 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

function deteksiJenjangKelas(kelas) {
  const k = String(kelas || '').trim();
  if (!k) return '';
  if (/\bsmp\b/i.test(k) || /^(kelas\s+|kls\.?\s*)?(viii|vii|ix|7|8|9)($|[\s\-./a-z])/i.test(k)) {
    return 'SMP';
  }
  if (/\bsma\b/i.test(k) || /^(kelas\s+|kls\.?\s*)?(xii|xi|x|10|11|12|il)($|[\s\-./a-z])/i.test(k)) {
    return 'SMA';
  }
  return '';
}

function formatBarisSantriSurat(s) {
  const nama = (s.nama_siswa || '').trim();
  const rawId = String(s.siswa?.nis || s.nis || '').trim();
  if (!rawId) return nama;
  const digitsOnly = rawId.replace(/\D/g, '');
  const label = digitsOnly.length === 10 ? 'NISN' : 'NIS';
  return `${nama} (${label} ${rawId})`;
}

function formatWaktuRingkas(isoTs) {
  if (!isoTs) return '';
  try {
    if (typeof formatWaktuWIB === 'function') {
      return formatWaktuWIB(new Date(isoTs));
    }
    return new Date(isoTs).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
  } catch {
    return '';
  }
}

function formatRupiah(num) {
  const n = Number(num || 0);
  if (!n) return 'Gratis / Rp 0';
  return 'Rp ' + n.toLocaleString('id-ID');
}

function badgeJenjangHtml(jenjang) {
  const j = (jenjang || 'SMA').trim();
  if (j === 'SMP') {
    return '<span style="background:#e0f2fe; color:#075985; border:1px solid #bae6fd; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:700;">SMP</span>';
  }
  if (j === 'SMA') {
    return '<span style="background:#dcfce7; color:#166534; border:1px solid #bbf7d0; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:700;">SMA</span>';
  }
  return '<span style="background:#f5f3ff; color:#5b21b6; border:1px solid #ddd6fe; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:700;">SMP &amp; SMA</span>';
}

function badgeDeadlineHtml(isoDate) {
  if (!isoDate) return '';
  const today = new Date(getTodayISO() + 'T00:00:00');
  const target = new Date(isoDate + 'T00:00:00');
  const diff = Math.round((target - today) / 86400000);

  if (diff < 0) {
    return '<span style="background:#f1f5f9; color:#64748b; border:1px solid #cbd5e1; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:700;">Lewat Deadline</span>';
  }
  if (diff === 0) {
    return '<span style="background:#fef2f2; color:#dc2626; border:1px solid #fecaca; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:800;">⏰ Deadline Hari Ini!</span>';
  }
  if (diff <= 3) {
    return `<span style="background:#fef2f2; color:#dc2626; border:1px solid #fecaca; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:800;">⏰ H-${diff} Deadline</span>`;
  }
  if (diff <= 7) {
    return `<span style="background:#fffbeb; color:#b45309; border:1px solid #fde68a; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:700;">⏳ H-${diff} Deadline</span>`;
  }
  return `<span style="background:#eff6ff; color:#1d4ed8; border:1px solid #bfdbfe; border-radius:999px; padding:2px 9px; font-size:0.73rem; font-weight:700;">📅 H-${diff}</span>`;
}

function amanUrl(url) {
  const u = (url || '').trim();
  if (!u) return '';
  if (/^https?:\/\//i.test(u)) return u;
  return 'https://' + u;
}

// ============================================================
// HELPER UPLOAD FILE (BROSUR / BUKTI PRESTASI) KE GOOGLE DRIVE
// ============================================================
function bacaFileKeBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf('base64,');
      resolve(idx >= 0 ? res.slice(idx + 7) : res);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file dari perangkat.'));
    reader.readAsDataURL(file);
  });
}

function kompresGambarUpload(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX_DIM = 1600;
      const scale = Math.min(1, MAX_DIM / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx2d = canvas.getContext('2d');
      ctx2d.fillStyle = '#ffffff';
      ctx2d.fillRect(0, 0, w, h);
      ctx2d.drawImage(img, 0, 0, w, h);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      resolve({
        base64Data: dataUrl.split(',')[1],
        mimeType: 'image/jpeg',
        ext: 'jpg'
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

async function unggahBerkasLombaKeDrive(file, namaLomba, prefix = 'Brosur') {
  if (!GAS_WEBAPP_URL) {
    throw new Error('URL Google Apps Script belum ditemukan di js/config.js.');
  }
  if (!file) throw new Error('File tidak ditemukan.');
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Ukuran file melebihi batas maksimal 8 MB. Kompres terlebih dahulu.');
  }

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Sesi login habis. Silakan login ulang.');
  }

  const safeEvent = (namaLomba || 'Lomba')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 40) || 'Lomba';

  let base64Data = '';
  let mimeType = file.type || 'application/octet-stream';
  let fileName = '';

  if (mimeType.startsWith('image/')) {
    const compressed = await kompresGambarUpload(file);
    if (compressed) {
      base64Data = compressed.base64Data;
      mimeType = compressed.mimeType;
      fileName = `${prefix}_${safeEvent}_${getTodayISO()}.${compressed.ext}`;
    } else {
      base64Data = await bacaFileKeBase64(file);
      fileName = `${prefix}_${safeEvent}_${file.name}`;
    }
  } else {
    base64Data = await bacaFileKeBase64(file);
    const extMatch = (file.name || '').match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'pdf';
    if (!mimeType || mimeType === 'application/octet-stream') {
      mimeType = ext === 'pdf' ? 'application/pdf' : 'application/octet-stream';
    }
    fileName = `${prefix}_${safeEvent}_${getTodayISO()}.${ext}`;
  }

  const res = await fetch(GAS_WEBAPP_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'upload_brosur_lomba',
      accessToken: session.access_token,
      fileName,
      mimeType,
      base64Data
    })
  });

  const hasil = await res.json();
  if (hasil.status !== 'success' || !hasil.fileUrl) {
    throw new Error(hasil.message || 'Gagal mengunggah file ke Google Drive.');
  }

  return {
    fileUrl: hasil.fileUrl,
    fileName: file.name || hasil.fileName || fileName
  };
}

// ============================================================
// HELPER IDENTITAS PENYETUJU / PENYELESAI
// ============================================================
async function getIdentitasReviewerAktif() {
  let jabatan = (ctx.profile?.jabatan || '').trim();
  if (!jabatan) {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      jabatan = (user?.user_metadata?.jabatan || '').trim();
    } catch { /* abaikan */ }
  }
  return {
    nama: ctx.profile?.nama_lengkap || 'Admin',
    jabatan: jabatan || 'Admin Bina Prestasi'
  };
}

function renderBoxStatusReview(p) {
  const reviewerNama = p.reviewed_by_name || p.reviewer?.nama_lengkap || '';
  const reviewerJabatan = p.reviewed_by_jabatan || p.reviewer?.jabatan || (reviewerNama ? 'Admin Bina Prestasi' : '');
  const waktu = formatWaktuRingkas(p.reviewed_at);

  const blocks = [];

  if ((p.status !== 'diajukan' && reviewerNama) || p.catatan_admin) {
    const isRevisiTolak = p.status === 'revisi' || p.status === 'ditolak';
    const bg = isRevisiTolak ? (p.status === 'ditolak' ? '#fef2f2' : '#fffbeb') : '#ecfdf5';
    const border = isRevisiTolak ? (p.status === 'ditolak' ? '#fecaca' : '#fde68a') : '#a7f3d0';
    const color = isRevisiTolak ? (p.status === 'ditolak' ? '#991b1b' : '#92400e') : '#065f46';
    const icon = p.status === 'ditolak' ? '✕' : (p.status === 'revisi' ? '↩️' : '✅');
    const aksiTeks = p.status === 'ditolak'
      ? 'Ditolak oleh'
      : (p.status === 'revisi' ? 'Diminta revisi oleh' : 'Disetujui (ACC) oleh');

    const barisNama = reviewerNama
      ? `<div>${icon} <strong>${aksiTeks}:</strong> ${escapeHtml(reviewerNama)} <span style="display:inline-block; background:rgba(255,255,255,0.75); border:1px solid ${border}; border-radius:999px; padding:1px 8px; font-size:0.74rem; font-weight:700; margin-left:4px;">${escapeHtml(reviewerJabatan)}</span>${waktu ? ` <span style="opacity:0.85; font-size:0.78rem;">• ${escapeHtml(waktu)}</span>` : ''}</div>`
      : '';
    const barisCat = p.catatan_admin
      ? `<div style="${barisNama ? 'margin-top:4px;' : ''}"><strong>Catatan ACC/Review:</strong> ${escapeHtml(p.catatan_admin)}</div>`
      : '';

    if (barisNama || barisCat) {
      blocks.push(`
        <div style="margin-top:10px; background:${bg}; border:1px solid ${border}; border-radius:10px; padding:9px 12px; font-size:0.84rem; color:${color};">
          ${barisNama}
          ${barisCat}
        </div>
      `);
    }
  }

  if (p.status === 'disetujui' && p.catatan_penyelesaian) {
    const pengembali = p.selesai_by_name
      ? `${escapeHtml(p.selesai_by_name)} (${escapeHtml(p.selesai_by_jabatan || 'Admin')})`
      : 'Pimpinan / Admin';
    blocks.push(`
      <div style="margin-top:8px; background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:9px 12px; font-size:0.84rem; color:#92400e;">
        ↩️ <strong>Diminta melengkapi Laporan Hasil oleh ${pengembali}:</strong> ${escapeHtml(p.catatan_penyelesaian)}
      </div>
    `);
  }

  if (p.status === 'disetujui') {
    blocks.push(`
      <div style="margin-top:8px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:8px 12px; font-size:0.82rem; color:#1e40af;">
        ⏳ <strong>Tahap Berikutnya:</strong> Surat Rekomendasi dapat diterbitkan oleh Admin/Kepala Sekolah, dan setelah lomba berlangsung Pelatih mengisi <strong>Laporan Hasil &amp; Prestasi</strong> agar perlombaan bisa diselesaikan.
      </div>
    `);
  }

  return blocks.join('');
}

function renderBoxLaporanHasil(p) {
  if (p.status !== 'hasil_dilaporkan' && p.status !== 'selesai') return '';

  const tipe = p.hasil_tipe === 'individu' ? 'individu' : 'tim';
  const pelapor = p.hasil_dilaporkan_nama || p.pelatih?.nama_lengkap || '-';
  const waktuLapor = formatWaktuRingkas(p.hasil_dilaporkan_at);
  const buktiUtama = amanUrl(p.hasil_bukti_url);
  const peserta = p.peserta || [];

  let isiHasilHtml = '';
  if (tipe === 'tim') {
    const badgeHasil = p.hasil_meraih_prestasi
      ? `<span class="badge badge-disetujui">🏆 ${escapeHtml(p.hasil_capaian_tim || 'Meraih Prestasi')}</span>`
      : '<span class="badge badge-menunggu">📋 Peserta / Belum Juara</span>';

    isiHasilHtml = `
      <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; background:#fff; border:1px solid #dbe6f5; border-radius:9px; padding:10px 12px; margin-top:8px;">
        <div>
          <div style="font-size:0.75rem; font-weight:700; color:#2563eb; text-transform:uppercase;">Mode Beregu / Tim (1 Baris Form 03.08)</div>
          <div style="font-weight:800; color:#0f172a; margin-top:2px;">${escapeHtml(p.hasil_nama_tim || `Tim ${p.nama_lomba} Al-Andalus`)}</div>
          <div class="muted" style="font-size:0.8rem;">Kelas/Jenjang: ${escapeHtml(p.hasil_kelas_tim || p.jenjang || '-')}</div>
        </div>
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:8px;">
          ${badgeHasil}
          ${buktiUtama ? `<a href="${escapeHtml(buktiUtama)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm">🏆 Bukti (Drive) ↗</a>` : ''}
        </div>
      </div>
    `;
  } else {
    const rowsHtml = peserta.map((s, idx) => {
      const isJuara = s.status_hasil === 'juara' && (s.capaian || '').trim();
      const linkBukti = amanUrl(s.bukti_url || p.hasil_bukti_url);
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(s.nama_siswa)}</strong> <span class="muted">(${escapeHtml(s.kelas || '-')})</span></td>
          <td>${isJuara ? `<span class="badge badge-disetujui">🏆 ${escapeHtml(s.capaian)}</span>` : '<span class="muted">Peserta / Belum Juara</span>'}</td>
          <td>${isJuara && linkBukti ? `<a href="${escapeHtml(linkBukti)}" target="_blank" rel="noopener" style="color:#2563eb; font-weight:700; text-decoration:underline;">📎 Bukti ↗</a>` : '<span class="muted">-</span>'}</td>
        </tr>
      `;
    }).join('');

    isiHasilHtml = `
      <div class="table-wrap" style="margin-top:8px; background:#fff;">
        <table>
          <thead>
            <tr>
              <th style="width:36px;">No</th>
              <th>Santri</th>
              <th>Hasil / Capaian</th>
              <th style="width:95px;">Bukti</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="4" class="empty-state">Tidak ada daftar santri.</td></tr>'}
          </tbody>
        </table>
      </div>
      ${buktiUtama ? `<div style="margin-top:6px;"><a href="${escapeHtml(buktiUtama)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm">🏆 Lihat Bukti / Dokumentasi Bersama (Drive) ↗</a></div>` : ''}
    `;
  }

  let boxSelesaiHtml = '';
  if (p.status === 'selesai') {
    const penyelesaiNama = p.selesai_by_name || p.reviewed_by_name || 'Admin';
    const penyelesaiJab = p.selesai_by_jabatan || p.reviewed_by_jabatan || 'Admin Bina Prestasi';
    const waktuSelesai = formatWaktuRingkas(p.selesai_at);
    const jml0308 = Number(p.jumlah_prestasi_0308 || 0);
    const badge0308 = jml0308 > 0
      ? `<span style="background:#dcfce7; color:#166534; border:1px solid #86efac; border-radius:999px; padding:2px 9px; font-size:0.74rem; font-weight:700;">✓ ${jml0308} baris otomatis masuk Form 03.08</span>`
      : `<span style="background:#f1f5f9; color:#475569; border:1px solid #cbd5e1; border-radius:999px; padding:2px 9px; font-size:0.74rem; font-weight:700;">Arsip partisipasi (tanpa entri juara 03.08)</span>`;

    boxSelesaiHtml = `
      <div style="margin-top:10px; padding-top:10px; border-top:1px dashed #93c5fd; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px;">
        <div style="font-size:0.83rem; color:#1e3a8a;">
          🏁 <strong>Diselesaikan oleh:</strong> ${escapeHtml(penyelesaiNama)}
          <span style="display:inline-block; background:#fff; border:1px solid #93c5fd; border-radius:999px; padding:1px 8px; font-size:0.73rem; font-weight:700; margin-left:4px;">${escapeHtml(penyelesaiJab)}</span>
          ${waktuSelesai ? `<span class="muted" style="font-size:0.78rem;"> • ${escapeHtml(waktuSelesai)}</span>` : ''}
          ${p.catatan_penyelesaian ? `<div class="muted" style="margin-top:3px;"><strong>Catatan Penutup:</strong> ${escapeHtml(p.catatan_penyelesaian)}</div>` : ''}
        </div>
        ${badge0308}
      </div>
    `;
  }

  return `
    <div style="margin-top:12px; background:${p.status === 'selesai' ? '#f0f9ff' : '#f5f3ff'}; border:1.5px solid ${p.status === 'selesai' ? '#93c5fd' : '#c4b5fd'}; border-radius:12px; padding:12px 14px;">
      <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:6px;">
        <strong style="color:${p.status === 'selesai' ? '#1e3a8a' : '#5b21b6'}; font-size:0.9rem;">
          🏅 Laporan Hasil &amp; Prestasi Lomba
        </strong>
        <span class="muted" style="font-size:0.78rem;">
          Dilaporkan oleh <strong>${escapeHtml(pelapor)}</strong>${waktuLapor ? ` • ${escapeHtml(waktuLapor)}` : ''}
        </span>
      </div>
      ${isiHasilHtml}
      ${p.hasil_evaluasi ? `<div style="margin-top:8px; font-size:0.83rem; color:#334155;"><strong>📝 Catatan Evaluasi:</strong> ${escapeHtml(p.hasil_evaluasi)}</div>` : ''}
      ${boxSelesaiHtml}
    </div>
  `;
}

// ============================================================
// FORMAT PESAN WHATSAPP
// ============================================================
function susunTeksWAPelatihKeAdmin(p, { isEdit = false, isLaporanHasil = false } = {}) {
  const peserta = p.peserta || [];
  const namaEkskul = p.ekskul?.nama_ekskul || '';
  const namaPelatih = p.pelatih?.nama_lengkap || ctx.profile?.nama_lengkap || '-';

  if (isLaporanHasil || p.status === 'hasil_dilaporkan') {
    let ringkasHasil = '';
    if (p.hasil_tipe === 'individu') {
      const juaraList = peserta.filter((s) => s.status_hasil === 'juara' && (s.capaian || '').trim());
      ringkasHasil = juaraList.length > 0
        ? juaraList.map((s, i) => `${i + 1}. ${s.nama_siswa} (${s.kelas || '-'}) — *${s.capaian}*`).join('\n')
        : '- Seluruh delegasi berpartisipasi (belum meraih juara)';
    } else {
      ringkasHasil = p.hasil_meraih_prestasi
        ? `🏆 *${p.hasil_nama_tim || 'Tim Al-Andalus'}* — *${p.hasil_capaian_tim || 'Meraih Prestasi'}*`
        : '📋 Berpartisipasi (belum meraih juara)';
    }

    return [
      `*Assalamu'alaikum warahmatullahi wabarakatuh.*`,
      ``,
      `Izin melaporkan *Hasil & Prestasi Perlombaan* di Portal Bina Prestasi Al-Andalus:`,
      ``,
      `🏆 *Event:* ${p.nama_lomba}`,
      `🏢 *Penyelenggara:* ${p.penyelenggara}`,
      `🎓 *Jenjang:* ${p.jenjang}`,
      namaEkskul ? `⚽ *Cabang Ekskul:* ${namaEkskul}` : '',
      `👨‍🏫 *Pelatih:* ${namaPelatih}`,
      ``,
      `*Hasil Perlombaan:*`,
      ringkasHasil,
      p.hasil_bukti_url ? `📎 *Bukti Piala/Sertifikat (Drive):* ${p.hasil_bukti_url}` : '',
      p.hasil_evaluasi ? `📝 *Evaluasi:* ${p.hasil_evaluasi}` : '',
      ``,
      `Mohon kesediaan *Kepala Sekolah / Admin Bina Prestasi* untuk memverifikasi dan menekan *Selesaikan & Arsipkan* di portal.`,
      `_Jazakumullahu khairan._`
    ].filter((line) => line !== '').join('\n');
  }

  const daftarSantri = peserta.length > 0
    ? peserta
        .map((s, i) => `${i + 1}. ${s.nama_siswa} (${s.kelas || '-'})${s.cabang_tanding ? ` — ${s.cabang_tanding}` : ''}${s.peran === 'Cadangan' ? ' [Cadangan]' : ''}`)
        .join('\n')
    : '- (belum ada delegasi)';

  const pembuka = isEdit
    ? 'Izin mengonfirmasi *Pembaruan/Revisi Pengajuan Perlombaan* di Portal Bina Prestasi Al-Andalus:'
    : 'Izin mengonfirmasi *Pengajuan Perlombaan & Delegasi Santri* melalui Portal Bina Prestasi Al-Andalus:';

  return [
    `*Assalamu'alaikum warahmatullahi wabarakatuh.*`,
    ``,
    pembuka,
    ``,
    `🏆 *Event:* ${p.nama_lomba}`,
    `🏢 *Penyelenggara:* ${p.penyelenggara}`,
    `🎓 *Jenjang:* ${p.jenjang} (${p.tingkat || 'Kabupaten/Kota'})`,
    namaEkskul ? `⚽ *Cabang Ekskul:* ${namaEkskul}` : '',
    p.tanggal_deadline ? `⏰ *Batas Daftar:* ${formatTanggalSingkatID(p.tanggal_deadline)}` : '',
    p.tanggal_pelaksanaan ? `📅 *Tanggal Lomba:* ${formatTanggalSingkatID(p.tanggal_pelaksanaan)}` : '',
    p.lokasi ? `📍 *Lokasi:* ${p.lokasi} (${p.mode_pelaksanaan || 'Offline'})` : `📍 *Pelaksanaan:* ${p.mode_pelaksanaan || 'Offline'}`,
    `💰 *Estimasi Biaya:* ${formatRupiah(p.estimasi_biaya)}`,
    p.brosur_url ? `📎 *File Brosur (Drive):* ${p.brosur_url}` : '',
    p.link_juknis ? `🔗 *Link Juknis/Web:* ${amanUrl(p.link_juknis)}` : '',
    `👨‍🏫 *Pelatih/Pengaju:* ${namaPelatih}`,
    p.catatan_pelatih ? `📝 *Catatan:* ${p.catatan_pelatih}` : '',
    ``,
    `*Daftar Santri Delegasi (${peserta.length}):*`,
    daftarSantri,
    ``,
    `Mohon arahan & persetujuan (ACC) dari Bina Prestasi / Kepala Sekolah melalui portal.`,
    `_Jazakumullahu khairan._`
  ].filter((line) => line !== '').join('\n');
}

function susunRingkasanWAAdmin(p) {
  const peserta = p.peserta || [];
  const daftarSantri = peserta.length > 0
    ? peserta
        .map((s, i) => `${i + 1}. ${s.nama_siswa} (${s.kelas || '-'})${s.cabang_tanding ? ` — ${s.cabang_tanding}` : ''}${s.peran === 'Cadangan' ? ' [Cadangan]' : ''}`)
        .join('\n')
    : '- (belum ada delegasi)';

  const namaEkskul = p.ekskul?.nama_ekskul || '';
  const reviewerNama = p.reviewed_by_name || p.reviewer?.nama_lengkap || '';
  const reviewerJab = p.reviewed_by_jabatan || p.reviewer?.jabatan || '';
  const statusLabel = (STATUS_META[p.status]?.label || p.status).toUpperCase();
  const barisAcc = reviewerNama
    ? `✅ *Status:* ${statusLabel} (ACC: ${reviewerNama}${reviewerJab ? ` — ${reviewerJab}` : ''})`
    : `📌 *Status:* ${statusLabel}`;

  let barisHasil = '';
  if (p.status === 'hasil_dilaporkan' || p.status === 'selesai') {
    if (p.hasil_tipe === 'tim') {
      barisHasil = p.hasil_meraih_prestasi
        ? `🏅 *Capaian Tim:* ${p.hasil_nama_tim || 'Tim Al-Andalus'} — ${p.hasil_capaian_tim}`
        : `🏅 *Hasil:* Berpartisipasi (Belum Juara)`;
    } else {
      const juara = peserta.filter((s) => s.status_hasil === 'juara' && s.capaian);
      barisHasil = juara.length > 0
        ? `🏅 *Capaian:* ` + juara.map((s) => `${s.nama_siswa} (${s.capaian})`).join(', ')
        : `🏅 *Hasil:* Berpartisipasi (Belum Juara)`;
    }
  }

  return [
    `*INFO DELEGASI PERLOMBAAN AL-ANDALUS*`,
    `🏆 *Event:* ${p.nama_lomba}`,
    `🏢 *Penyelenggara:* ${p.penyelenggara}`,
    `🎓 *Jenjang:* ${p.jenjang} (${p.tingkat || 'Kabupaten/Kota'})`,
    namaEkskul ? `⚽ *Cabang Ekskul:* ${namaEkskul}` : '',
    p.tanggal_pelaksanaan ? `📅 *Tanggal Lomba:* ${formatTanggalSingkatID(p.tanggal_pelaksanaan)}` : '',
    p.lokasi ? `📍 *Lokasi:* ${p.lokasi} (${p.mode_pelaksanaan || 'Offline'})` : `📍 *Pelaksanaan:* ${p.mode_pelaksanaan || 'Offline'}`,
    p.brosur_url ? `📎 *Brosur (Drive):* ${p.brosur_url}` : '',
    p.surat_rekom_sma_url ? `📄 *Surat Rekomendasi SMA (PDF):* ${p.surat_rekom_sma_url}` : '',
    p.surat_rekom_smp_url ? `📄 *Surat Rekomendasi SMP (PDF):* ${p.surat_rekom_smp_url}` : '',
    `👨‍🏫 *Pelatih/Pendamping:* ${p.pelatih?.nama_lengkap || '-'}`,
    barisAcc,
    barisHasil,
    ``,
    `*Daftar Santri Delegasi (${peserta.length}):*`,
    daftarSantri
  ].filter((line) => line !== '').join('\n');
}

function buatLinkWAAdmin(teks) {
  return `https://wa.me/${WA_ADMIN_BINPRES}?text=${encodeURIComponent(teks)}`;
}

// ============================================================
// 1. PASANG SUB-TAB & MODAL OTOMATIS KE #viewBinaPrestasi
// ============================================================
function pasangUIPengajuanLomba() {
  if (uiMounted) return;
  const viewBP = $('viewBinaPrestasi');
  if (!viewBP) return;

  const subTabs = viewBP.querySelector('.sub-tabs');
  if (!subTabs) return;

  if (!subTabs.querySelector('[data-subtab="subPengajuanLomba"]')) {
    const btnTab = document.createElement('button');
    btnTab.type = 'button';
    btnTab.className = 'sub-tab-btn';
    btnTab.dataset.subtab = 'subPengajuanLomba';
    btnTab.innerHTML = '🚀 Info &amp; Pengajuan Lomba <span id="badgeTabPengajuan" class="nav-badge hidden" style="margin-left:5px;">0</span>';
    subTabs.prepend(btnTab);
  }

  if (!$('subPengajuanLomba')) {
    const wrap = document.createElement('div');
    wrap.id = 'subPengajuanLomba';
    wrap.className = 'subtab-content hidden';
    wrap.innerHTML = `
      <!-- BAGIAN A: PAPAN INFO LOMBA (ADMIN -> PELATIH) -->
      <div class="card">
        <div class="card-head">
          <div>
            <h2 style="color:#1e3a8a;">📢 Papan Info Lomba Terbuka</h2>
            <p class="muted">Informasi perlombaan beserta brosur/juknis di Google Drive. Pelatih dapat langsung klik <strong>Ajukan Delegasi</strong>.</p>
          </div>
          <div class="inline-actions" style="flex-wrap:wrap;">
            <label style="display:inline-flex; align-items:center; gap:6px; font-size:0.82rem; font-weight:600; color:#475569; cursor:pointer;">
              <input type="checkbox" id="chkTampilInfoTutup" style="width:auto;" />
              Tampilkan yang ditutup
            </label>
            <button type="button" id="btnBukaModalInfoLomba" class="btn btn-primary btn-sm admin-only hidden">+ Posting Info Lomba</button>
            <button type="button" id="btnMuatPengajuanLomba" class="btn btn-soft btn-sm">🔄 Muat Ulang</button>
          </div>
        </div>
        <div id="gridInfoLomba" class="grid-2">
          <p class="empty-state" style="grid-column:1/-1;">Memuat informasi lomba...</p>
        </div>
      </div>

      <!-- BAGIAN B: DAFTAR USULAN & PENGAJUAN DELEGASI -->
      <div class="card">
        <div class="card-head">
          <div>
            <h2 style="color:#1e3a8a; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span id="judulDaftarPengajuan">📋 Pengajuan Lomba &amp; Delegasi Santri</span>
              <span id="ringkasanPengajuanLomba" class="badge badge-disetujui">0 Pengajuan</span>
            </h2>
            <p id="subDaftarPengajuan" class="muted">Alur: Pengajuan → ACC (Binpres / Kepsek) → Surat Rekomendasi (Drive PDF) → Laporan Hasil oleh Pelatih → Selesai &amp; Arsip 03.08.</p>
          </div>
          <div class="inline-actions">
            <button type="button" id="btnAjukanLombaMandiri" class="btn btn-primary btn-sm">+ Ajukan Lomba &amp; Delegasi</button>
          </div>
        </div>

        <div class="grid-3" style="margin-bottom:14px;">
          <div class="form-group mb-0">
            <label for="filterStatusPengajuan">Status Pengajuan</label>
            <select id="filterStatusPengajuan">
              <option value="">Semua Status</option>
              <option value="diajukan">Diajukan (Menunggu ACC)</option>
              <option value="revisi">Perlu Revisi</option>
              <option value="disetujui">Disetujui (Menunggu Hasil)</option>
              <option value="hasil_dilaporkan">Hasil Dilaporkan (Siap Diselesaikan)</option>
              <option value="selesai">Selesai</option>
              <option value="ditolak">Ditolak</option>
            </select>
          </div>
          <div class="form-group mb-0">
            <label for="filterJenjangPengajuan">Jenjang</label>
            <select id="filterJenjangPengajuan">
              <option value="">Semua Jenjang</option>
              <option value="SMP">SMP</option>
              <option value="SMA">SMA</option>
              <option value="SMP & SMA">SMP &amp; SMA</option>
            </select>
          </div>
          <div class="form-group mb-0">
            <label for="cariPengajuanLomba">Cari Lomba / Pelatih / Santri</label>
            <input type="search" id="cariPengajuanLomba" placeholder="Ketik kata kunci..." autocomplete="off" />
          </div>
        </div>

        <div id="listPengajuanLomba" class="stack-gap">
          <p class="empty-state">Memuat data pengajuan lomba...</p>
        </div>
      </div>
    `;
    subTabs.insertAdjacentElement('afterend', wrap);
  }

  // Modal 1: Posting / Edit Info Lomba (Khusus Admin)
  if (!$('modalInfoLomba')) {
    const m1 = document.createElement('div');
    m1.id = 'modalInfoLomba';
    m1.className = 'hidden';
    m1.style.cssText = 'position:fixed; inset:0; z-index:999; background:rgba(15,23,42,0.55); padding:16px; overflow:auto;';
    m1.innerHTML = `
      <div style="min-height:100%; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="width:100%; max-width:620px; margin:0; padding:24px;">
          <div class="card-head" style="margin-bottom:14px;">
            <div>
              <h3 id="judulModalInfoLomba" style="margin:0; color:#1e3a8a;">📢 Posting Info Lomba Baru</h3>
              <p class="muted" style="margin:4px 0 0; font-size:0.86rem;">Info &amp; brosur lomba langsung tampil di portal seluruh pelatih.</p>
            </div>
            <button type="button" id="btnTutupModalInfoLomba" class="icon-btn" aria-label="Tutup">✕</button>
          </div>

          <form id="formInfoLomba">
            <input type="hidden" id="infoLombaId" />
            <input type="hidden" id="ilBrosurUrl" />
            <input type="hidden" id="ilBrosurNama" />

            <div class="grid-2">
              <div class="form-group">
                <label for="ilNama">Nama Perlombaan / Event *</label>
                <input type="text" id="ilNama" placeholder="Contoh: OSN 2027 / UHAMKA Cup" required />
              </div>
              <div class="form-group">
                <label for="ilPenyelenggara">Penyelenggara *</label>
                <input type="text" id="ilPenyelenggara" placeholder="Contoh: Kemendikdasmen / UHAMKA" required />
              </div>
            </div>

            <div class="grid-3">
              <div class="form-group">
                <label for="ilJenjang">Jenjang *</label>
                <select id="ilJenjang" required>
                  <option value="SMP & SMA">SMP &amp; SMA</option>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                </select>
              </div>
              <div class="form-group">
                <label for="ilTingkat">Tingkat</label>
                <select id="ilTingkat">
                  <option value="Kabupaten/Kota">Kabupaten/Kota</option>
                  <option value="Provinsi">Provinsi</option>
                  <option value="Nasional">Nasional</option>
                  <option value="Internasional">Internasional</option>
                  <option value="Internal/Umum">Internal/Umum</option>
                </select>
              </div>
              <div class="form-group">
                <label for="ilMode">Pelaksanaan</label>
                <select id="ilMode">
                  <option value="Offline">Offline</option>
                  <option value="Online">Online</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label for="ilBidang">Bidang / Cabang</label>
                <input type="text" id="ilBidang" placeholder="Contoh: Olahraga / Sains / Bahasa / PAI" />
              </div>
              <div class="form-group">
                <label for="ilLokasi">Lokasi / Venue</label>
                <input type="text" id="ilLokasi" placeholder="Contoh: GOR Pakansari / Zoom Online" />
              </div>
            </div>

            <div class="grid-3">
              <div class="form-group">
                <label for="ilDeadline">Batas Pendaftaran</label>
                <input type="date" id="ilDeadline" />
              </div>
              <div class="form-group">
                <label for="ilTanggal">Tanggal Lomba</label>
                <input type="date" id="ilTanggal" />
              </div>
              <div class="form-group">
                <label for="ilBiaya">Biaya Pendaftaran (Rp)</label>
                <input type="number" id="ilBiaya" min="0" step="5000" value="0" />
              </div>
            </div>

            <div class="form-group" style="background:#f8fbff; border:1px dashed #93c5fd; border-radius:10px; padding:12px;">
              <label for="ilFileBrosur">📎 Unggah File Brosur / Juknis (PDF / JPG / PNG — Otomatis ke Google Drive)</label>
              <input type="file" id="ilFileBrosur" accept=".pdf,image/*" />
              <div id="ilBrosurStatus" class="muted" style="font-size:0.78rem; margin-top:6px;">Maksimal 8 MB. File otomatis masuk ke folder <strong>Berkas Perlombaan</strong> di Google Drive.</div>
            </div>

            <div class="form-group">
              <label for="ilLink">Link Web / Instagram / Pendaftaran Online (Opsional)</label>
              <input type="text" id="ilLink" placeholder="https://..." />
            </div>

            <div class="form-group">
              <label for="ilDeskripsi">Keterangan / Persyaratan Singkat</label>
              <textarea id="ilDeskripsi" rows="2" placeholder="Contoh: Kuota maksimal 1 tim SMP & 1 tim SMA, wajib bawa kartu pelajar"></textarea>
            </div>

            <div class="inline-actions" style="justify-content:flex-end;">
              <button type="button" id="btnBatalInfoLomba" class="btn btn-ghost">Batal</button>
              <button type="submit" id="btnSimpanInfoLomba" class="btn btn-primary">Simpan &amp; Publikasikan</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(m1);
  }

  // Modal 2: Pengajuan Lomba & Delegasi Santri (Pelatih & Admin)
  if (!$('modalPengajuanLomba')) {
    const m2 = document.createElement('div');
    m2.id = 'modalPengajuanLomba';
    m2.className = 'hidden';
    m2.style.cssText = 'position:fixed; inset:0; z-index:999; background:rgba(15,23,42,0.55); padding:16px; overflow:auto;';
    m2.innerHTML = `
      <div style="min-height:100%; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="width:100%; max-width:760px; margin:0; padding:24px;">
          <div class="card-head" style="margin-bottom:14px;">
            <div>
              <h3 id="judulModalPengajuan" style="margin:0; color:#1e3a8a;">🚀 Ajukan Lomba &amp; Delegasi Santri</h3>
              <p id="subModalPengajuan" class="muted" style="margin:4px 0 0; font-size:0.86rem;">Lengkapi detail lomba, unggah brosur/juknis jika ada, dan pilih santri delegasi.</p>
            </div>
            <button type="button" id="btnTutupModalPengajuan" class="icon-btn" aria-label="Tutup">✕</button>
          </div>

          <form id="formPengajuanLomba">
            <input type="hidden" id="plEditId" />
            <input type="hidden" id="plInfoLombaId" />
            <input type="hidden" id="plBrosurUrl" />
            <input type="hidden" id="plBrosurNama" />

            <div class="grid-2">
              <div class="form-group">
                <label for="plNama">Nama Perlombaan / Event *</label>
                <input type="text" id="plNama" placeholder="Contoh: Kejuaraan Futsal Pelajar Bogor" required />
              </div>
              <div class="form-group">
                <label for="plPenyelenggara">Penyelenggara *</label>
                <input type="text" id="plPenyelenggara" placeholder="Contoh: Dispora / UHAMKA / Kemendikdasmen" required />
              </div>
            </div>

            <div class="grid-3">
              <div class="form-group">
                <label for="plJenjang">Jenjang *</label>
                <select id="plJenjang" required>
                  <option value="SMP">SMP</option>
                  <option value="SMA">SMA</option>
                  <option value="SMP & SMA">SMP &amp; SMA</option>
                </select>
              </div>
              <div class="form-group">
                <label for="plEkskul">Cabang Ekskul</label>
                <select id="plEkskul">
                  <option value="">-- Umum / Lintas Ekskul --</option>
                </select>
              </div>
              <div class="form-group">
                <label for="plTingkat">Tingkat</label>
                <select id="plTingkat">
                  <option value="Kabupaten/Kota">Kabupaten/Kota</option>
                  <option value="Provinsi">Provinsi</option>
                  <option value="Nasional">Nasional</option>
                  <option value="Internasional">Internasional</option>
                  <option value="Internal/Umum">Internal/Umum</option>
                </select>
              </div>
            </div>

            <div class="grid-4">
              <div class="form-group">
                <label for="plMode">Pelaksanaan</label>
                <select id="plMode">
                  <option value="Offline">Offline</option>
                  <option value="Online">Online</option>
                  <option value="Hybrid">Hybrid</option>
                </select>
              </div>
              <div class="form-group">
                <label for="plDeadline">Batas Daftar</label>
                <input type="date" id="plDeadline" />
              </div>
              <div class="form-group">
                <label for="plTanggal">Tanggal Lomba</label>
                <input type="date" id="plTanggal" />
              </div>
              <div class="form-group">
                <label for="plBiaya">Estimasi Biaya (Rp)</label>
                <input type="number" id="plBiaya" min="0" step="5000" value="0" />
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label for="plLokasi">Lokasi / Venue</label>
                <input type="text" id="plLokasi" placeholder="Contoh: GOR Pakansari / Online" />
              </div>
              <div class="form-group">
                <label for="plLink">Link Web / Juknis Online (Opsional)</label>
                <input type="text" id="plLink" placeholder="https://..." />
              </div>
            </div>

            <div class="form-group" style="background:#f8fbff; border:1px dashed #93c5fd; border-radius:10px; padding:12px;">
              <label for="plFileBrosur">📎 Unggah File Brosur / Juknis (PDF / JPG / PNG — Otomatis ke Google Drive)</label>
              <input type="file" id="plFileBrosur" accept=".pdf,image/*" />
              <div id="plBrosurStatus" class="muted" style="font-size:0.78rem; margin-top:6px;">Opsional (maks. 8 MB). File akan tersimpan terpusat di Google Drive Bina Prestasi.</div>
            </div>

            <!-- PANEL PILIH DELEGASI SANTRI -->
            <div class="card" style="background:#f8fbff; border:1px solid #bfdbfe; padding:14px; margin-bottom:14px;">
              <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
                <div>
                  <strong style="color:#1e3a8a;">👥 Daftar Santri Delegasi</strong>
                  <span id="plBadgeJmlDelegasi" class="badge badge-disetujui" style="margin-left:6px;">0 Santri</span>
                </div>
                <select id="plSumberSiswa" style="width:auto; font-size:0.82rem; padding:5px 10px;">
                  <option value="semua">Semua Santri Aktif</option>
                  <option value="ekskul">Hanya Peserta Ekskul Terpilih</option>
                </select>
              </div>

              <div style="display:grid; grid-template-columns:1fr 130px; gap:8px; margin-bottom:8px;">
                <input type="search" id="plCariSiswa" placeholder="Cari nama santri / NIS..." autocomplete="off" />
                <select id="plFilterKelasSiswa">
                  <option value="">Semua Kelas</option>
                </select>
              </div>

              <div style="display:grid; grid-template-columns:1.5fr 1fr 110px auto; gap:8px; margin-bottom:10px; align-items:center;">
                <select id="plPilihSiswa">
                  <option value="">-- Pilih Santri --</option>
                </select>
                <input type="text" id="plCabangTanding" placeholder="Nomor/Cabang tanding (opsional)" />
                <select id="plPeranSiswa">
                  <option value="Inti">Inti</option>
                  <option value="Cadangan">Cadangan</option>
                </select>
                <button type="button" id="btnTambahDelegasi" class="btn btn-primary btn-sm">+ Tambah</button>
              </div>

              <div class="table-wrap" style="max-height:210px; overflow:auto;">
                <table>
                  <thead>
                    <tr>
                      <th style="width:36px;">No</th>
                      <th>Nama Santri</th>
                      <th>Kelas</th>
                      <th>Cabang / Bidang</th>
                      <th>Peran</th>
                      <th style="width:46px;"></th>
                    </tr>
                  </thead>
                  <tbody id="plTabelDelegasiBody">
                    <tr><td colspan="6" class="empty-state">Belum ada santri delegasi dipilih.</td></tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="form-group">
              <label for="plCatatanPelatih">Catatan Pelatih / Kebutuhan Pendukung (Opsional)</label>
              <textarea id="plCatatanPelatih" rows="2" placeholder="Contoh: Mohon dukungan transportasi & izin dispensasi hari Jumat"></textarea>
            </div>

            <div class="inline-actions" style="justify-content:flex-end;">
              <button type="button" id="btnBatalPengajuan" class="btn btn-ghost">Batal</button>
              <button type="submit" id="btnSimpanPengajuan" class="btn btn-primary">🚀 Kirim Pengajuan</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(m2);
  }

  // Modal 3: Konfirmasi & Kirim Langsung ke WhatsApp Admin Bina Prestasi (KHUSUS AKUN PELATIH)
  if (!$('modalKonfirmasiWALomba')) {
    const m3 = document.createElement('div');
    m3.id = 'modalKonfirmasiWALomba';
    m3.className = 'hidden';
    m3.style.cssText = 'position:fixed; inset:0; z-index:1005; background:rgba(15,23,42,0.62); padding:16px; overflow:auto;';
    m3.innerHTML = `
      <div style="min-height:100%; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="width:100%; max-width:540px; margin:0; padding:24px; border-top:5px solid #10b981;">
          <div class="card-head" style="margin-bottom:12px;">
            <div>
              <h3 id="judulModalWALomba" style="margin:0; color:#047857;">✅ Pengajuan Lomba Berhasil Dikirim!</h3>
              <p id="subModalWALomba" class="muted" style="margin:4px 0 0; font-size:0.86rem;">
                Segera konfirmasi ke <strong>WhatsApp Admin Bina Prestasi (${WA_ADMIN_DISPLAY})</strong> agar pengajuan cepat direview &amp; diproses.
              </p>
            </div>
            <button type="button" id="btnTutupModalWALomba" class="icon-btn" aria-label="Tutup">✕</button>
          </div>

          <div class="form-group" style="margin-bottom:14px;">
            <label for="waPreviewTeksLomba">Pratinjau Pesan WhatsApp (Siap Kirim / Salin)</label>
            <textarea id="waPreviewTeksLomba" rows="9" readonly style="font-size:0.83rem; background:#f8fbff; line-height:1.45;"></textarea>
          </div>

          <div style="display:flex; flex-direction:column; gap:8px;">
            <a id="btnDirectWAAdmin" href="#" target="_blank" rel="noopener" class="btn btn-success btn-lg btn-block">
              📲 Kirim Langsung ke WA Admin Bina Prestasi ↗
            </a>
            <div class="inline-actions" style="justify-content:space-between;">
              <button type="button" id="btnSalinPesanModalWA" class="btn btn-soft btn-sm" style="flex:1;">📋 Salin Teks WA</button>
              <button type="button" id="btnSelesaiModalWA" class="btn btn-ghost btn-sm">Tutup</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(m3);
  }

  // Modal 4: Laporan Hasil & Prestasi Lomba (Utama oleh Pelatih, Cadangan Admin Binpres)
  if (!$('modalLaporanHasilLomba')) {
    const m4 = document.createElement('div');
    m4.id = 'modalLaporanHasilLomba';
    m4.className = 'hidden';
    m4.style.cssText = 'position:fixed; inset:0; z-index:1002; background:rgba(15,23,42,0.6); padding:16px; overflow:auto;';
    m4.innerHTML = `
      <div style="min-height:100%; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="width:100%; max-width:740px; margin:0; padding:24px; border-top:5px solid #2563eb;">
          <div class="card-head" style="margin-bottom:12px;">
            <div>
              <h3 style="margin:0; color:#1e3a8a;">🏅 Laporkan Hasil &amp; Prestasi Perlombaan</h3>
              <p id="hlSubJudulEvent" class="muted" style="margin:4px 0 0; font-size:0.86rem;"></p>
            </div>
            <button type="button" id="btnTutupModalHasil" class="icon-btn" aria-label="Tutup">✕</button>
          </div>

          <div id="hlAlertKembali" class="hidden" style="margin-bottom:12px; background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:9px 12px; font-size:0.84rem; color:#92400e;"></div>

          <form id="formLaporanHasilLomba">
            <input type="hidden" id="hlPengajuanId" />
            <input type="hidden" id="hlBuktiUtamaUrl" />
            <input type="hidden" id="hlBuktiUtamaNama" />

            <div class="form-group">
              <label>Format Pencatatan Hasil ke Form Prestasi (03.08) *</label>
              <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                <label style="display:flex; align-items:center; gap:8px; padding:10px 12px; border:1.5px solid #bfdbfe; border-radius:10px; background:#eff6ff; cursor:pointer; font-weight:700; color:#1e3a8a;">
                  <input type="radio" name="hlTipeHasil" value="tim" checked style="width:auto;" />
                  🏆 Beregu / Tim (1 Baris Tim)
                </label>
                <label style="display:flex; align-items:center; gap:8px; padding:10px 12px; border:1.5px solid #cbd5e1; border-radius:10px; background:#fff; cursor:pointer; font-weight:700; color:#334155;">
                  <input type="radio" name="hlTipeHasil" value="individu" style="width:auto;" />
                  👤 Individu / Per Santri
                </label>
              </div>
            </div>

            <div id="wrapHasilTim" style="background:#f8fbff; border:1px solid #bfdbfe; border-radius:12px; padding:14px; margin-bottom:14px;">
              <div class="form-group">
                <label for="hlStatusTim">Hasil Perlombaan Tim *</label>
                <select id="hlStatusTim">
                  <option value="juara">🏆 Meraih Prestasi / Juara</option>
                  <option value="peserta">📋 Peserta / Belum Meraih Juara</option>
                </select>
              </div>

              <div id="wrapDetailJuaraTim">
                <div class="grid-2">
                  <div class="form-group">
                    <label for="hlNamaTim">Nama Tim (Masuk 1 Baris di Form 03.08) *</label>
                    <input type="text" id="hlNamaTim" placeholder="Contoh: Tim Futsal Putra Al-Andalus" />
                  </div>
                  <div class="form-group">
                    <label for="hlKelasTim">Kelas / Jenjang Tim *</label>
                    <input type="text" id="hlKelasTim" placeholder="Contoh: SMA / X-XI / SMP" />
                  </div>
                </div>
                <div class="form-group">
                  <label for="hlCapaianTim">Capaian / Peringkat Juara *</label>
                  <input type="text" id="hlCapaianTim" placeholder="Contoh: Juara 1 / Juara 2 / Medali Perak / Juara Harapan 1" />
                </div>
              </div>
            </div>

            <div id="wrapHasilIndividu" class="hidden" style="background:#f8fbff; border:1px solid #bfdbfe; border-radius:12px; padding:14px; margin-bottom:14px;">
              <div style="margin-bottom:8px; font-size:0.84rem; color:#1e3a8a; font-weight:700;">
                Isi capaian untuk masing-masing santri delegasi:
              </div>
              <div class="table-wrap" style="max-height:260px; overflow:auto; background:#fff;">
                <table>
                  <thead>
                    <tr>
                      <th style="width:34px;">No</th>
                      <th>Santri &amp; Kelas</th>
                      <th style="width:150px;">Status</th>
                      <th>Capaian Juara</th>
                      <th style="width:155px;">Sertifikat (Opsional)</th>
                    </tr>
                  </thead>
                  <tbody id="hlTabelPesertaBody"></tbody>
                </table>
              </div>
              <div class="muted" style="font-size:0.76rem; margin-top:6px;">Santri berstatus "Meraih Prestasi" akan otomatis masuk ke Daftar Prestasi (03.08) saat diselesaikan Kepala Sekolah / Admin.</div>
            </div>

            <div class="form-group" style="background:#ecfdf5; border:1px dashed #6ee7b7; border-radius:10px; padding:12px;">
              <label for="hlFileBuktiUtama">🏆 Unggah Foto Piala / Sertifikat / Dokumentasi Lomba (PDF / JPG / PNG → Google Drive)</label>
              <input type="file" id="hlFileBuktiUtama" accept=".pdf,image/*" />
              <div id="hlBuktiStatus" class="muted" style="font-size:0.78rem; margin-top:6px;">Maksimal 8 MB. Pada mode Individu, file ini otomatis menjadi bukti cadangan bagi peraih juara yang tidak diunggah satu per satu.</div>
            </div>

            <div class="form-group">
              <label for="hlEvaluasi">Catatan Evaluasi / Keterangan Lomba (Opsional)</label>
              <textarea id="hlEvaluasi" rows="2" placeholder="Contoh: Alhamdulillah masuk final dari 16 tim. Evaluasi: perlu penguatan fisik & taktik."></textarea>
            </div>

            <div class="inline-actions" style="justify-content:flex-end;">
              <button type="button" id="btnBatalHasil" class="btn btn-ghost">Batal</button>
              <button type="submit" id="btnSimpanHasilLomba" class="btn btn-primary">📤 Kirim Laporan Hasil</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(m4);
  }

  // Modal 5: Buat Surat Rekomendasi / Keterangan Aktif Sekolah (Simpan PDF ke Google Drive)
  if (!$('modalSuratRekomendasi')) {
    const m5 = document.createElement('div');
    m5.id = 'modalSuratRekomendasi';
    m5.className = 'hidden';
    m5.style.cssText = 'position:fixed; inset:0; z-index:1003; background:rgba(15,23,42,0.62); padding:16px; overflow:auto;';
    m5.innerHTML = `
      <div style="min-height:100%; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="width:100%; max-width:650px; margin:0; padding:24px; border-top:5px solid #0d9488;">
          <div class="card-head" style="margin-bottom:12px;">
            <div>
              <h3 style="margin:0; color:#1e3a8a;">📄 Buat Surat Keterangan / Rekomendasi Lomba</h3>
              <p class="muted" style="margin:4px 0 0; font-size:0.86rem;">Mengisi template resmi (kop, stempel &amp; TTD Kepala Sekolah) dan menyimpan arsip PDF langsung ke Google Drive.</p>
            </div>
            <button type="button" id="btnTutupModalSurat" class="icon-btn" aria-label="Tutup">✕</button>
          </div>

          <div id="srHasilDriveBox" class="hidden" style="margin-bottom:12px; background:#ecfdf5; border:1px solid #a7f3d0; border-radius:10px; padding:10px 12px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; font-size:0.84rem; color:#065f46;">
            <div><strong>✅ PDF Surat tersimpan di Google Drive!</strong></div>
            <a id="srHasilDriveLink" href="#" target="_blank" rel="noopener" class="btn btn-primary btn-sm">📄 Buka PDF di Drive ↗</a>
          </div>

          <form id="formSuratRekomendasi">
            <input type="hidden" id="srPengajuanId" />

            <div class="grid-2">
              <div class="form-group">
                <label for="srTemplateJenjang">Template Unit / Kepala Sekolah *</label>
                <select id="srTemplateJenjang" required>
                  <option value="SMA">SMA IT Al Andalus (Yunan Nasution, M.Pd.)</option>
                  <option value="SMP">SMP IT Andalus (Jamal Munawar, M.Pd.)</option>
                </select>
              </div>
              <div class="form-group">
                <label for="srNomorSurat">Nomor Surat *</label>
                <input type="text" id="srNomorSurat" placeholder="Contoh: 09.051/SKet/KSMA/I/2027" required />
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label for="srTanggalSurat">Tanggal Surat *</label>
                <input type="date" id="srTanggalSurat" required />
              </div>
              <div class="form-group">
                <label for="srTahunPelajaran">Tahun Pelajaran *</label>
                <input type="text" id="srTahunPelajaran" placeholder="2026/2027" required />
              </div>
            </div>

            <div class="grid-2">
              <div class="form-group">
                <label for="srNamaLomba">Nama Kegiatan / Lomba *</label>
                <input type="text" id="srNamaLomba" required />
              </div>
              <div class="form-group">
                <label for="srPenyelenggara">Penyelenggara Lomba *</label>
                <input type="text" id="srPenyelenggara" required />
              </div>
            </div>

            <div class="form-group">
              <label for="srTanggalLomba">Tanggal Pelaksanaan Lomba (Teks di Surat) *</label>
              <input type="text" id="srTanggalLomba" placeholder="Contoh: 15 Januari 2027 atau 15 - 17 Januari 2027" required />
            </div>

            <div class="form-group">
              <label for="srDaftarSantri">Daftar Santri &amp; NISN/NIS (1 baris = 1 santri, otomatis bernomor 1, 2, 3...) *</label>
              <textarea id="srDaftarSantri" rows="7" placeholder="Ahmad Abdullah (NISN 0124032745)&#10;Bryan Akbar Maulana (NISN 0112528239)" required style="font-size:0.86rem; line-height:1.5;"></textarea>
              <div class="muted" style="font-size:0.76rem; margin-top:4px;">Anda dapat melengkapi/mengubah NISN langsung di kotak ini sebelum mencetak ke Google Drive.</div>
            </div>

            <div class="inline-actions" style="justify-content:flex-end;">
              <button type="button" id="btnBatalSurat" class="btn btn-ghost">Tutup</button>
              <button type="submit" id="btnCetakSuratDrive" class="btn btn-primary">🖨️ Buat &amp; Simpan PDF ke Drive</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(m5);
  }

  uiMounted = true;
}

function bukaModalKonfirmasiWA(pengajuanObj, { isEdit = false, isLaporanHasil = false } = {}) {
  if (isAdmin()) return;
  pasangUIPengajuanLomba();
  const teks = susunTeksWAPelatihKeAdmin(pengajuanObj, { isEdit, isLaporanHasil });
  const link = buatLinkWAAdmin(teks);

  if ($('judulModalWALomba')) {
    if (isLaporanHasil) {
      $('judulModalWALomba').textContent = '🏅 Laporan Hasil Lomba Berhasil Dikirim!';
    } else {
      $('judulModalWALomba').textContent = isEdit
        ? '✅ Pembaruan Pengajuan Berhasil Disimpan!'
        : '✅ Pengajuan Lomba Berhasil Dikirim!';
    }
  }
  if ($('subModalWALomba')) {
    $('subModalWALomba').innerHTML = isLaporanHasil
      ? `Konfirmasi ke <strong>WhatsApp Admin Bina Prestasi (${WA_ADMIN_DISPLAY})</strong> agar Kepala Sekolah / Admin dapat segera memverifikasi &amp; menyelesaikan perlombaan.`
      : `Segera konfirmasi ke <strong>WhatsApp Admin Bina Prestasi (${WA_ADMIN_DISPLAY})</strong> agar pengajuan cepat direview &amp; di-ACC.`;
  }
  if ($('waPreviewTeksLomba')) $('waPreviewTeksLomba').value = teks;
  if ($('btnDirectWAAdmin')) $('btnDirectWAAdmin').href = link;

  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(teks).catch(() => {});
  }

  $('modalKonfirmasiWALomba')?.classList.remove('hidden');
}

// ============================================================
// 2A. MODAL BUAT SURAT REKOMENDASI / KETERANGAN LOMBA (DRIVE PDF)
// ============================================================
function isiFieldSuratSesuaiJenjang(jenjangUnit) {
  const p = activeSuratPengajuan;
  if (!p) return;

  const tglSuratISO = $('srTanggalSurat')?.value || getTodayISO();
  const [yStr, mStr] = tglSuratISO.split('-');
  const romawi = BULAN_ROMAWI[Number(mStr) - 1] || 'I';

  const nomorTersimpan = jenjangUnit === 'SMP' ? p.surat_rekom_smp_nomor : p.surat_rekom_sma_nomor;
  const kodeUnit = jenjangUnit === 'SMP' ? 'KSMP' : 'KSMA';
  $('srNomorSurat').value = nomorTersimpan || `09.001/SKet/${kodeUnit}/${romawi}/${yStr}`;

  const urlLama = jenjangUnit === 'SMP' ? p.surat_rekom_smp_url : p.surat_rekom_sma_url;
  const boxHasil = $('srHasilDriveBox');
  if (boxHasil) {
    if (urlLama) {
      $('srHasilDriveLink').href = urlLama;
      boxHasil.classList.remove('hidden');
    } else {
      boxHasil.classList.add('hidden');
    }
  }

  const semuaPeserta = p.peserta || [];
  let targetPeserta = semuaPeserta;
  if (p.jenjang === 'SMP & SMA') {
    const cocok = semuaPeserta.filter((s) => deteksiJenjangKelas(s.kelas) === jenjangUnit);
    if (cocok.length > 0) targetPeserta = cocok;
  }

  $('srDaftarSantri').value = targetPeserta.map(formatBarisSantriSurat).join('\n');
}

function bukaModalSuratRekomendasi(p) {
  pasangUIPengajuanLomba();
  activeSuratPengajuan = p;

  $('formSuratRekomendasi')?.reset();
  $('srPengajuanId').value = p.id;
  $('srTanggalSurat').value = getTodayISO();
  $('srTahunPelajaran').value = hitungTahunPelajaran(p.tanggal_pelaksanaan || getTodayISO());
  $('srNamaLomba').value = p.nama_lomba || '';
  $('srPenyelenggara').value = p.penyelenggara || '';
  $('srTanggalLomba').value = p.tanggal_pelaksanaan
    ? formatTanggalPanjangID(p.tanggal_pelaksanaan)
    : formatTanggalPanjangID(getTodayISO());

  const defaultUnit = p.jenjang === 'SMP'
    ? 'SMP'
    : (p.jenjang === 'SMA' ? 'SMA' : (isKepsek() ? 'SMP' : 'SMA'));
  $('srTemplateJenjang').value = defaultUnit;

  isiFieldSuratSesuaiJenjang(defaultUnit);
  $('modalSuratRekomendasi').classList.remove('hidden');
  setTimeout(() => $('srNomorSurat')?.focus(), 50);
}

// ============================================================
// 2B. MODAL LAPORAN HASIL & PRESTASI (PELATIH / CADANGAN ADMIN)
// ============================================================
function sinkronTampilanFormHasil() {
  const tipe = document.querySelector('input[name="hlTipeHasil"]:checked')?.value || 'tim';
  const isTim = tipe === 'tim';
  $('wrapHasilTim')?.classList.toggle('hidden', !isTim);
  $('wrapHasilIndividu')?.classList.toggle('hidden', isTim);

  const isJuaraTim = ($('hlStatusTim')?.value || 'juara') === 'juara';
  $('wrapDetailJuaraTim')?.classList.toggle('hidden', !isJuaraTim);
}

function bukaModalLaporanHasil(p) {
  pasangUIPengajuanLomba();
  activeHasilPengajuan = p;

  $('formLaporanHasilLomba')?.reset();
  $('hlPengajuanId').value = p.id;
  $('hlBuktiUtamaUrl').value = p.hasil_bukti_url || '';
  $('hlBuktiUtamaNama').value = p.hasil_bukti_nama || '';
  if ($('hlFileBuktiUtama')) $('hlFileBuktiUtama').value = '';

  if ($('hlSubJudulEvent')) {
    $('hlSubJudulEvent').textContent = `${p.nama_lomba} • ${p.penyelenggara} (${p.jenjang})`;
  }

  const alertEl = $('hlAlertKembali');
  if (alertEl) {
    if (p.status === 'disetujui' && p.catatan_penyelesaian) {
      alertEl.innerHTML = `↩️ <strong>Catatan dari ${escapeHtml(p.selesai_by_name || 'Pimpinan/Admin')}:</strong> ${escapeHtml(p.catatan_penyelesaian)}`;
      alertEl.classList.remove('hidden');
    } else {
      alertEl.classList.add('hidden');
    }
  }

  const peserta = p.peserta || [];
  const defaultTipe = p.hasil_dilaporkan_at
    ? (p.hasil_tipe === 'individu' ? 'individu' : 'tim')
    : (peserta.length === 1 ? 'individu' : 'tim');

  document.querySelectorAll('input[name="hlTipeHasil"]').forEach((r) => {
    r.checked = r.value === defaultTipe;
  });

  const ekskulNamaBersih = (p.ekskul?.nama_ekskul || '').replace(/\s*\((smp|sma)\)\s*$/i, '').trim();
  const defaultNamaTim = p.hasil_nama_tim
    || (ekskulNamaBersih ? `Tim ${ekskulNamaBersih} Putra Al-Andalus` : `Tim ${p.nama_lomba} Al-Andalus`);

  const uniqueKelas = [...new Set(peserta.map((s) => (s.kelas || '').trim()).filter(Boolean))];
  const defaultKelasTim = p.hasil_kelas_tim
    || (uniqueKelas.length > 0 && uniqueKelas.length <= 3 ? uniqueKelas.join(', ') : (p.jenjang || '-'));

  $('hlStatusTim').value = p.hasil_dilaporkan_at ? (p.hasil_meraih_prestasi ? 'juara' : 'peserta') : 'juara';
  $('hlNamaTim').value = defaultNamaTim;
  $('hlKelasTim').value = defaultKelasTim;
  $('hlCapaianTim').value = p.hasil_capaian_tim || '';
  $('hlEvaluasi').value = p.hasil_evaluasi || '';

  updateStatusBrosurUI('hlBuktiStatus', p.hasil_bukti_url || '', p.hasil_bukti_nama || '', 'Bukti Piala/Sertifikat');

  const tbody = $('hlTabelPesertaBody');
  if (tbody) {
    if (peserta.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Tidak ada daftar santri delegasi pada pengajuan ini. Gunakan mode Beregu / Tim di atas.</td></tr>';
    } else {
      tbody.innerHTML = peserta.map((s, idx) => {
        const isJuara = s.status_hasil === 'juara';
        const existingBukti = s.bukti_url
          ? `<div style="font-size:0.72rem; margin-top:3px;"><a href="${escapeHtml(s.bukti_url)}" target="_blank" rel="noopener" style="color:#2563eb; text-decoration:underline;">✓ File lama ↗</a></div>`
          : '';
        return `
          <tr data-peserta-id="${s.id}" data-nama="${escapeHtml(s.nama_siswa)}" data-old-url="${escapeHtml(s.bukti_url || '')}" data-old-nama="${escapeHtml(s.bukti_nama || '')}">
            <td>${idx + 1}</td>
            <td>
              <strong>${escapeHtml(s.nama_siswa)}</strong>
              <div class="muted" style="font-size:0.76rem;">${escapeHtml(s.kelas || '-')}${s.cabang_tanding ? ` • ${escapeHtml(s.cabang_tanding)}` : ''}</div>
            </td>
            <td>
              <select class="hl-status-peserta" style="font-size:0.82rem; padding:6px 8px;">
                <option value="peserta" ${!isJuara ? 'selected' : ''}>Peserta / Belum Juara</option>
                <option value="juara" ${isJuara ? 'selected' : ''}>🏆 Meraih Prestasi</option>
              </select>
            </td>
            <td>
              <input type="text" class="hl-capaian-peserta" value="${escapeHtml(s.capaian || '')}" placeholder="Contoh: Juara 1 / Medali Emas" ${!isJuara ? 'disabled' : ''} style="font-size:0.82rem; padding:6px 8px;" />
            </td>
            <td>
              <input type="file" class="hl-file-peserta" accept=".pdf,image/*" ${!isJuara ? 'disabled' : ''} style="font-size:0.74rem; padding:4px;" />
              ${existingBukti}
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  sinkronTampilanFormHasil();
  $('modalLaporanHasilLomba').classList.remove('hidden');
}

// ============================================================
// 3. DATA MASTER UNTUK FORM DELEGASI (EKSKUL, SANTRI, ANGGOTA)
// ============================================================
async function muatMasterPengajuan() {
  const admin = isAdmin();
  const [{ data: siswaData }, { data: anggotaData }] = await Promise.all([
    supabase.from('siswa').select('id, nis, nama_siswa, kelas').eq('aktif', true).order('nama_siswa'),
    supabase.from('anggota_ekskul').select('ekskul_id, siswa_id').eq('aktif', true)
  ]);

  cachedSiswaAll = siswaData || [];
  cachedAnggotaMap = new Map();
  for (const row of anggotaData || []) {
    const eid = Number(row.ekskul_id);
    if (!cachedAnggotaMap.has(eid)) cachedAnggotaMap.set(eid, new Set());
    cachedAnggotaMap.get(eid).add(Number(row.siswa_id));
  }

  if (admin) {
    const { data: eks } = await supabase.from('ekskul').select('id, nama_ekskul, jenjang').eq('aktif', true).order('nama_ekskul');
    cachedEkskulList = eks || [];
  } else {
    const { data: ep } = await supabase
      .from('ekskul_pelatih')
      .select('ekskul:ekskul_id (id, nama_ekskul, jenjang, aktif)')
      .eq('pelatih_id', ctx.profile.id);
    cachedEkskulList = (ep || [])
      .map((x) => x.ekskul)
      .filter((e) => e && e.aktif !== false)
      .sort((a, b) => (a.nama_ekskul || '').localeCompare(b.nama_ekskul || '', 'id'));
  }
}

function isiDropdownKelasDelegasi() {
  const sel = $('plFilterKelasSiswa');
  if (!sel) return;
  const prev = sel.value;
  const setK = new Set();
  for (const s of cachedSiswaAll) {
    const k = (s.kelas || '').trim();
    if (k) setK.add(k);
  }
  const sorted = Array.from(setK).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  sel.innerHTML = '<option value="">Semua Kelas</option>' +
    sorted.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
  if (prev && setK.has(prev)) sel.value = prev;
}

function renderDropdownSiswaDelegasi() {
  const sel = $('plPilihSiswa');
  if (!sel) return;

  const sumber = $('plSumberSiswa')?.value || 'semua';
  const ekskulId = Number($('plEkskul')?.value || 0);
  const kelasFilter = ($('plFilterKelasSiswa')?.value || '').trim();
  const q = ($('plCariSiswa')?.value || '').trim().toLowerCase();
  const sudahDipilih = new Set(draftPeserta.map((d) => Number(d.siswa_id)).filter(Boolean));

  let list = cachedSiswaAll.filter((s) => !sudahDipilih.has(Number(s.id)));

  if (sumber === 'ekskul' && ekskulId) {
    const memberSet = cachedAnggotaMap.get(ekskulId) || new Set();
    list = list.filter((s) => memberSet.has(Number(s.id)));
  }

  if (kelasFilter) {
    list = list.filter((s) => (s.kelas || '').trim() === kelasFilter);
  }

  if (q) {
    list = list.filter((s) =>
      (s.nama_siswa || '').toLowerCase().includes(q) ||
      (s.kelas || '').toLowerCase().includes(q) ||
      (s.nis || '').toLowerCase().includes(q)
    );
  }

  if (list.length === 0) {
    sel.innerHTML = '<option value="">-- Tidak ada santri cocok --</option>';
    return;
  }

  sel.innerHTML = `<option value="">-- Pilih Santri (${list.length}) --</option>` +
    list.map((s) => `<option value="${s.id}">${escapeHtml(s.nama_siswa)} - ${escapeHtml(s.kelas || '-')}</option>`).join('');

  if ((q || kelasFilter) && list.length === 1) {
    sel.value = String(list[0].id);
  }
}

function cekBentrokSantri(siswaId, tanggalISO, ignorePengajuanId) {
  if (!siswaId || !tanggalISO) return null;
  for (const p of cachedPengajuan) {
    if (ignorePengajuanId && Number(p.id) === Number(ignorePengajuanId)) continue;
    if (p.status === 'ditolak') continue;
    if (!p.tanggal_pelaksanaan || p.tanggal_pelaksanaan !== tanggalISO) continue;
    const peserta = p.peserta || [];
    if (peserta.some((x) => Number(x.siswa_id) === Number(siswaId))) {
      return p.nama_lomba;
    }
  }
  return null;
}

function renderTabelDraftDelegasi() {
  const tbody = $('plTabelDelegasiBody');
  const badge = $('plBadgeJmlDelegasi');
  if (!tbody) return;

  if (badge) badge.textContent = `${draftPeserta.length} Santri`;

  if (draftPeserta.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Belum ada santri delegasi dipilih.</td></tr>';
    return;
  }

  const tgl = $('plTanggal')?.value || '';
  const editId = Number($('plEditId')?.value || 0);

  tbody.innerHTML = draftPeserta.map((d, idx) => {
    const bentrok = cekBentrokSantri(d.siswa_id, tgl, editId);
    const warnHtml = bentrok
      ? `<div style="font-size:0.74rem; color:#b45309; margin-top:2px;">⚠️ Tanggal sama dengan "${escapeHtml(bentrok)}"</div>`
      : '';
    return `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(d.nama_siswa)}</strong>${warnHtml}</td>
        <td style="white-space:nowrap;">${escapeHtml(d.kelas || '-')}</td>
        <td>${escapeHtml(d.cabang_tanding || '-')}</td>
        <td><span class="badge ${d.peran === 'Inti' ? 'badge-disetujui' : 'badge-menunggu'}">${escapeHtml(d.peran)}</span></td>
        <td>
          <button type="button" class="btn btn-danger btn-sm btn-hapus-draft-delegasi" data-idx="${idx}" title="Hapus">✕</button>
        </td>
      </tr>
    `;
  }).join('');
}

// ============================================================
// 4. MUAT & RENDER PAPAN INFO LOMBA + PENGAJUAN
// ============================================================
export async function muatPengajuanLomba() {
  pasangUIPengajuanLomba();

  const admin = isAdmin();
  $('btnBukaModalInfoLomba')?.classList.toggle('hidden', !admin);
  if ($('judulDaftarPengajuan')) {
    $('judulDaftarPengajuan').textContent = admin
      ? '📋 Daftar Pengajuan Lomba Masuk (Semua Pelatih)'
      : '📋 Daftar Pengajuan Lomba Saya';
  }

  const [{ data: infoData, error: errInfo }, { data: pengajuanData, error: errPeng }] = await Promise.all([
    supabase
      .from('info_lomba')
      .select('*')
      .order('status', { ascending: true })
      .order('tanggal_deadline', { ascending: true, nullsFirst: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('pengajuan_lomba')
      .select(`
        *,
        pelatih:pelatih_id (id, nama_lengkap),
        reviewer:reviewed_by (id, nama_lengkap, jabatan),
        ekskul:ekskul_id (id, nama_ekskul),
        peserta:pengajuan_lomba_peserta (id, siswa_id, nama_siswa, kelas, cabang_tanding, peran, status_hasil, capaian, bukti_url, bukti_nama, siswa:siswa_id (nis))
      `)
      .order('created_at', { ascending: false })
  ]);

  if (errInfo) {
    if ($('gridInfoLomba')) {
      $('gridInfoLomba').innerHTML = `<p class="empty-state" style="grid-column:1/-1;">Tabel info_lomba belum siap (${escapeHtml(errInfo.message)}).</p>`;
    }
    return;
  }

  cachedInfoLomba = infoData || [];
  cachedPengajuan = errPeng ? [] : (pengajuanData || []);

  const badgeTab = $('badgeTabPengajuan');
  if (badgeTab) {
    const hitung = admin
      ? cachedPengajuan.filter((p) => p.status === 'diajukan' || p.status === 'hasil_dilaporkan').length
      : cachedInfoLomba.filter((i) => i.status === 'dibuka').length
        + cachedPengajuan.filter((p) => p.status === 'disetujui' || p.status === 'revisi').length;
    if (hitung > 0) {
      badgeTab.textContent = String(hitung);
      badgeTab.classList.remove('hidden');
    } else {
      badgeTab.classList.add('hidden');
    }
  }

  renderInfoLomba();
  renderPengajuanLomba();
}

function renderInfoLomba() {
  const wrap = $('gridInfoLomba');
  if (!wrap) return;

  const list = tampilkanInfoTutup
    ? cachedInfoLomba
    : cachedInfoLomba.filter((i) => i.status === 'dibuka');

  if (list.length === 0) {
    wrap.innerHTML = `<p class="empty-state" style="grid-column:1/-1;">${isAdmin() ? 'Belum ada info lomba diposting. Klik "+ Posting Info Lomba" untuk membagikan ke semua pelatih.' : 'Belum ada informasi lomba terbuka dari Admin saat ini. Anda tetap bisa mengajukan lomba mandiri di bawah.'}</p>`;
    return;
  }

  const admin = isAdmin();
  wrap.innerHTML = list.map((item) => {
    const linkSafe = amanUrl(item.link_juknis);
    const brosurSafe = amanUrl(item.brosur_url);
    const isOpen = item.status === 'dibuka';
    const borderTop = isOpen ? '#2563eb' : '#94a3b8';

    return `
      <div class="card mb-0" style="padding:16px; border-top:4px solid ${borderTop}; background:${isOpen ? '#ffffff' : '#f8fafc'};">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
          <div>
            <div style="font-weight:800; font-size:0.98rem; color:#1e3a8a;">${escapeHtml(item.nama_lomba)}</div>
            <div class="muted" style="font-size:0.82rem;">${escapeHtml(item.penyelenggara)}${item.kategori_bidang ? ` • ${escapeHtml(item.kategori_bidang)}` : ''}</div>
          </div>
          <span class="badge ${isOpen ? 'badge-disetujui' : 'badge-ditolak'}">${isOpen ? 'Dibuka' : 'Ditutup'}</span>
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
          ${badgeJenjangHtml(item.jenjang)}
          <span class="chip">${escapeHtml(item.tingkat || 'Kabupaten/Kota')}</span>
          <span class="chip">${escapeHtml(item.mode_pelaksanaan || 'Offline')}</span>
          ${badgeDeadlineHtml(item.tanggal_deadline)}
        </div>

        <div style="font-size:0.84rem; color:#334155; display:flex; flex-direction:column; gap:3px; margin-bottom:10px;">
          ${item.tanggal_deadline ? `<div><strong>Batas Daftar:</strong> ${escapeHtml(formatTanggalSingkatID(item.tanggal_deadline))}</div>` : ''}
          ${item.tanggal_pelaksanaan ? `<div><strong>Tanggal Lomba:</strong> ${escapeHtml(formatTanggalSingkatID(item.tanggal_pelaksanaan))}</div>` : ''}
          ${item.lokasi ? `<div><strong>Lokasi:</strong> ${escapeHtml(item.lokasi)}</div>` : ''}
          <div><strong>Biaya:</strong> ${escapeHtml(formatRupiah(item.biaya_pendaftaran))}</div>
          ${item.deskripsi ? `<div class="muted" style="margin-top:3px;">${escapeHtml(item.deskripsi)}</div>` : ''}
        </div>

        <div class="jurnal-footer" style="margin-top:8px; padding-top:10px;">
          <div class="inline-actions">
            ${brosurSafe ? `<a href="${escapeHtml(brosurSafe)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" title="${escapeHtml(item.brosur_nama || 'Buka Brosur di Google Drive')}">📎 Brosur (Drive) ↗</a>` : ''}
            ${linkSafe ? `<a href="${escapeHtml(linkSafe)}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">🔗 Link ↗</a>` : ''}
            ${isOpen ? `<button type="button" class="btn btn-primary btn-sm btn-ajukan-dari-info" data-id="${item.id}">🚀 Ajukan Delegasi</button>` : ''}
          </div>
          ${admin ? `
            <div class="inline-actions">
              <button type="button" class="btn btn-soft btn-sm btn-edit-info-lomba" data-id="${item.id}">✏️</button>
              <button type="button" class="btn btn-soft btn-sm btn-toggle-info-lomba" data-id="${item.id}" title="${isOpen ? 'Tutup Info' : 'Buka Kembali'}">${isOpen ? '🔒' : '🔓'}</button>
              <button type="button" class="btn btn-danger btn-sm btn-hapus-info-lomba" data-id="${item.id}">🗑️</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function renderPengajuanLomba() {
  const wrap = $('listPengajuanLomba');
  const badgeRing = $('ringkasanPengajuanLomba');
  if (!wrap) return;

  const stFilter = $('filterStatusPengajuan')?.value || '';
  const jFilter = $('filterJenjangPengajuan')?.value || '';
  const q = ($('cariPengajuanLomba')?.value || '').trim().toLowerCase();

  const filtered = cachedPengajuan.filter((p) => {
    if (stFilter && p.status !== stFilter) return false;
    if (jFilter && p.jenjang !== jFilter) return false;
    if (q) {
      const pesertaNames = (p.peserta || []).map((x) => `${x.nama_siswa} ${x.kelas} ${x.cabang_tanding || ''} ${x.capaian || ''}`).join(' ');
      const hay = [
        p.nama_lomba, p.penyelenggara, p.lokasi, p.jenjang,
        p.pelatih?.nama_lengkap, p.ekskul?.nama_ekskul,
        p.reviewed_by_name, p.reviewed_by_jabatan,
        p.selesai_by_name, p.hasil_nama_tim, p.hasil_capaian_tim, pesertaNames
      ].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  if (badgeRing) {
    badgeRing.textContent = `${filtered.length} Pengajuan`;
  }

  if (filtered.length === 0) {
    wrap.innerHTML = '<p class="empty-state">Belum ada pengajuan lomba yang cocok dengan filter ini.</p>';
    return;
  }

  const admin = isAdmin();
  const kepsek = isKepsek();

  wrap.innerHTML = filtered.map((p) => {
    const meta = STATUS_META[p.status] || { label: p.status, cls: 'badge-menunggu' };
    const linkSafe = amanUrl(p.link_juknis);
    const brosurSafe = amanUrl(p.brosur_url);
    const suratSmaSafe = amanUrl(p.surat_rekom_sma_url);
    const suratSmpSafe = amanUrl(p.surat_rekom_smp_url);
    const peserta = p.peserta || [];

    const sudahAcc = p.status === 'disetujui' || p.status === 'hasil_dilaporkan' || p.status === 'selesai';
    const milikPelatih = !admin && p.pelatih_id === ctx.profile?.id;
    const bisaEditPelatih = milikPelatih && (p.status === 'diajukan' || p.status === 'revisi');
    const bisaLaporHasilPelatih = milikPelatih && (p.status === 'disetujui' || p.status === 'hasil_dilaporkan');
    const bisaLaporHasilAdminCadangan = admin && !kepsek && (p.status === 'disetujui' || p.status === 'hasil_dilaporkan');
    const bisaBuatSuratRekom = admin && sudahAcc;
    const bisaSelesaikan = admin && p.status === 'hasil_dilaporkan';
    const bisaBridge = admin && !kepsek && sudahAcc;
    const linkWADirect = !admin ? buatLinkWAAdmin(susunTeksWAPelatihKeAdmin(p)) : '';

    const borderColor = p.status === 'selesai'
      ? '#2563eb'
      : (p.status === 'hasil_dilaporkan'
          ? '#7c3aed'
          : (p.status === 'disetujui'
              ? '#10b981'
              : (p.status === 'revisi' || p.status === 'ditolak' ? '#ef4444' : '#f59e0b')));

    const pesertaHtml = peserta.length > 0
      ? `
        <div class="table-wrap" style="margin-top:10px;">
          <table>
            <thead>
              <tr>
                <th style="width:36px;">No</th>
                <th>Nama Santri Delegasi</th>
                <th>Kelas</th>
                <th>Cabang / Bidang</th>
                <th>Peran</th>
                ${bisaBridge ? '<th style="width:130px;">Catat Manual</th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${peserta.map((s, idx) => `
                <tr>
                  <td>${idx + 1}</td>
                  <td><strong>${escapeHtml(s.nama_siswa)}</strong></td>
                  <td style="white-space:nowrap;">${escapeHtml(s.kelas || '-')}</td>
                  <td>${escapeHtml(s.cabang_tanding || '-')}</td>
                  <td><span class="badge ${s.peran === 'Inti' ? 'badge-disetujui' : 'badge-menunggu'}">${escapeHtml(s.peran || 'Inti')}</span></td>
                  ${bisaBridge ? `
                    <td>
                      <button type="button" class="btn btn-soft btn-sm btn-catat-prestasi-santri"
                        data-pengajuan-id="${p.id}"
                        data-nama-santri="${escapeHtml(s.nama_siswa)}"
                        data-kelas-santri="${escapeHtml(s.kelas || '')}">🏅 Catat 03.08</button>
                    </td>
                  ` : ''}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `
      : '<div class="muted" style="font-size:0.84rem; margin-top:8px;">Belum ada santri delegasi dilampirkan.</div>';

    return `
      <div class="card mb-0" style="padding:18px; border-left:4px solid ${borderColor};">
        <div class="jurnal-top">
          <div>
            <div class="jurnal-title">${escapeHtml(p.nama_lomba)}</div>
            <div class="muted" style="font-size:0.84rem;">
              ${escapeHtml(p.penyelenggara)} &bull;
              Diajukan oleh <strong>${escapeHtml(p.pelatih?.nama_lengkap || '-')}</strong>
              ${p.ekskul?.nama_ekskul ? ` (${escapeHtml(p.ekskul.nama_ekskul)})` : ''}
            </div>
          </div>
          <span class="badge ${meta.cls}">${escapeHtml(meta.label)}</span>
        </div>

        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;">
          ${badgeJenjangHtml(p.jenjang)}
          <span class="chip">${escapeHtml(p.tingkat || 'Kabupaten/Kota')}</span>
          <span class="chip">${escapeHtml(p.mode_pelaksanaan || 'Offline')}</span>
          ${p.tanggal_pelaksanaan ? `<span class="chip">📅 Lomba: ${escapeHtml(formatTanggalSingkatID(p.tanggal_pelaksanaan))}</span>` : ''}
          ${p.lokasi ? `<span class="chip">📍 ${escapeHtml(p.lokasi)}</span>` : ''}
          <span class="chip">💰 ${escapeHtml(formatRupiah(p.estimasi_biaya))}</span>
          ${p.status === 'diajukan' || p.status === 'revisi' ? badgeDeadlineHtml(p.tanggal_deadline) : ''}
        </div>

        ${p.catatan_pelatih ? `<p class="muted" style="margin-top:8px; font-size:0.86rem;"><strong>Catatan Pelatih:</strong> ${escapeHtml(p.catatan_pelatih)}</p>` : ''}

        ${renderBoxStatusReview(p)}
        ${renderBoxLaporanHasil(p)}
        ${pesertaHtml}

        <div class="jurnal-footer">
          <div class="inline-actions">
            ${brosurSafe ? `<a href="${escapeHtml(brosurSafe)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" title="${escapeHtml(p.brosur_nama || 'Buka Brosur di Google Drive')}">📎 Brosur (Drive) ↗</a>` : ''}
            ${linkSafe ? `<a href="${escapeHtml(linkSafe)}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">🔗 Link ↗</a>` : ''}
            ${suratSmaSafe ? `<a href="${escapeHtml(suratSmaSafe)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" title="Nomor: ${escapeHtml(p.surat_rekom_sma_nomor || '-')}">📄 Surat Rekom SMA (PDF) ↗</a>` : ''}
            ${suratSmpSafe ? `<a href="${escapeHtml(suratSmpSafe)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm" title="Nomor: ${escapeHtml(p.surat_rekom_smp_nomor || '-')}">📄 Surat Rekom SMP (PDF) ↗</a>` : ''}
            ${!admin ? `<a href="${escapeHtml(linkWADirect)}" target="_blank" rel="noopener" class="btn btn-success btn-sm btn-direct-wa-card" data-id="${p.id}">📲 WA Admin</a>` : ''}
            <button type="button" class="btn btn-soft btn-sm btn-salin-wa-lomba" data-id="${p.id}">${admin ? '📋 Salin Info WA' : '📋 Salin WA'}</button>
          </div>

          <div class="inline-actions">
            ${bisaEditPelatih ? `
              <button type="button" class="btn btn-primary btn-sm btn-edit-pengajuan" data-id="${p.id}">✏️ ${p.status === 'revisi' ? 'Perbaiki & Kirim Ulang' : 'Edit'}</button>
              <button type="button" class="btn btn-danger btn-sm btn-hapus-pengajuan" data-id="${p.id}">Batalkan</button>
            ` : ''}

            ${bisaBuatSuratRekom ? `
              <button type="button" class="btn btn-soft btn-sm btn-buat-surat-rekom" data-id="${p.id}">
                📄 ${suratSmaSafe || suratSmpSafe ? 'Buat Ulang Surat Rekom' : 'Buat Surat Rekomendasi'}
              </button>
            ` : ''}

            ${bisaLaporHasilPelatih ? `
              <button type="button" class="btn btn-primary btn-sm btn-lapor-hasil" data-id="${p.id}">
                🏅 ${p.status === 'hasil_dilaporkan' ? 'Edit Laporan Hasil' : 'Laporkan Hasil & Prestasi'}
              </button>
            ` : ''}

            ${bisaLaporHasilAdminCadangan ? `
              <button type="button" class="btn btn-soft btn-sm btn-lapor-hasil" data-id="${p.id}">
                🏅 ${p.status === 'hasil_dilaporkan' ? 'Edit Hasil (Admin)' : 'Isi Hasil (Cadangan)'}
              </button>
            ` : ''}

            ${admin && (p.status === 'diajukan' || p.status === 'revisi') ? `
              <button type="button" class="btn btn-success btn-sm btn-review-pengajuan" data-id="${p.id}" data-aksi="disetujui">✓ ACC / Setujui</button>
              <button type="button" class="btn btn-ghost btn-sm btn-review-pengajuan" data-id="${p.id}" data-aksi="revisi">↩️ Minta Revisi</button>
              <button type="button" class="btn btn-danger btn-sm btn-review-pengajuan" data-id="${p.id}" data-aksi="ditolak">✕ Tolak</button>
              <button type="button" class="btn btn-soft btn-sm btn-edit-pengajuan" data-id="${p.id}">✏️</button>
            ` : ''}

            ${bisaSelesaikan ? `
              <button type="button" class="btn btn-success btn-sm btn-selesaikan-lomba" data-id="${p.id}">🏁 Selesaikan &amp; Arsipkan</button>
              <button type="button" class="btn btn-ghost btn-sm btn-kembalikan-hasil" data-id="${p.id}">↩️ Minta Lengkapi Hasil</button>
            ` : ''}

            ${bisaBridge ? `
              <button type="button" class="btn btn-soft btn-sm btn-ke-program-lomba" data-id="${p.id}">➡️ Isi Program Lomba (03.07)</button>
            ` : ''}

            ${admin ? `<button type="button" class="btn btn-danger btn-sm btn-hapus-pengajuan" data-id="${p.id}" title="Hapus permanen">🗑️</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

// ============================================================
// 5. MODAL HELPERS (INFO LOMBA & PENGAJUAN DELEGASI)
// ============================================================
function updateStatusBrosurUI(statusElId, url, nama, labelJenis = 'Brosur') {
  const el = $(statusElId);
  if (!el) return;
  if (url) {
    el.innerHTML = `✅ ${escapeHtml(labelJenis)} tersimpan di Drive: <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="color:#2563eb; font-weight:700; text-decoration:underline;">${escapeHtml(nama || 'Lihat File ↗')}</a> <span class="muted">(pilih file baru jika ingin mengganti)</span>`;
  } else {
    el.innerHTML = 'Opsional (maks. 8 MB, PDF/JPG/PNG). File otomatis masuk ke folder <strong>Berkas Perlombaan</strong> di Google Drive.';
  }
}

function bukaModalInfoLomba(item = null) {
  pasangUIPengajuanLomba();
  $('formInfoLomba')?.reset();
  $('infoLombaId').value = item ? item.id : '';
  $('ilBrosurUrl').value = item?.brosur_url || '';
  $('ilBrosurNama').value = item?.brosur_nama || '';
  if ($('ilFileBrosur')) $('ilFileBrosur').value = '';
  updateStatusBrosurUI('ilBrosurStatus', item?.brosur_url || '', item?.brosur_nama || '', 'Brosur');
  $('judulModalInfoLomba').textContent = item ? '✏️ Edit Info Lomba' : '📢 Posting Info Lomba Baru';

  if (item) {
    $('ilNama').value = item.nama_lomba || '';
    $('ilPenyelenggara').value = item.penyelenggara || '';
    $('ilJenjang').value = item.jenjang || 'SMP & SMA';
    $('ilTingkat').value = item.tingkat || 'Kabupaten/Kota';
    $('ilMode').value = item.mode_pelaksanaan || 'Offline';
    $('ilBidang').value = item.kategori_bidang || '';
    $('ilLokasi').value = item.lokasi || '';
    $('ilDeadline').value = item.tanggal_deadline || '';
    $('ilTanggal').value = item.tanggal_pelaksanaan || '';
    $('ilBiaya').value = item.biaya_pendaftaran || 0;
    $('ilLink').value = item.link_juknis || '';
    $('ilDeskripsi').value = item.deskripsi || '';
  }

  $('modalInfoLomba').classList.remove('hidden');
  setTimeout(() => $('ilNama')?.focus(), 50);
}

async function bukaModalPengajuan({ infoItem = null, editItem = null } = {}) {
  pasangUIPengajuanLomba();
  await muatMasterPengajuan();

  $('formPengajuanLomba')?.reset();
  $('plEditId').value = editItem ? editItem.id : '';
  $('plInfoLombaId').value = editItem ? (editItem.info_lomba_id || '') : (infoItem ? infoItem.id : '');
  if ($('plFileBrosur')) $('plFileBrosur').value = '';

  const selEkskul = $('plEkskul');
  if (selEkskul) {
    selEkskul.innerHTML = '<option value="">-- Umum / Lintas Ekskul --</option>' +
      cachedEkskulList.map((e) => `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}</option>`).join('');
  }

  if (editItem) {
    $('judulModalPengajuan').textContent = '✏️ Edit Pengajuan Lomba & Delegasi';
    $('btnSimpanPengajuan').textContent = editItem.status === 'revisi' ? '🚀 Kirim Ulang Perbaikan' : '💾 Simpan Perubahan';
    $('plNama').value = editItem.nama_lomba || '';
    $('plPenyelenggara').value = editItem.penyelenggara || '';
    $('plJenjang').value = editItem.jenjang || 'SMA';
    $('plEkskul').value = editItem.ekskul_id ? String(editItem.ekskul_id) : '';
    $('plTingkat').value = editItem.tingkat || 'Kabupaten/Kota';
    $('plMode').value = editItem.mode_pelaksanaan || 'Offline';
    $('plDeadline').value = editItem.tanggal_deadline || '';
    $('plTanggal').value = editItem.tanggal_pelaksanaan || '';
    $('plBiaya').value = editItem.estimasi_biaya || 0;
    $('plLokasi').value = editItem.lokasi || '';
    $('plLink').value = editItem.link_juknis || '';
    $('plBrosurUrl').value = editItem.brosur_url || '';
    $('plBrosurNama').value = editItem.brosur_nama || '';
    $('plCatatanPelatih').value = editItem.catatan_pelatih || '';
    draftPeserta = (editItem.peserta || []).map((x) => ({
      siswa_id: x.siswa_id || null,
      nama_siswa: x.nama_siswa || '',
      kelas: x.kelas || '',
      cabang_tanding: x.cabang_tanding || '',
      peran: x.peran || 'Inti'
    }));
  } else if (infoItem) {
    $('judulModalPengajuan').textContent = '🚀 Ajukan Delegasi dari Info Lomba';
    $('btnSimpanPengajuan').textContent = '🚀 Kirim Pengajuan';
    $('plNama').value = infoItem.nama_lomba || '';
    $('plPenyelenggara').value = infoItem.penyelenggara || '';
    $('plJenjang').value = infoItem.jenjang || 'SMP & SMA';
    $('plTingkat').value = infoItem.tingkat || 'Kabupaten/Kota';
    $('plMode').value = infoItem.mode_pelaksanaan || 'Offline';
    $('plDeadline').value = infoItem.tanggal_deadline || '';
    $('plTanggal').value = infoItem.tanggal_pelaksanaan || '';
    $('plBiaya').value = infoItem.biaya_pendaftaran || 0;
    $('plLokasi').value = infoItem.lokasi || '';
    $('plLink').value = infoItem.link_juknis || '';
    $('plBrosurUrl').value = infoItem.brosur_url || '';
    $('plBrosurNama').value = infoItem.brosur_nama || '';
    if (cachedEkskulList.length === 1) {
      $('plEkskul').value = String(cachedEkskulList[0].id);
    }
    draftPeserta = [];
  } else {
    $('judulModalPengajuan').textContent = '🚀 Ajukan Lomba Mandiri & Delegasi Santri';
    $('btnSimpanPengajuan').textContent = '🚀 Kirim Pengajuan';
    $('plBrosurUrl').value = '';
    $('plBrosurNama').value = '';
    if (cachedEkskulList.length === 1) {
      $('plEkskul').value = String(cachedEkskulList[0].id);
      if (cachedEkskulList[0].jenjang === 'SMP' || cachedEkskulList[0].jenjang === 'SMA') {
        $('plJenjang').value = cachedEkskulList[0].jenjang;
      }
    }
    draftPeserta = [];
  }

  updateStatusBrosurUI('plBrosurStatus', $('plBrosurUrl').value, $('plBrosurNama').value, 'Brosur');

  $('plSumberSiswa').value = $('plEkskul').value ? 'ekskul' : 'semua';
  isiDropdownKelasDelegasi();
  renderDropdownSiswaDelegasi();
  renderTabelDraftDelegasi();

  $('modalPengajuanLomba').classList.remove('hidden');
  setTimeout(() => $('plNama')?.focus(), 50);
}

// ============================================================
// 6. SAMBUNGAN OTOMATIS KE FORM 03.07 & 03.08
// ============================================================
function aktifkanSubTabBinaPrestasi(targetId) {
  const viewBP = $('viewBinaPrestasi');
  if (!viewBP) return;
  viewBP.querySelectorAll('.sub-tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.subtab === targetId);
  });
  viewBP.querySelectorAll('.subtab-content').forEach((c) => {
    const show = c.id === targetId;
    c.classList.toggle('active', show);
    c.classList.toggle('hidden', !show);
  });
}

function isiFormProgramLomba0307(p) {
  aktifkanSubTabBinaPrestasi('subProgramLomba');

  if ($('lombaNama')) {
    const labelJenjang = p.jenjang ? ` (${p.jenjang})` : '';
    $('lombaNama').value = p.nama_lomba.includes(p.jenjang) ? p.nama_lomba : `${p.nama_lomba}${labelJenjang}`;
  }
  if ($('lombaPenyelenggara')) {
    $('lombaPenyelenggara').value = p.penyelenggara || '';
  }

  const picker = $('lombaBulanPicker');
  if (picker && p.tanggal_pelaksanaan && /^\d{4}-\d{2}-\d{2}$/.test(p.tanggal_pelaksanaan)) {
    const bulanNum = String(Number(p.tanggal_pelaksanaan.split('-')[1]));
    picker.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.checked = String(cb.value) === bulanNum;
    });
  }

  $('formTambahLomba')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  showToast('Form Program Lomba (03.07) terisi otomatis — cek bulan lalu klik Simpan!');
}

function isiFormDaftarPrestasi0308(p, namaSantri, kelasSantri) {
  aktifkanSubTabBinaPrestasi('subDaftarPrestasi');

  if ($('prestasiEvent')) $('prestasiEvent').value = p.nama_lomba || '';
  if ($('prestasiPenyelenggara')) $('prestasiPenyelenggara').value = p.penyelenggara || '';
  if ($('prestasiSantri')) $('prestasiSantri').value = namaSantri || '';
  if ($('prestasiKelas')) $('prestasiKelas').value = kelasSantri || '';
  if ($('prestasiTanggal') && p.tanggal_pelaksanaan) $('prestasiTanggal').value = p.tanggal_pelaksanaan;
  if ($('prestasiCapaian')) $('prestasiCapaian').value = '';

  $('formTambahPrestasi')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => $('prestasiCapaian')?.focus(), 350);
  showToast(`Data ${namaSantri} masuk ke Form Prestasi (03.08) — isi capaian juara & unggah sertifikat lalu Simpan!`);
}

async function salinInfoWALomba(p) {
  const teks = isAdmin() ? susunRingkasanWAAdmin(p) : susunTeksWAPelatihKeAdmin(p);
  try {
    await navigator.clipboard.writeText(teks);
    showToast(isAdmin() ? 'Ringkasan delegasi lomba disalin untuk WhatsApp!' : 'Pesan WA ke Admin berhasil disalin!');
  } catch {
    prompt('Salin teks WhatsApp berikut:', teks);
  }
}

// ============================================================
// 7. INISIALISASI EVENT LISTENER
// ============================================================
export function initPengajuanLombaModule(context) {
  ctx = context;
  pasangUIPengajuanLomba();

  const btnTab = $('viewBinaPrestasi')?.querySelector('[data-subtab="subPengajuanLomba"]');
  btnTab?.addEventListener('click', () => {
    aktifkanSubTabBinaPrestasi('subPengajuanLomba');
    muatPengajuanLomba();
  });

  $('btnMuatPengajuanLomba')?.addEventListener('click', muatPengajuanLomba);
  $('chkTampilInfoTutup')?.addEventListener('change', (e) => {
    tampilkanInfoTutup = e.target.checked;
    renderInfoLomba();
  });

  $('filterStatusPengajuan')?.addEventListener('change', renderPengajuanLomba);
  $('filterJenjangPengajuan')?.addEventListener('change', renderPengajuanLomba);
  $('cariPengajuanLomba')?.addEventListener('input', renderPengajuanLomba);

  $('btnBukaModalInfoLomba')?.addEventListener('click', () => bukaModalInfoLomba(null));
  $('btnAjukanLombaMandiri')?.addEventListener('click', () => bukaModalPengajuan());

  // Tutup modal Konfirmasi WA
  const tutupWA = () => $('modalKonfirmasiWALomba')?.classList.add('hidden');
  $('btnTutupModalWALomba')?.addEventListener('click', tutupWA);
  $('btnSelesaiModalWA')?.addEventListener('click', tutupWA);
  $('modalKonfirmasiWALomba')?.addEventListener('click', (e) => {
    if (e.target === $('modalKonfirmasiWALomba')) tutupWA();
  });

  $('btnSalinPesanModalWA')?.addEventListener('click', async () => {
    const teks = $('waPreviewTeksLomba')?.value || '';
    if (!teks) return;
    try {
      await navigator.clipboard.writeText(teks);
      showToast('Pesan WA berhasil disalin!');
    } catch {
      $('waPreviewTeksLomba')?.select();
      prompt('Salin pesan WA berikut:', teks);
    }
  });

  $('btnDirectWAAdmin')?.addEventListener('click', () => {
    const teks = $('waPreviewTeksLomba')?.value || '';
    if (teks && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(teks).catch(() => {});
    }
    showToast('Membuka WhatsApp Admin Bina Prestasi...');
  });

  // Modal Surat Rekomendasi / Keterangan Aktif Sekolah (Drive PDF)
  const tutupSurat = () => $('modalSuratRekomendasi')?.classList.add('hidden');
  $('btnTutupModalSurat')?.addEventListener('click', tutupSurat);
  $('btnBatalSurat')?.addEventListener('click', tutupSurat);
  $('modalSuratRekomendasi')?.addEventListener('click', (e) => {
    if (e.target === $('modalSuratRekomendasi')) tutupSurat();
  });

  $('srTemplateJenjang')?.addEventListener('change', (e) => {
    isiFieldSuratSesuaiJenjang(e.target.value);
  });

  $('formSuratRekomendasi')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeSuratPengajuan) return;
    if (!GAS_WEBAPP_URL) {
      return alert('URL Google Apps Script tidak ditemukan di js/config.js.');
    }

    const p = activeSuratPengajuan;
    const unit = $('srTemplateJenjang').value; // 'SMA' atau 'SMP'
    const kodeForm = unit === 'SMP' ? 'SKET_SMP' : 'SKET_SMA';
    const nomorSurat = $('srNomorSurat').value.trim();
    const tanggalSuratISO = $('srTanggalSurat').value || getTodayISO();
    const tahunPelajaran = $('srTahunPelajaran').value.trim() || '2026/2027';
    const namaLomba = $('srNamaLomba').value.trim();
    const penyelenggara = $('srPenyelenggara').value.trim();
    const tanggalLomba = $('srTanggalLomba').value.trim();
    const listItems = $('srDaftarSantri').value
      .split(/\r?\n/)
      .map((line) => line.replace(/^\d+\.\s*/, '').trim())
      .filter(Boolean);

    if (listItems.length === 0) {
      return alert('Daftar santri tidak boleh kosong.');
    }

    const btn = $('btnCetakSuratDrive');
    const teksAsli = btn.textContent;
    btn.disabled = true;
    btn.textContent = '⏳ Membuat PDF di Drive...';

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) {
        throw new Error('Sesi login habis. Silakan login ulang.');
      }

      const safeLomba = namaLomba.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '_').slice(0, 42) || 'Lomba';
      const namaFile = `Surat_Keterangan_Lomba_${unit}_${tanggalSuratISO}_${safeLomba}`;

      const payload = {
        action: 'generate_doc',
        accessToken: session.access_token,
        kodeForm,
        namaFile,
        listTag: '<<DAFTAR_SANTRI>>',
        listItems,
        fields: {
          NOMOR_SURAT: nomorSurat,
          TAHUN_PELAJARAN: tahunPelajaran,
          NAMA_LOMBA: namaLomba,
          PENYELENGGARA: penyelenggara,
          TANGGAL_LOMBA: tanggalLomba,
          TANGGAL_SURAT: formatTanggalPanjangID(tanggalSuratISO)
        }
      };

      const res = await fetch(GAS_WEBAPP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const hasil = await res.json();
      if (hasil.status !== 'success' || !hasil.pdfUrl) {
        throw new Error(hasil.message || 'Gagal menghasilkan PDF di Google Drive.');
      }

      // Simpan tautan PDF surat ke Supabase agar Pelatih, Admin & Kepsek langsung bisa mengunduhnya
      const updateCols = unit === 'SMP'
        ? { surat_rekom_smp_url: hasil.pdfUrl, surat_rekom_smp_nomor: nomorSurat }
        : { surat_rekom_sma_url: hasil.pdfUrl, surat_rekom_sma_nomor: nomorSurat };

      const { error: errUp } = await supabase
        .from('pengajuan_lomba')
        .update({ ...updateCols, updated_at: new Date().toISOString() })
        .eq('id', p.id);
      if (errUp) throw errUp;

      if ($('srHasilDriveLink')) $('srHasilDriveLink').href = hasil.pdfUrl;
      $('srHasilDriveBox')?.classList.remove('hidden');

      showToast(`Surat Rekomendasi ${unit} berhasil disimpan ke Google Drive!`);
      window.open(hasil.pdfUrl, '_blank', 'noopener');
      await muatPengajuanLomba();
      activeSuratPengajuan = cachedPengajuan.find((x) => x.id === p.id) || p;
    } catch (err) {
      alert('Gagal membuat Surat Rekomendasi:\n' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = teksAsli;
    }
  });

  // Modal Laporan Hasil & Prestasi
  const tutupHasil = () => $('modalLaporanHasilLomba')?.classList.add('hidden');
  $('btnTutupModalHasil')?.addEventListener('click', tutupHasil);
  $('btnBatalHasil')?.addEventListener('click', tutupHasil);
  $('modalLaporanHasilLomba')?.addEventListener('click', (e) => {
    if (e.target === $('modalLaporanHasilLomba')) tutupHasil();
  });

  document.querySelectorAll('input[name="hlTipeHasil"]').forEach((r) => {
    r.addEventListener('change', sinkronTampilanFormHasil);
  });
  $('hlStatusTim')?.addEventListener('change', sinkronTampilanFormHasil);

  $('hlTabelPesertaBody')?.addEventListener('change', (e) => {
    const sel = e.target.closest('.hl-status-peserta');
    if (!sel) return;
    const tr = sel.closest('tr');
    const isJuara = sel.value === 'juara';
    const inpCap = tr?.querySelector('.hl-capaian-peserta');
    const inpFile = tr?.querySelector('.hl-file-peserta');
    if (inpCap) {
      inpCap.disabled = !isJuara;
      if (!isJuara) inpCap.value = '';
      else inpCap.focus();
    }
    if (inpFile) {
      inpFile.disabled = !isJuara;
      if (!isJuara) inpFile.value = '';
    }
  });

  $('formLaporanHasilLomba')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeHasilPengajuan) return;

    const p = activeHasilPengajuan;
    const tipe = document.querySelector('input[name="hlTipeHasil"]:checked')?.value || 'tim';
    const btn = $('btnSimpanHasilLomba');
    const teksAsli = btn.textContent;

    const isJuaraTim = ($('hlStatusTim')?.value || 'juara') === 'juara';
    const namaTim = $('hlNamaTim').value.trim();
    const kelasTim = $('hlKelasTim').value.trim();
    const capaianTim = $('hlCapaianTim').value.trim();
    const evaluasi = $('hlEvaluasi').value.trim();

    if (tipe === 'tim' && isJuaraTim) {
      if (!namaTim) return alert('Nama tim wajib diisi.');
      if (!capaianTim) return alert('Capaian / peringkat juara tim wajib diisi.');
    }

    const pesertaRows = [];
    if (tipe === 'individu') {
      const trs = Array.from($('hlTabelPesertaBody')?.querySelectorAll('tr[data-peserta-id]') || []);
      for (const tr of trs) {
        const st = tr.querySelector('.hl-status-peserta')?.value || 'peserta';
        const cap = tr.querySelector('.hl-capaian-peserta')?.value.trim() || '';
        const nama = tr.dataset.nama || 'Santri';
        if (st === 'juara' && !cap) {
          return alert(`Isi capaian juara untuk ${nama} terlebih dahulu.`);
        }
        pesertaRows.push({
          id: Number(tr.dataset.pesertaId),
          nama_siswa: nama,
          status_hasil: st,
          capaian: st === 'juara' ? cap : null,
          fileInput: tr.querySelector('.hl-file-peserta')?.files?.[0] || null,
          bukti_url: tr.dataset.oldUrl || null,
          bukti_nama: tr.dataset.oldNama || null
        });
      }
    }

    btn.disabled = true;

    try {
      let buktiUtamaUrl = $('hlBuktiUtamaUrl').value || null;
      let buktiUtamaNama = $('hlBuktiUtamaNama').value || null;
      const fileUtama = $('hlFileBuktiUtama')?.files?.[0] || null;
      if (fileUtama) {
        btn.textContent = '⏳ Mengunggah bukti ke Drive...';
        const up = await unggahBerkasLombaKeDrive(fileUtama, p.nama_lomba, 'Bukti_Prestasi');
        buktiUtamaUrl = up.fileUrl;
        buktiUtamaNama = up.fileName;
      }

      const pesertaPayload = [];
      for (const row of pesertaRows) {
        let bUrl = row.bukti_url;
        let bNama = row.bukti_nama;
        if (row.status_hasil === 'juara' && row.fileInput) {
          btn.textContent = `⏳ Mengunggah sertifikat ${row.nama_siswa}...`;
          const up = await unggahBerkasLombaKeDrive(row.fileInput, `${p.nama_lomba}_${row.nama_siswa}`, 'Sertifikat');
          bUrl = up.fileUrl;
          bNama = up.fileName;
        }
        pesertaPayload.push({
          id: row.id,
          status_hasil: row.status_hasil,
          capaian: row.capaian,
          bukti_url: bUrl,
          bukti_nama: bNama
        });
      }

      btn.textContent = 'Menyimpan laporan hasil...';
      const { error } = await supabase.rpc('simpan_laporan_hasil_lomba', {
        p_pengajuan_id: p.id,
        p_hasil_tipe: tipe,
        p_hasil_meraih: tipe === 'tim' ? isJuaraTim : pesertaPayload.some((x) => x.status_hasil === 'juara'),
        p_hasil_nama_tim: tipe === 'tim' ? namaTim : null,
        p_hasil_kelas_tim: tipe === 'tim' ? kelasTim : null,
        p_hasil_capaian_tim: tipe === 'tim' && isJuaraTim ? capaianTim : null,
        p_hasil_bukti_url: buktiUtamaUrl,
        p_hasil_bukti_nama: buktiUtamaNama,
        p_hasil_evaluasi: evaluasi || null,
        p_peserta_hasil: pesertaPayload
      });
      if (error) throw error;

      tutupHasil();
      await muatPengajuanLomba();

      const updatedObj = cachedPengajuan.find((x) => x.id === p.id) || {
        ...p,
        status: 'hasil_dilaporkan',
        hasil_tipe: tipe,
        hasil_meraih_prestasi: tipe === 'tim' ? isJuaraTim : pesertaPayload.some((x) => x.status_hasil === 'juara'),
        hasil_nama_tim: namaTim,
        hasil_capaian_tim: capaianTim,
        hasil_bukti_url: buktiUtamaUrl,
        hasil_evaluasi: evaluasi
      };

      if (!isAdmin()) {
        bukaModalKonfirmasiWA(updatedObj, { isLaporanHasil: true });
      } else {
        showToast('Laporan hasil lomba berhasil disimpan! Siap diselesaikan & diarsipkan.');
      }
    } catch (err) {
      alert('Gagal menyimpan laporan hasil: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = teksAsli;
    }
  });

  // Tutup modal Info Lomba
  const tutupInfo = () => $('modalInfoLomba')?.classList.add('hidden');
  $('btnTutupModalInfoLomba')?.addEventListener('click', tutupInfo);
  $('btnBatalInfoLomba')?.addEventListener('click', tutupInfo);
  $('modalInfoLomba')?.addEventListener('click', (e) => { if (e.target === $('modalInfoLomba')) tutupInfo(); });

  // Submit Info Lomba (Admin) + Upload Brosur ke Drive jika ada file dipilih
  $('formInfoLomba')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('btnSimpanInfoLomba');
    const teksAsli = btn.textContent;
    btn.disabled = true;

    const id = Number($('infoLombaId').value || 0);
    const namaLomba = $('ilNama').value.trim();
    const fileInput = $('ilFileBrosur')?.files?.[0] || null;
    let brosurUrl = $('ilBrosurUrl').value || null;
    let brosurNama = $('ilBrosurNama').value || null;

    try {
      if (fileInput) {
        btn.textContent = '⏳ Mengunggah brosur ke Drive...';
        const up = await unggahBerkasLombaKeDrive(fileInput, namaLomba, 'Brosur');
        brosurUrl = up.fileUrl;
        brosurNama = up.fileName;
      }

      btn.textContent = 'Menyimpan...';
      const payload = {
        nama_lomba: namaLomba,
        penyelenggara: $('ilPenyelenggara').value.trim(),
        jenjang: $('ilJenjang').value,
        tingkat: $('ilTingkat').value,
        mode_pelaksanaan: $('ilMode').value,
        kategori_bidang: $('ilBidang').value.trim() || null,
        lokasi: $('ilLokasi').value.trim() || null,
        tanggal_deadline: $('ilDeadline').value || null,
        tanggal_pelaksanaan: $('ilTanggal').value || null,
        biaya_pendaftaran: Number($('ilBiaya').value || 0),
        link_juknis: $('ilLink').value.trim() || null,
        brosur_url: brosurUrl,
        brosur_nama: brosurNama,
        deskripsi: $('ilDeskripsi').value.trim() || null
      };

      if (id) {
        const { error } = await supabase.from('info_lomba').update(payload).eq('id', id);
        if (error) throw error;
        showToast('Info lomba berhasil diperbarui!');
      } else {
        const { error } = await supabase.from('info_lomba').insert([{ ...payload, created_by: ctx.profile.id }]);
        if (error) throw error;
        showToast('Info lomba & brosur berhasil dipublikasikan ke seluruh pelatih!');
      }
      tutupInfo();
      await muatPengajuanLomba();
    } catch (err) {
      alert('Gagal menyimpan info lomba: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = teksAsli;
    }
  });

  // Aksi pada kartu Papan Info Lomba
  $('gridInfoLomba')?.addEventListener('click', async (e) => {
    const btnAjukan = e.target.closest('.btn-ajukan-dari-info');
    if (btnAjukan) {
      const item = cachedInfoLomba.find((x) => x.id === Number(btnAjukan.dataset.id));
      if (item) await bukaModalPengajuan({ infoItem: item });
      return;
    }

    const btnEdit = e.target.closest('.btn-edit-info-lomba');
    if (btnEdit) {
      const item = cachedInfoLomba.find((x) => x.id === Number(btnEdit.dataset.id));
      if (item) bukaModalInfoLomba(item);
      return;
    }

    const btnToggle = e.target.closest('.btn-toggle-info-lomba');
    if (btnToggle) {
      const item = cachedInfoLomba.find((x) => x.id === Number(btnToggle.dataset.id));
      if (!item) return;
      const statusBaru = item.status === 'dibuka' ? 'ditutup' : 'dibuka';
      const { error } = await supabase.from('info_lomba').update({ status: statusBaru }).eq('id', item.id);
      if (error) return alert(error.message);
      showToast(statusBaru === 'dibuka' ? 'Info lomba dibuka kembali.' : 'Info lomba ditutup.');
      await muatPengajuanLomba();
      return;
    }

    const btnHapus = e.target.closest('.btn-hapus-info-lomba');
    if (btnHapus) {
      if (!confirm('Hapus info lomba ini dari papan informasi?')) return;
      const { error } = await supabase.from('info_lomba').delete().eq('id', Number(btnHapus.dataset.id));
      if (error) return alert(error.message);
      showToast('Info lomba dihapus.');
      await muatPengajuanLomba();
    }
  });

  // Tutup modal Pengajuan Lomba
  const tutupPeng = () => $('modalPengajuanLomba')?.classList.add('hidden');
  $('btnTutupModalPengajuan')?.addEventListener('click', tutupPeng);
  $('btnBatalPengajuan')?.addEventListener('click', tutupPeng);
  $('modalPengajuanLomba')?.addEventListener('click', (e) => { if (e.target === $('modalPengajuanLomba')) tutupPeng(); });

  // Interaksi filter & tambah delegasi santri di dalam Modal Pengajuan
  $('plEkskul')?.addEventListener('change', () => {
    const eid = Number($('plEkskul').value || 0);
    const eks = cachedEkskulList.find((x) => Number(x.id) === eid);
    if (eks && (eks.jenjang === 'SMP' || eks.jenjang === 'SMA')) {
      $('plJenjang').value = eks.jenjang;
    }
    if (eid) $('plSumberSiswa').value = 'ekskul';
    renderDropdownSiswaDelegasi();
  });
  $('plSumberSiswa')?.addEventListener('change', renderDropdownSiswaDelegasi);
  $('plCariSiswa')?.addEventListener('input', renderDropdownSiswaDelegasi);
  $('plFilterKelasSiswa')?.addEventListener('change', renderDropdownSiswaDelegasi);
  $('plTanggal')?.addEventListener('change', renderTabelDraftDelegasi);

  $('btnTambahDelegasi')?.addEventListener('click', () => {
    const siswaId = Number($('plPilihSiswa').value || 0);
    if (!siswaId) return showToast('Pilih santri terlebih dahulu.');
    const siswa = cachedSiswaAll.find((s) => Number(s.id) === siswaId);
    if (!siswa) return;

    draftPeserta.push({
      siswa_id: siswa.id,
      nama_siswa: siswa.nama_siswa,
      kelas: siswa.kelas || '',
      cabang_tanding: $('plCabangTanding').value.trim(),
      peran: $('plPeranSiswa').value || 'Inti'
    });

    $('plCabangTanding').value = '';
    $('plCariSiswa').value = '';
    renderDropdownSiswaDelegasi();
    renderTabelDraftDelegasi();
  });

  $('plTabelDelegasiBody')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-hapus-draft-delegasi');
    if (!btn) return;
    draftPeserta.splice(Number(btn.dataset.idx), 1);
    renderDropdownSiswaDelegasi();
    renderTabelDraftDelegasi();
  });

  // Submit Form Pengajuan Lomba & Delegasi + Upload Brosur ke Drive
  $('formPengajuanLomba')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (draftPeserta.length === 0) {
      if (!confirm('Daftar santri delegasi masih kosong. Tetap kirim pengajuan lomba ini?')) return;
    }

    const btn = $('btnSimpanPengajuan');
    const teksAsli = btn.textContent;
    btn.disabled = true;

    const editId = Number($('plEditId').value || 0);
    const infoId = Number($('plInfoLombaId').value || 0) || null;
    const ekskulId = Number($('plEkskul').value || 0) || null;
    const namaLomba = $('plNama').value.trim();
    const fileInput = $('plFileBrosur')?.files?.[0] || null;
    let brosurUrl = $('plBrosurUrl').value || null;
    let brosurNama = $('plBrosurNama').value || null;

    const pesertaSnapshot = draftPeserta.map((d) => ({ ...d }));
    const ekskulObj = cachedEkskulList.find((x) => Number(x.id) === ekskulId) || null;

    try {
      if (fileInput) {
        btn.textContent = '⏳ Mengunggah brosur ke Drive...';
        const up = await unggahBerkasLombaKeDrive(fileInput, namaLomba, 'Brosur');
        brosurUrl = up.fileUrl;
        brosurNama = up.fileName;
      }

      btn.textContent = 'Menyimpan pengajuan...';
      const payload = {
        info_lomba_id: infoId,
        ekskul_id: ekskulId,
        nama_lomba: namaLomba,
        penyelenggara: $('plPenyelenggara').value.trim(),
        jenjang: $('plJenjang').value,
        tingkat: $('plTingkat').value,
        mode_pelaksanaan: $('plMode').value,
        lokasi: $('plLokasi').value.trim() || null,
        tanggal_deadline: $('plDeadline').value || null,
        tanggal_pelaksanaan: $('plTanggal').value || null,
        link_juknis: $('plLink').value.trim() || null,
        brosur_url: brosurUrl,
        brosur_nama: brosurNama,
        estimasi_biaya: Number($('plBiaya').value || 0),
        catatan_pelatih: $('plCatatanPelatih').value.trim() || null,
        updated_at: new Date().toISOString()
      };

      let pengajuanId = editId;
      if (editId) {
        if (!isAdmin()) payload.status = 'diajukan';
        const { error } = await supabase.from('pengajuan_lomba').update(payload).eq('id', editId);
        if (error) throw error;
      } else {
        const insertObj = {
          ...payload,
          pelatih_id: ctx.profile.id,
          status: isAdmin() ? 'disetujui' : 'diajukan'
        };
        if (isAdmin()) {
          const rev = await getIdentitasReviewerAktif();
          insertObj.reviewed_by = ctx.profile.id;
          insertObj.reviewed_at = new Date().toISOString();
          insertObj.reviewed_by_name = rev.nama;
          insertObj.reviewed_by_jabatan = rev.jabatan;
        }
        const { data: baru, error } = await supabase
          .from('pengajuan_lomba')
          .insert([insertObj])
          .select('id')
          .single();
        if (error) throw error;
        pengajuanId = baru.id;
      }

      const { error: errDel } = await supabase
        .from('pengajuan_lomba_peserta')
        .delete()
        .eq('pengajuan_id', pengajuanId);
      if (errDel) throw errDel;

      if (pesertaSnapshot.length > 0) {
        const rows = pesertaSnapshot.map((d) => ({
          pengajuan_id: pengajuanId,
          siswa_id: d.siswa_id || null,
          nama_siswa: d.nama_siswa,
          kelas: d.kelas || null,
          cabang_tanding: d.cabang_tanding || null,
          peran: d.peran || 'Inti'
        }));
        const { error: errIns } = await supabase.from('pengajuan_lomba_peserta').insert(rows);
        if (errIns) throw errIns;
      }

      tutupPeng();

      if (!isAdmin()) {
        bukaModalKonfirmasiWA({
          ...payload,
          ekskul: ekskulObj,
          pelatih: { nama_lengkap: ctx.profile?.nama_lengkap || '-' },
          peserta: pesertaSnapshot
        }, { isEdit: Boolean(editId) });
      } else {
        showToast(editId ? 'Pengajuan lomba berhasil diperbarui!' : 'Pengajuan lomba & delegasi berhasil disimpan!');
      }

      await muatPengajuanLomba();
      ctx.onDataChanged?.();
    } catch (err) {
      alert('Gagal menyimpan pengajuan: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = teksAsli;
    }
  });

  // Aksi pada daftar Pengajuan Lomba
  $('listPengajuanLomba')?.addEventListener('click', async (e) => {
    const btnDirect = e.target.closest('.btn-direct-wa-card');
    if (btnDirect) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnDirect.dataset.id));
      if (p && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(susunTeksWAPelatihKeAdmin(p)).catch(() => {});
      }
      showToast('Membuka WhatsApp Admin Bina Prestasi...');
      return;
    }

    const btnWA = e.target.closest('.btn-salin-wa-lomba');
    if (btnWA) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnWA.dataset.id));
      if (p) await salinInfoWALomba(p);
      return;
    }

    const btnSurat = e.target.closest('.btn-buat-surat-rekom');
    if (btnSurat) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnSurat.dataset.id));
      if (p) bukaModalSuratRekomendasi(p);
      return;
    }

    const btnEdit = e.target.closest('.btn-edit-pengajuan');
    if (btnEdit) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnEdit.dataset.id));
      if (p) await bukaModalPengajuan({ editItem: p });
      return;
    }

    const btnLapor = e.target.closest('.btn-lapor-hasil');
    if (btnLapor) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnLapor.dataset.id));
      if (p) bukaModalLaporanHasil(p);
      return;
    }

    const btnSelesai = e.target.closest('.btn-selesaikan-lomba');
    if (btnSelesai) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnSelesai.dataset.id));
      if (!p) return;

      const infoOtomatis = p.hasil_meraih_prestasi
        ? (p.hasil_tipe === 'tim'
            ? `1 baris tim ("${p.hasil_nama_tim || p.nama_lomba}" — ${p.hasil_capaian_tim}) akan otomatis masuk ke Daftar Prestasi (Form 03.08).`
            : `Semua santri peraih juara akan otomatis masuk ke Daftar Prestasi (Form 03.08).`)
        : 'Tidak ada capaian juara yang masuk ke Form 03.08 (tetap tersimpan sebagai arsip partisipasi).';

      const catatan = prompt(
        `Selesaikan perlombaan "${p.nama_lomba}"?\n\n${infoOtomatis}\n\nTambahkan catatan penutup (opsional):`,
        ''
      );
      if (catatan === null) return;

      btnSelesai.disabled = true;
      btnSelesai.textContent = 'Menyelesaikan...';

      try {
        const rev = await getIdentitasReviewerAktif();
        const { data: hasil, error } = await supabase.rpc('admin_selesaikan_pengajuan_lomba', {
          p_pengajuan_id: p.id,
          p_catatan: catatan.trim() || null,
          p_penyelesai_nama: rev.nama,
          p_penyelesai_jabatan: rev.jabatan
        });
        if (error) throw error;

        const jml = Number(hasil?.jumlah_prestasi_0308 || 0);
        showToast(
          jml > 0
            ? `Perlombaan selesai! ${jml} data prestasi otomatis masuk Form 03.08.`
            : `Perlombaan "${p.nama_lomba}" ditandai Selesai oleh ${rev.nama} (${rev.jabatan}).`
        );

        await Promise.all([
          muatPengajuanLomba(),
          muatDaftarPrestasi()
        ]);
        ctx.onDataChanged?.();
      } catch (err) {
        alert('Gagal menyelesaikan perlombaan: ' + err.message);
        btnSelesai.disabled = false;
        btnSelesai.textContent = '🏁 Selesaikan & Arsipkan';
      }
      return;
    }

    const btnKembalikan = e.target.closest('.btn-kembalikan-hasil');
    if (btnKembalikan) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnKembalikan.dataset.id));
      if (!p) return;

      const catatan = prompt('Tulis catatan bagian laporan hasil yang perlu dilengkapi oleh pelatih (wajib diisi):', '');
      if (catatan === null) return;
      if (!catatan.trim()) return alert('Catatan wajib diisi agar pelatih tahu bagian yang perlu dilengkapi.');

      const rev = await getIdentitasReviewerAktif();
      const { error } = await supabase.rpc('admin_kembalikan_laporan_hasil', {
        p_pengajuan_id: p.id,
        p_catatan: catatan.trim(),
        p_reviewer_nama: rev.nama,
        p_reviewer_jabatan: rev.jabatan
      });
      if (error) return alert('Gagal mengembalikan laporan hasil: ' + error.message);

      showToast('Laporan hasil dikembalikan ke pelatih untuk dilengkapi.');
      await muatPengajuanLomba();
      return;
    }

    const btnReview = e.target.closest('.btn-review-pengajuan');
    if (btnReview) {
      const id = Number(btnReview.dataset.id);
      const aksi = btnReview.dataset.aksi;
      const p = cachedPengajuan.find((x) => x.id === id);
      if (!p) return;

      let catatan = p.catatan_admin || '';
      if (aksi === 'revisi' || aksi === 'ditolak') {
        const promptText = aksi === 'revisi'
          ? 'Tulis catatan perbaikan untuk pelatih (wajib diisi):'
          : 'Tulis alasan penolakan (opsional):';
        const input = prompt(promptText, catatan);
        if (input === null) return;
        if (aksi === 'revisi' && !input.trim()) return alert('Catatan revisi wajib diisi agar pelatih tahu bagian yang perlu diperbaiki.');
        catatan = input.trim();
      } else if (aksi === 'disetujui') {
        const input = prompt('Tambahkan catatan ACC (opsional, biarkan kosong jika tidak perlu):', catatan);
        if (input === null) return;
        catatan = input.trim();
      }

      const rev = await getIdentitasReviewerAktif();

      const { error } = await supabase
        .from('pengajuan_lomba')
        .update({
          status: aksi,
          catatan_admin: catatan || null,
          reviewed_by: ctx.profile.id,
          reviewed_at: new Date().toISOString(),
          reviewed_by_name: rev.nama,
          reviewed_by_jabatan: rev.jabatan,
          updated_at: new Date().toISOString()
        })
        .eq('id', id);

      if (error) return alert('Gagal memperbarui status: ' + error.message);
      showToast(`"${p.nama_lomba}" → ${STATUS_META[aksi]?.label || aksi} oleh ${rev.nama} (${rev.jabatan}).`);
      await muatPengajuanLomba();
      return;
    }

    const btnKe0307 = e.target.closest('.btn-ke-program-lomba');
    if (btnKe0307) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnKe0307.dataset.id));
      if (p) isiFormProgramLomba0307(p);
      return;
    }

    const btnCatat0308 = e.target.closest('.btn-catat-prestasi-santri');
    if (btnCatat0308) {
      const p = cachedPengajuan.find((x) => x.id === Number(btnCatat0308.dataset.pengajuanId));
      if (p) isiFormDaftarPrestasi0308(p, btnCatat0308.dataset.namaSantri, btnCatat0308.dataset.kelasSantri);
      return;
    }

    const btnHapus = e.target.closest('.btn-hapus-pengajuan');
    if (btnHapus) {
      if (!confirm('Hapus pengajuan lomba beserta daftar delegasinya?')) return;
      const { error } = await supabase.from('pengajuan_lomba').delete().eq('id', Number(btnHapus.dataset.id));
      if (error) return alert(error.message);
      showToast('Pengajuan lomba dihapus.');
      await muatPengajuanLomba();
    }
  });
}
