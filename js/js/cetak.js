import {
  supabase, GAS_UPLOAD_URL, showToast, escapeHtml,
  formatTanggalID, formatTanggalSingkatID, getTodayISO
} from './config.js';

const LABEL_DOKUMEN = {
  '03.01': 'Angket Minat Ekstrakurikuler',
  '03.02': 'Jadwal Kegiatan Ekstrakurikuler',
  '03.03': 'Pendaftaran Ekstrakurikuler',
  '03.04': 'Absensi Ekstrakurikuler',
  '03.06': 'Jurnal Kegiatan Ekstrakurikuler',
  '03.07': 'Program Perlombaan Santri',
  '03.08': 'Daftar Prestasi Santri'
};

async function kirimFormKeDrive({ kodeForm, namaFile, tableHint = '', startRowIndex = 1, fields = {}, tableRows = [], signatures = {} }) {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    alert('Silakan login sebagai Admin untuk mencetak dokumen.');
    return null;
  }

  const label = LABEL_DOKUMEN[kodeForm] || 'Dokumen Ekstrakurikuler';

  const win = window.open('', '_blank');
  if (win) {
    win.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Memproses ${escapeHtml(label)}...</title>
      <style>
        body { font-family: system-ui, sans-serif; display: grid; place-items: center; min-height: 100vh; margin: 0; background: #f1f5f9; color: #0f172a; }
        .box { background: #fff; padding: 28px 34px; border-radius: 16px; box-shadow: 0 10px 30px rgba(15,23,42,.08); text-align: center; max-width: 420px; }
        .spin { width: 38px; height: 38px; border: 4px solid #ccfbf1; border-top-color: #0d9488; border-radius: 50%; margin: 0 auto 14px; animation: s .9s linear infinite; }
        @keyframes s { to { transform: rotate(360deg); } }
        p { color: #64748b; font-size: 14px; margin: 6px 0 0; }
      </style></head><body>
      <div class="box">
        <div class="spin"></div>
        <strong>Menyusun ${escapeHtml(label)}</strong>
        <p>Menyiapkan dokumen &amp; menyimpan PDF ke Google Drive...</p>
      </div></body></html>`);
  }

  showToast(`Menyimpan ${label} ke Google Drive...`);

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

    showToast(`PDF ${label} berhasil disimpan di Google Drive!`);
    if (win) {
      win.location.href = result.pdfUrl;
    } else {
      window.open(result.pdfUrl, '_blank');
    }
    return result;
  } catch (err) {
    if (win) win.close();
    alert(`Gagal membuat PDF ${label}:\n${err.message}`);
    return null;
  }
}

function bersihkanNamaFile(str = '') {
  return String(str).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
}

export async function cetakForm0301(row) {
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  await kirimFormKeDrive({
    kodeForm: '03.01',
    namaFile: `AngketMinat_${bersihkanNamaFile(row.nama_lengkap)}_${bersihkanNamaFile(row.kelas)}`,
    fields: {
      NAMA: row.nama_lengkap || '',
      KELAS: row.kelas || '',
      NIS: row.nis || '-',
      TAHUN_AJARAN: row.tahun_ajaran || '2026/2027',
      PILIHAN_1: row.ekskul1?.nama_ekskul || '',
      PILIHAN_2: row.ekskul2?.nama_ekskul || '',
      PILIHAN_3: row.ekskul3?.nama_ekskul || '',
      TANGGAL: tgl,
      NAMA_ORTU: row.nama_ortu || ''
    },
    signatures: {
      TTD_ORTU: row.ttd_ortu || '',
      TTD_SANTRI: row.ttd_santri || ''
    }
  });
}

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
    namaFile: `Jadwal_Ekskul_${bersihkanNamaFile(meta.pesantren || 'Semua')}_${bersihkanNamaFile(meta.tahun || '2026_2027')}`,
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

export async function cetakForm0303(row) {
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  await kirimFormKeDrive({
    kodeForm: '03.03',
    namaFile: `Pendaftaran_${bersihkanNamaFile(row.nama_lengkap)}_${bersihkanNamaFile(row.kelas)}`,
    fields: {
      NAMA: row.nama_lengkap || '',
      KELAS: row.kelas || '',
      EKSKUL_1: row.ekskul1?.nama_ekskul || '-',
      EKSKUL_2: row.ekskul2?.nama_ekskul || '-',
      ALASAN: row.alasan || '-',
      TANGGAL: tgl,
      NAMA_ORTU: row.nama_ortu || ''
    },
    signatures: {
      TTD_ORTU: row.ttd_ortu || '',
      TTD_SANTRI: row.ttd_santri || ''
    }
  });
}

export async function cetakForm0304(jurnal, presensiList = []) {
  const tglJam = `${formatTanggalSingkatID(jurnal.tanggal)}${jurnal.jam_pelaksanaan ? ' / ' + jurnal.jam_pelaksanaan : ''}`;
  const tableRows = presensiList.map((p, idx) => {
    const no = idx + 1;
    const isOdd = no % 2 === 1;
    return [
      String(no),
      tglJam,
      p.siswa?.nama_siswa || '-',
      p.siswa?.kelas || '-',
      isOdd ? `${no}. ${p.status}` : '',
      !isOdd ? `${no}. ${p.status}` : ''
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
    namaFile: `Jurnal_${bersihkanNamaFile(namaEkskul)}_${getTodayISO()}`,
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
    namaFile: `Program_Perlombaan_${bersihkanNamaFile(periode)}`,
    tableHint: 'Bulan Pelaksanaan',
    startRowIndex: 2,
    fields: {
      PERIODE: periode
    },
    tableRows
  });
}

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
    namaFile: `Daftar_Prestasi_${bersihkanNamaFile(periode)}`,
    tableHint: 'Prestasi',
    startRowIndex: 1,
    fields: {
      PERIODE: periode
    },
    tableRows
  });
}
