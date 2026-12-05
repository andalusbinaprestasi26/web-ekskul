import {
  supabase, GAS_UPLOAD_URL, showToast, escapeHtml,
  formatTanggalID, formatTanggalSingkatID, getTodayISO
} from './config.js';

// ============================================================
// PENGIRIM UTAMA KE GOOGLE APPS SCRIPT (GENERATE PDF KE DRIVE)
// ============================================================
async function kirimFormKeDrive({ kodeForm, namaFile, tableHint = '', startRowIndex = 1, fields = {}, tableRows = [], signatures = {} }) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    return { fallback: true };
  }

  // Buka tab pratinjau segera agar tidak diblokir pop-up blocker browser
  const win = window.open('', '_blank');
  if (win) {
    win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Memproses Form ${escapeHtml(kodeForm)}...</title>
      <style>
        body { font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #f1f5f9; color: #0f172a; }
        .box { background: #fff; padding: 28px 34px; border-radius: 16px; box-shadow: 0 10px 30px rgba(15,23,42,.08); text-align: center; max-width: 420px; }
        .spin { width: 38px; height: 38px; border: 4px solid #ccfbf1; border-top-color: #0d9488; border-radius: 50%; margin: 0 auto 14px; animation: s .9s linear infinite; }
        @keyframes s { to { transform: rotate(360deg); } }
        p { color: #64748b; font-size: 14px; margin: 6px 0 0; }
      </style></head><body>
      <div class="box">
        <div class="spin"></div>
        <strong>Menyusun Form AIS-FRM-DPA.${escapeHtml(kodeForm)}</strong>
        <p>Mengisi template resmi &amp; menyimpan PDF langsung ke Google Drive...</p>
      </div></body></html>`);
  }

  showToast(`Menyimpan Form ${kodeForm} ke Google Drive...`);

  try {
    const res = await fetch(GAS_UPLOAD_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'generate_doc',
        accessToken: session.access_token,
        kodeForm,
        namaFile,
        tableHint,
        startRowIndex,
        fields,
        tableRows,
        signatures
      })
    });

    const result = await res.json();
    if (result.status !== 'success') {
      throw new Error(result.message || 'Gagal membuat PDF di Google Drive.');
    }

    showToast(`PDF Form ${kodeForm} tersimpan di Arsip Formulir Drive!`);
    if (win) {
      win.location.href = result.pdfUrl;
    } else {
      window.open(result.pdfUrl, '_blank');
    }
    return result;
  } catch (err) {
    if (win) win.close();
    alert(`Gagal membuat PDF Form ${kodeForm} di Drive:\n${err.message}`);
    return null;
  }
}

function bersihkanNamaFile(str = '') {
  return String(str).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}

// ============================================================
// FALLBACK CETAK BROWSER (KHUSUS HALAMAN PUBLIK daftar.html TANPA LOGIN)
// ============================================================
function cetakFallbackPublik(judul, kode, isiHtml) {
  const win = window.open('', '_blank', 'width=900,height=740');
  if (!win) return alert('Izinkan pop-up browser untuk mencetak bukti formulir.');
  win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>${escapeHtml(kode)}</title>
    <style>
      @page { size: A4 portrait; margin: 12mm; }
      body { font-family: "Times New Roman", serif; font-size: 11pt; color: #000; padding: 14px; }
      table { width: 100%; border-collapse: collapse; }
      .kop td { border: 1px solid #000; padding: 5px 8px; text-align: center; }
      .ttd td { width: 50%; text-align: center; vertical-align: top; padding-top: 12px; }
      .ttd img { max-height: 60px; max-width: 170px; object-fit: contain; }
      @media print { .no-print { display: none; } body { padding: 0; } }
    </style></head><body>
    <div class="no-print" style="text-align:right;margin-bottom:12px;">
      <button onclick="window.print()" style="padding:7px 14px;background:#0d9488;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:700;">🖨️ Cetak / Simpan PDF</button>
    </div>
    <table class="kop" style="margin-bottom:14px;">
      <tr><td colspan="4"><strong>PESANTREN ISLAM INTERNASIONAL AL-ANDALUS</strong><br/>Dokumen Informasi – Form (FRM)<br/><strong>${escapeHtml(judul)}</strong></td></tr>
      <tr style="font-size:9.5pt;"><td>Kode : ${escapeHtml(kode)}</td><td>Terbit/Revisi : A/0</td><td>Tanggal Terbit : 01 Juli 2024</td><td>Halaman : 1 dari 1</td></tr>
    </table>
    ${isiHtml}
    </body></html>`);
  win.document.close();
}

// ============================================================
// 1. AIS-FRM-DPA.03.01 — FORM ANGKET MINAT EKSTRAKURIKULER
// ============================================================
export async function cetakForm0301(row) {
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  const p1 = row.ekskul1?.nama_ekskul || '';
  const p2 = row.ekskul2?.nama_ekskul || '';
  const p3 = row.ekskul3?.nama_ekskul || '';

  const res = await kirimFormKeDrive({
    kodeForm: '03.01',
    namaFile: `03.01_AngketMinat_${bersihkanNamaFile(row.nama_lengkap)}_${bersihkanNamaFile(row.kelas)}`,
    fields: {
      NAMA: row.nama_lengkap || '',
      KELAS: row.kelas || '',
      NIS: row.nis || '-',
      TAHUN_AJARAN: row.tahun_ajaran || '2026/2027',
      PILIHAN_1: p1,
      PILIHAN_2: p2,
      PILIHAN_3: p3,
      TANGGAL: tgl,
      NAMA_ORTU: row.nama_ortu || ''
    },
    signatures: {
      TTD_ORTU: row.ttd_ortu || '',
      TTD_SANTRI: row.ttd_santri || ''
    }
  });

  if (res?.fallback) {
    cetakFallbackPublik('FORM ANGKET MINAT EKSTRAKURIKULER', 'AIS-FRM-DPA.03.01', `
      <p>Saya yang bertanda tangan di bawah ini:</p>
      <p>Nama lengkap : <strong>${escapeHtml(row.nama_lengkap)}</strong><br/>Kelas : ${escapeHtml(row.kelas)}<br/>NIS : ${escapeHtml(row.nis || '-')}</p>
      <p>Menyatakan bahwa selama tahun ajaran <strong>${escapeHtml(row.tahun_ajaran || '2026/2027')}</strong> akan mengikuti ekstrakurikuler pilihan:</p>
      <ol><li>${escapeHtml(p1 || '-')}</li>${p2 ? `<li>${escapeHtml(p2)}</li>` : ''}${p3 ? `<li>${escapeHtml(p3)}</li>` : ''}</ol>
      <table class="ttd">
        <tr><td>Mengetahui/Menyetujui,<br/>Orang Tua/Wali Siswa</td><td>Bogor, ${escapeHtml(tgl)}<br/>Santri</td></tr>
        <tr><td>${row.ttd_ortu ? `<img src="${row.ttd_ortu}"/>` : ''}</td><td>${row.ttd_santri ? `<img src="${row.ttd_santri}"/>` : ''}</td></tr>
        <tr><td><u>${escapeHtml(row.nama_ortu || '')}</u></td><td><u>${escapeHtml(row.nama_lengkap || '')}</u></td></tr>
      </table>
    `);
  }
}

// ============================================================
// 2. AIS-FRM-DPA.03.02 — JADWAL KEGIATAN EKSTRAKURIKULER
// ============================================================
export async function cetakForm0302(list = [], meta = {}) {
  const tableRows = list.map((e, i) => [
    String(i + 1),
    e.hari_latihan || '-',
    e.program_eskul || '-',
    e.nama_ekskul || '-',
    e.target_kelas || '-',
    e.nama_pelatih_gabung || '-',
    e.lokasi || '-',
    e.jam_latihan || '-'
  ]);

  await kirimFormKeDrive({
    kodeForm: '03.02',
    namaFile: `03.02_Jadwal_Ekskul_${bersihkanNamaFile(meta.pesantren || 'Semua')}_${bersihkanNamaFile(meta.tahun || '2026_2027')}`,
    tableHint: 'Program Eskul',
    startRowIndex: 1,
    fields: {
      PESANTREN: meta.pesantren || 'Al-Andalus',
      SEMESTER: meta.semester || 'Ganjil',
      TAHUN: meta.tahun || '2026/2027'
    },
    tableRows
  });
}

// ============================================================
// 3. AIS-FRM-DPA.03.03 — FORM PENDAFTARAN PROGRAM EKSTRAKURIKULER
// ============================================================
export async function cetakForm0303(row) {
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  const e1 = row.ekskul1?.nama_ekskul || '-';
  const e2 = row.ekskul2?.nama_ekskul || '-';

  const res = await kirimFormKeDrive({
    kodeForm: '03.03',
    namaFile: `03.03_Pendaftaran_${bersihkanNamaFile(row.nama_lengkap)}_${bersihkanNamaFile(row.kelas)}`,
    fields: {
      NAMA: row.nama_lengkap || '',
      KELAS: row.kelas || '',
      EKSKUL_1: e1,
      EKSKUL_2: e2,
      ALASAN: row.alasan || '-',
      TANGGAL: tgl,
      NAMA_ORTU: row.nama_ortu || ''
    },
    signatures: {
      TTD_ORTU: row.ttd_ortu || '',
      TTD_SANTRI: row.ttd_santri || ''
    }
  });

  if (res?.fallback) {
    cetakFallbackPublik('FORM PENDAFTARAN PROGRAM EKSTRAKURIKULER', 'AIS-FRM-DPA.03.03', `
      <p>Nama Lengkap : <strong>${escapeHtml(row.nama_lengkap)}</strong><br/>Kelas : ${escapeHtml(row.kelas)}</p>
      <p><strong>Ekstrakurikuler yang diikuti:</strong><br/>1. ${escapeHtml(e1)}<br/>2. ${escapeHtml(e2)}</p>
      <p><strong>Alasan:</strong><br/>${escapeHtml(row.alasan || '-')}</p>
      <table class="ttd">
        <tr><td>Bogor, ${escapeHtml(tgl)}<br/>Menyetujui, Orangtua/Wali Murid</td><td><br/>Siswa</td></tr>
        <tr><td>${row.ttd_ortu ? `<img src="${row.ttd_ortu}"/>` : ''}</td><td>${row.ttd_santri ? `<img src="${row.ttd_santri}"/>` : ''}</td></tr>
        <tr><td><u>${escapeHtml(row.nama_ortu || '')}</u></td><td><u>${escapeHtml(row.nama_lengkap || '')}</u></td></tr>
      </table>
    `);
  }
}

// ============================================================
// 4. AIS-FRM-DPA.03.04 — ABSENSI EKSTRAKURIKULER
// ============================================================
function buatKodeParafPeserta(jurnal, peserta, no) {
  const status = peserta?.status || '';
  if (status !== 'Hadir') {
    const labelMap = { Sakit: '[S] Sakit', Izin: '[I] Izin', Alpa: '[A] Alpa' };
    return `${no}. ${labelMap[status] || status || '-'}`;
  }

  // Kode generik deterministik (konsisten saat dicetak ulang)
  const seed = `${jurnal?.id || ''}|${jurnal?.tanggal || ''}|${peserta?.siswa?.nama_siswa || no}|H`;
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const kode = (hash >>> 0).toString(36).toUpperCase().slice(-4).padStart(4, '0');
  return `${no}. ✓ H-${kode}`;
}

export async function cetakForm0304(jurnal, presensiList = []) {
  const tglJam = `${formatTanggalSingkatID(jurnal.tanggal)}${jurnal.jam_pelaksanaan ? ' / ' + jurnal.jam_pelaksanaan : ''}`;
  const tableRows = presensiList.map((p, idx) => {
    const no = idx + 1;
    const isOdd = no % 2 === 1;
    const isiTtd = buatKodeParafPeserta(jurnal, p, no);
    return [
      String(no),
      tglJam,
      p.siswa?.nama_siswa || '-',
      p.siswa?.kelas || '-',
      isOdd ? isiTtd : '',
      !isOdd ? isiTtd : ''
    ];
  });

  await kirimFormKeDrive({
    kodeForm: '03.04',
    namaFile: `Absensi_${bersihkanNamaFile(jurnal.ekskul?.nama_ekskul || 'Ekskul')}_${jurnal.tanggal || getTodayISO()}`,
    tableHint: 'Nama Peserta',
    startRowIndex: 1,
    fields: {
      SEMESTER_TAHUN: `${jurnal.semester || 'Ganjil'} / ${jurnal.tahun_pelajaran || '2026/2027'}`,
      EKSKUL: jurnal.ekskul?.nama_ekskul || '-',
      PESANTREN: jurnal.pesantren || 'Putra'
    },
    tableRows
  });
}
// ============================================================
// 5. AIS-FRM-DPA.03.06 — JURNAL KEGIATAN EKSTRAKURIKULER
// ============================================================
export async function cetakForm0306(jurnalList = [], meta = {}) {
  const first = jurnalList[0] || {};
  const lastWithTtd = [...jurnalList].reverse().find((j) => j.ttd_data);
  const namaPembina = meta.namaPembina || first.pelatih?.nama_lengkap || '';
  const namaEkskul = (meta.namaEkskul && meta.namaEkskul !== 'Semua Cabang Ekskul')
    ? meta.namaEkskul
    : (first.ekskul?.nama_ekskul || 'Ekskul');

  const tableRows = jurnalList.map((j, i) => {
    const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
    (j.presensi_siswa || []).forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
    const total = c.Hadir + c.Sakit + c.Izin + c.Alpa;
    const persen = total > 0 ? `${Math.round((c.Hadir / total) * 100)}%` : `${j.persentase_hadir ?? 0}%`;

    return [
      String(i + 1),
      formatTanggalID(j.tanggal),
      String(j.pertemuan_ke ?? i + 1),
      j.kompetensi_dasar || '-',
      j.materi || '-',
      j.kegiatan || '-',
      String(c.Sakit),
      String(c.Izin),
      String(c.Alpa),
      persen,
      j.catatan || ''
    ];
  });

  await kirimFormKeDrive({
    kodeForm: '03.06',
    namaFile: `03.06_Jurnal_${bersihkanNamaFile(namaEkskul)}_${getTodayISO()}`,
    tableHint: 'Kompetensi Dasar',
    startRowIndex: 2,
    fields: {
      JENJANG: `${first.jenjang || 'SMA'} (${namaEkskul})`,
      SEMESTER: first.semester || 'Ganjil',
      PEMBINA: namaPembina,
      TAHUN_PELAJARAN: first.tahun_pelajaran || '2026/2027',
      TANGGAL: formatTanggalSingkatID(getTodayISO())
    },
    tableRows,
    signatures: {
      TTD_PEMBINA: lastWithTtd?.ttd_data || ''
    }
  });
}

// ============================================================
// 6. AIS-FRM-DPA.03.07 — FORM PROGRAM PERLOMBAAN SANTRI
// ============================================================
export async function cetakForm0307(list = [], periode = '2026/2027') {
  const tableRows = list.map((item, idx) => {
    const bulanSet = new Set(item.bulan_pelaksanaan || []);
    const bulanCells = Array.from({ length: 12 }, (_, m) => (bulanSet.has(m + 1) ? '✓' : ''));
    return [
      String(idx + 1),
      item.nama_event || '-',
      item.penyelenggara || '-',
      ...bulanCells
    ];
  });

  await kirimFormKeDrive({
    kodeForm: '03.07',
    namaFile: `03.07_Program_Perlombaan_${bersihkanNamaFile(periode)}`,
    tableHint: 'Bulan Pelaksanaan',
    startRowIndex: 2,
    fields: {
      PERIODE: periode
    },
    tableRows
  });
}

// ============================================================
// 7. AIS-FRM-DPA.03.08 — DAFTAR PRESTASI SANTRI/WATI
// ============================================================
export async function cetakForm0308(list = [], periode = '2026/2027') {
  const tableRows = list.map((item, idx) => [
    String(idx + 1),
    item.nama_event || '-',
    item.penyelenggara || '-',
    `${item.nama_santri || '-'}${item.kelas ? ` (${item.kelas})` : ''}`,
    item.prestasi_dicapai || '-',
    formatTanggalSingkatID(item.tanggal_event)
  ]);

  await kirimFormKeDrive({
    kodeForm: '03.08',
    namaFile: `03.08_Daftar_Prestasi_${bersihkanNamaFile(periode)}`,
    tableHint: 'Prestasi',
    startRowIndex: 1,
    fields: {
      PERIODE: periode
    },
    tableRows
  });
}
