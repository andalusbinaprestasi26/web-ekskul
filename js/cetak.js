import { supabase, escapeHtml, formatTanggalID, formatTanggalSingkatID, getTodayISO } from './config.js';

// Cache daftar cabang ekskul aktif untuk checklist Form AIS-FRM-DPA.03.03
let cachedDaftarEkskul = [];
(async () => {
  try {
    const { data } = await supabase
      .from('ekskul')
      .select('id, nama_ekskul')
      .eq('aktif', true)
      .order('nama_ekskul');
    if (data) cachedDaftarEkskul = data;
  } catch {
    // Abaikan jika gagal preload
  }
})();

function renderKopResmi(judulDokumen, kodeForm, halaman = '1 dari 1') {
  const logoUrl = `${window.location.origin}/logo.png`;
  return `
    <table class="kop-table">
      <tr>
        <td class="kop-logo-cell">
          <img src="${logoUrl}" alt="Logo" class="kop-logo" onerror="this.style.display='none'" />
        </td>
        <td colspan="3" class="kop-title-cell">
          <div class="kop-org">PESANTREN ISLAM INTERNASIONAL AL-ANDALUS</div>
          <div class="kop-sub">Dokumen Informasi &ndash; Form (FRM)</div>
          <div class="kop-doc">${escapeHtml(judulDokumen)}</div>
        </td>
      </tr>
      <tr>
        <td class="kop-meta">Kode : ${escapeHtml(kodeForm)}</td>
        <td class="kop-meta">Terbit/Revisi : A/0</td>
        <td class="kop-meta">Tanggal Terbit : 01 Juli 2024</td>
        <td class="kop-meta">Halaman : ${escapeHtml(halaman)}</td>
      </tr>
    </table>
  `;
}

function bukaJendelaCetak(judulDokumen, kodeForm, bodyHtml, landscape = false) {
  const orientation = landscape ? 'A4 landscape' : 'A4 portrait';
  const win = window.open('', '_blank', 'width=1050,height=780');
  if (!win) {
    alert('Pop-up diblokir browser. Izinkan pop-up pada browser untuk mencetak formulir.');
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(kodeForm)} - ${escapeHtml(judulDokumen)}</title>
  <style>
    @page { size: ${orientation}; margin: 10mm 12mm; }
    * { box-sizing: border-box; font-family: "Times New Roman", Times, serif; color: #000; }
    body { margin: 0; padding: 14px; background: #fff; font-size: 11pt; line-height: 1.35; }

    .toolbar-print {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      margin-bottom: 14px; padding: 10px 14px; background: #f8fafc;
      border: 1px solid #cbd5e1; border-radius: 8px;
      font-family: Arial, sans-serif; font-size: 12px;
    }
    .toolbar-print .actions { display: flex; gap: 8px; }
    .toolbar-print button {
      padding: 7px 14px; border: none; border-radius: 6px;
      background: #0d9488; color: #fff; font-weight: 700; cursor: pointer;
      font-family: Arial, sans-serif;
    }
    .toolbar-print button.btn-close { background: #64748b; }
    @media print {
      .toolbar-print { display: none !important; }
      body { padding: 0; }
    }

    /* KOP RESMI AIS-FRM-DPA */
    .kop-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .kop-table td { border: 1px solid #000; padding: 4px 7px; vertical-align: middle; }
    .kop-logo-cell { width: 18%; text-align: center; height: 62px; }
    .kop-logo { max-height: 54px; max-width: 100%; object-fit: contain; display: inline-block; }
    .kop-title-cell { text-align: center; }
    .kop-org { font-size: 11.5pt; font-weight: 700; letter-spacing: 0.2px; }
    .kop-sub { font-size: 10pt; margin: 1px 0; }
    .kop-doc { font-size: 12pt; font-weight: 700; text-transform: uppercase; margin-top: 2px; }
    .kop-meta { font-size: 9.5pt; text-align: left; width: 25%; white-space: nowrap; }

    /* INFO HEADER */
    .info-bar {
      width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 10.5pt;
    }
    .info-bar td { padding: 2px 6px 2px 0; vertical-align: top; }

    /* TABEL DATA RESMI */
    .form-table { width: 100%; border-collapse: collapse; font-size: 9.8pt; }
    .form-table th, .form-table td {
      border: 1px solid #000; padding: 4px 6px; vertical-align: middle;
    }
    .form-table th { font-weight: 700; text-align: center; background: #fff; }
    .center { text-align: center; }
    .row-std td { height: 22px; }
    .row-jurnal td { height: 38px; vertical-align: top; }

    /* ZIG-ZAG TANDA TANGAN (FORM 03.04) */
    .ttd-zig { width: 12%; font-size: 9pt; white-space: nowrap; }

    /* FORM SURAT & GARIS TITIK-TITIK (FORM 03.01 & 03.03) */
    .field-table { width: 100%; border-collapse: collapse; margin: 6px 0 12px; font-size: 11pt; }
    .field-table td { padding: 4px 4px; vertical-align: bottom; }
    .dot-line { border-bottom: 1px dotted #000; min-height: 22px; padding: 2px 4px; }
    .dotted-choice {
      border-bottom: 1px dotted #000; height: 26px; line-height: 26px;
      margin: 4px 0; padding-left: 6px; font-weight: 700;
    }
    .pilihan-grid { width: 100%; border-collapse: collapse; margin: 6px 0 14px; }
    .pilihan-grid td { border: 1px solid #000; padding: 5px 8px; width: 50%; font-size: 10.5pt; }
    .alasan-lines {
      margin: 6px 0 18px;
      line-height: 26px;
      min-height: 130px;
      background-image: repeating-linear-gradient(
        to bottom,
        transparent 0px,
        transparent 25px,
        #000 25px,
        #000 26px
      );
      padding: 0 4px;
      white-space: pre-wrap;
    }

    /* BLOK TANDA TANGAN */
    .ttd-table { width: 100%; border-collapse: collapse; margin-top: 22px; page-break-inside: avoid; }
    .ttd-table td { width: 50%; text-align: center; vertical-align: top; padding: 2px 16px; font-size: 10.5pt; }
    .ttd-area { height: 68px; display: flex; align-items: center; justify-content: center; }
    .ttd-area img { max-height: 62px; max-width: 180px; object-fit: contain; }
    .ttd-name { font-weight: 700; border-bottom: 1px dotted #000; display: inline-block; min-width: 180px; padding: 0 6px; }
    .ttd-sub { font-size: 9.5pt; margin-top: 2px; }
  </style>
</head>
<body>
  <div class="toolbar-print">
    <span><strong>${escapeHtml(kodeForm)}</strong> &mdash; Pratinjau cetak sesuai format dokumen resmi</span>
    <div class="actions">
      <button onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
      <button class="btn-close" onclick="window.close()">Tutup</button>
    </div>
  </div>

  ${renderKopResmi(judulDokumen, kodeForm)}
  ${bodyHtml}
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

// ============================================================
// 1. AIS-FRM-DPA.03.01 — FORM ANGKET MINAT EKSTRAKURIKULER
// ============================================================
export function cetakForm0301(row) {
  const pilihan1 = row.ekskul1?.nama_ekskul || '';
  const pilihan2 = row.ekskul2?.nama_ekskul || '';
  const pilihan3 = row.ekskul3?.nama_ekskul || '';
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  const ta = row.tahun_ajaran || '20…/20…';

  const body = `
    <p style="margin: 14px 0 8px;">Saya yang bertanda tangan dibawah ini:</p>
    <table class="field-table">
      <tr>
        <td style="width:130px;">Nama lengkap</td>
        <td style="width:14px;">:</td>
        <td class="dot-line">${escapeHtml(row.nama_lengkap || '')}</td>
      </tr>
      <tr>
        <td>Kelas</td>
        <td>:</td>
        <td class="dot-line">${escapeHtml(row.kelas || '')}</td>
      </tr>
      <tr>
        <td>NIS</td>
        <td>:</td>
        <td class="dot-line">${escapeHtml(row.nis || '')}</td>
      </tr>
    </table>

    <p style="margin: 14px 0 10px; text-align: justify;">
      Dengan sungguh &ndash; sungguh dan penuh tanggung jawab menyatakan bahwa selama tahun ajaran
      <strong>${escapeHtml(ta)}</strong> saya akan mengikuti kegiatan ekstrakurikuler pilihan:
    </p>

    <div style="margin: 8px 0 16px;">
      <div class="dotted-choice">${pilihan1 ? '1. ' + escapeHtml(pilihan1) : ''}</div>
      <div class="dotted-choice">${pilihan2 ? '2. ' + escapeHtml(pilihan2) : ''}</div>
      <div class="dotted-choice">${pilihan3 ? '3. ' + escapeHtml(pilihan3) : ''}</div>
    </div>

    <p style="text-align: justify; margin-bottom: 24px;">
      Pernyataan ini saya buat dengan sebenar-benarnya dan tanpa tekanan dari pihak manapun serta diketahui/disetujui orangtua/wali saya.
    </p>

    <table class="ttd-table">
      <tr>
        <td></td>
        <td>Bogor, ${escapeHtml(tgl)}</td>
      </tr>
      <tr>
        <td style="padding-top:8px;">Mengetahui/Menyetujui<br/>Orang Tua/Wali Siswa</td>
        <td style="padding-top:24px;">Santri</td>
      </tr>
      <tr>
        <td class="ttd-area">${row.ttd_ortu ? `<img src="${row.ttd_ortu}" alt="TTD Orang Tua" />` : ''}</td>
        <td class="ttd-area">${row.ttd_santri ? `<img src="${row.ttd_santri}" alt="TTD Santri" />` : ''}</td>
      </tr>
      <tr>
        <td><span class="ttd-name">${escapeHtml(row.nama_ortu || '')}</span></td>
        <td><span class="ttd-name">${escapeHtml(row.nama_lengkap || '')}</span></td>
      </tr>
    </table>
  `;

  bukaJendelaCetak('FORM ANGKET MINAT EKSTRAKURIKULER', 'AIS-FRM-DPA.03.01', body, false);
}

// ============================================================
// 2. AIS-FRM-DPA.03.02 — JADWAL KEGIATAN EKSTRAKURIKULER
// ============================================================
export function cetakForm0302(list = [], meta = {}) {
  const totalRows = Math.max(20, list.length);
  const rowsHtml = [];

  for (let i = 0; i < totalRows; i++) {
    const e = list[i];
    if (e) {
      rowsHtml.push(`
        <tr class="row-std">
          <td class="center">${i + 1}</td>
          <td>${escapeHtml(e.hari_latihan || '')}</td>
          <td>${escapeHtml(e.program_eskul || '')}</td>
          <td>${escapeHtml(e.nama_ekskul || '')}</td>
          <td class="center">${escapeHtml(e.target_kelas || '')}</td>
          <td>${escapeHtml(e.nama_pelatih_gabung || '')}</td>
          <td>${escapeHtml(e.lokasi || '')}</td>
          <td class="center">${escapeHtml(e.jam_latihan || '')}</td>
        </tr>
      `);
    } else {
      rowsHtml.push(`
        <tr class="row-std">
          <td class="center"></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
        </tr>
      `);
    }
  }

  const body = `
    <table class="info-bar">
      <tr>
        <td style="width:36%;"><strong>Pesantren :</strong> ${escapeHtml(meta.pesantren || '')}</td>
        <td style="width:32%;"><strong>Semester :</strong> ${escapeHtml(meta.semester || '')}</td>
        <td style="width:32%;"><strong>Tahun :</strong> ${escapeHtml(meta.tahun || '')}</td>
      </tr>
    </table>

    <table class="form-table">
      <thead>
        <tr>
          <th style="width:34px;">No</th>
          <th style="width:85px;">Hari</th>
          <th style="width:115px;">Program Eskul</th>
          <th>Kegiatan Ekstrakurikuler</th>
          <th style="width:80px;">Kelas</th>
          <th style="width:150px;">Nama Pelatih</th>
          <th style="width:125px;">Tempat</th>
          <th style="width:105px;">Waktu</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join('')}</tbody>
    </table>
  `;

  bukaJendelaCetak('JADWAL KEGIATAN EKSTRAKURIKULER', 'AIS-FRM-DPA.03.02', body, true);
}

// ============================================================
// 3. AIS-FRM-DPA.03.03 — FORM PENDAFTARAN PROGRAM EKSTRAKURIKULER
// ============================================================
export function cetakForm0303(row, ekskulList = null) {
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  const daftar = (ekskulList && ekskulList.length > 0) ? ekskulList : cachedDaftarEkskul;
  const chosenIds = new Set([row.ekskul_1_id, row.ekskul_2_id].filter(Boolean));
  const chosenNames = new Set([row.ekskul1?.nama_ekskul, row.ekskul2?.nama_ekskul].filter(Boolean));

  const pilihanRows = [];
  const half = Math.max(2, Math.ceil(daftar.length / 2));
  for (let i = 0; i < half; i++) {
    const left = daftar[i];
    const right = daftar[i + half];
    const renderItem = (item) => {
      if (!item) return '&nbsp;';
      const checked = chosenIds.has(item.id) || chosenNames.has(item.nama_ekskul);
      return `${checked ? '&#9745;' : '&#9744;'} ${escapeHtml(item.nama_ekskul)}`;
    };
    pilihanRows.push(`<tr><td>${renderItem(left)}</td><td>${renderItem(right)}</td></tr>`);
  }

  const body = `
    <table class="field-table">
      <tr>
        <td style="width:140px;">Nama Lengkap</td>
        <td style="width:14px;">:</td>
        <td class="dot-line">${escapeHtml(row.nama_lengkap || '')}</td>
      </tr>
      <tr>
        <td>Kelas</td>
        <td>:</td>
        <td class="dot-line">${escapeHtml(row.kelas || '')}</td>
      </tr>
    </table>

    <div style="margin-top:10px; font-weight:700;">Pilihan Ekstrakurikuler:</div>
    <table class="pilihan-grid">
      <tbody>${pilihanRows.join('')}</tbody>
    </table>

    <div style="margin-top:10px; font-weight:700;">Ekstrakurikuler yang diikuti :</div>
    <table class="field-table" style="margin-left:18px; width:calc(100% - 18px);">
      <tr>
        <td style="width:145px;">Ekstrakurikuler 1</td>
        <td style="width:14px;">:</td>
        <td class="dot-line">${escapeHtml(row.ekskul1?.nama_ekskul || '')}</td>
      </tr>
      <tr>
        <td>Ekstrakurikuler 2</td>
        <td>:</td>
        <td class="dot-line">${escapeHtml(row.ekskul2?.nama_ekskul || '')}</td>
      </tr>
    </table>

    <div style="margin-top:12px; font-weight:700;">Alasan mengikuti ekstrakurikuler :</div>
    <div class="alasan-lines">${escapeHtml(row.alasan || '')}</div>

    <div style="margin-top:18px; padding-left:24px;">Bogor, ${escapeHtml(tgl)}</div>
    <table class="ttd-table" style="margin-top:6px;">
      <tr>
        <td>Menyetujui,<br/>Orangtua/Wali Murid</td>
        <td><br/>Siswa</td>
      </tr>
      <tr>
        <td class="ttd-area">${row.ttd_ortu ? `<img src="${row.ttd_ortu}" alt="TTD Ortu" />` : ''}</td>
        <td class="ttd-area">${row.ttd_santri ? `<img src="${row.ttd_santri}" alt="TTD Siswa" />` : ''}</td>
      </tr>
      <tr>
        <td>
          <span class="ttd-name">${escapeHtml(row.nama_ortu || '')}</span>
          <div class="ttd-sub">(ttd, nama lengkap)</div>
        </td>
        <td>
          <span class="ttd-name">${escapeHtml(row.nama_lengkap || '')}</span>
          <div class="ttd-sub">(ttd, nama lengkap)</div>
        </td>
      </tr>
    </table>
  `;

  bukaJendelaCetak('FORM PENDAFTARAN PROGRAM EKSTRAKURIKULER', 'AIS-FRM-DPA.03.03', body, false);
}

// ============================================================
// 4. AIS-FRM-DPA.03.04 — ABSENSI EKSTRAKURIKULER
// ============================================================
export function cetakForm0304(jurnal, presensiList = []) {
  const tglJam = `${formatTanggalSingkatID(jurnal.tanggal)}${jurnal.jam_pelaksanaan ? ' / ' + jurnal.jam_pelaksanaan : ''}`;
  const totalRows = Math.max(24, presensiList.length);
  const rowsHtml = [];

  for (let i = 0; i < totalRows; i++) {
    const p = presensiList[i];
    const no = i + 1;
    const isOdd = no % 2 === 1;
    const statusTeks = p ? escapeHtml(p.status) : '';

    const ttdKiri = isOdd ? `${no}. ${statusTeks}` : '';
    const ttdKanan = !isOdd ? `${no}. ${statusTeks}` : '';

    rowsHtml.push(`
      <tr class="row-std">
        <td class="center">${p ? no : ''}</td>
        <td class="center">${p ? escapeHtml(tglJam) : ''}</td>
        <td>${p ? escapeHtml(p.siswa?.nama_siswa || '') : ''}</td>
        <td class="center">${p ? escapeHtml(p.siswa?.kelas || '') : ''}</td>
        <td class="ttd-zig">${ttdKiri}</td>
        <td class="ttd-zig">${ttdKanan}</td>
      </tr>
    `);
  }

  const body = `
    <table class="info-bar">
      <tr>
        <td style="width:32%;"><strong>Semester/Tahun :</strong> ${escapeHtml(jurnal.semester || 'Ganjil')}/${escapeHtml(jurnal.tahun_pelajaran || '2026/2027')}</td>
        <td style="width:42%;"><strong>Kegiatan Ekstrakurikuler :</strong> ${escapeHtml(jurnal.ekskul?.nama_ekskul || '')}</td>
        <td style="width:26%;"><strong>Pesantren :</strong> ${escapeHtml(jurnal.pesantren || 'Putra')}</td>
      </tr>
    </table>

    <table class="form-table">
      <thead>
        <tr>
          <th style="width:34px;">No</th>
          <th style="width:140px;">Tanggal/Jam</th>
          <th>Nama Peserta</th>
          <th style="width:78px;">Kelas</th>
          <th colspan="2" style="width:185px;">Tanda Tangan</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join('')}</tbody>
    </table>
  `;

  bukaJendelaCetak('ABSENSI EKSTRAKURIKULER', 'AIS-FRM-DPA.03.04', body, false);
}

// ============================================================
// 5. AIS-FRM-DPA.03.06 — JURNAL KEGIATAN EKSTRAKURIKULER
// ============================================================
export function cetakForm0306(jurnalList = [], meta = {}) {
  const first = jurnalList[0] || {};
  const lastWithTtd = [...jurnalList].reverse().find((j) => j.ttd_data);
  const totalRows = Math.max(10, jurnalList.length);
  const rowsHtml = [];

  for (let i = 0; i < totalRows; i++) {
    const j = jurnalList[i];
    if (j) {
      const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
      (j.presensi_siswa || []).forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
      const total = c.Hadir + c.Sakit + c.Izin + c.Alpa;
      const persen = total > 0 ? `${Math.round((c.Hadir / total) * 100)}%` : `${j.persentase_hadir ?? 0}%`;

      rowsHtml.push(`
        <tr class="row-jurnal">
          <td class="center">${i + 1}</td>
          <td>${escapeHtml(formatTanggalID(j.tanggal))}</td>
          <td class="center">${escapeHtml(j.pertemuan_ke ?? i + 1)}</td>
          <td>${escapeHtml(j.kompetensi_dasar || '')}</td>
          <td>${escapeHtml(j.materi || '')}</td>
          <td>${escapeHtml(j.kegiatan || '')}</td>
          <td class="center">${c.Sakit}</td>
          <td class="center">${c.Izin}</td>
          <td class="center">${c.Alpa}</td>
          <td class="center">${persen}</td>
          <td>${escapeHtml(j.catatan || '')}</td>
        </tr>
      `);
    } else {
      rowsHtml.push(`
        <tr class="row-jurnal">
          <td class="center">${i + 1}</td>
          <td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td>
        </tr>
      `);
    }
  }

  const namaPembina = meta.namaPembina || first.pelatih?.nama_lengkap || '';
  const namaEkskul = (meta.namaEkskul && meta.namaEkskul !== 'Semua Cabang Ekskul')
    ? ` (${meta.namaEkskul})`
    : (first.ekskul?.nama_ekskul ? ` (${first.ekskul.nama_ekskul})` : '');

  const body = `
    <table class="info-bar">
      <tr>
        <td style="width:50%;"><strong>Jenjang :</strong> ${escapeHtml(first.jenjang || 'SMA')}${escapeHtml(namaEkskul)}</td>
        <td style="width:50%;"><strong>Nama Pembina :</strong> ${escapeHtml(namaPembina)}</td>
      </tr>
      <tr>
        <td><strong>Semester :</strong> ${escapeHtml(first.semester || 'Ganjil')}</td>
        <td><strong>Tahun Pelajaran :</strong> ${escapeHtml(first.tahun_pelajaran || '2026/2027')}</td>
      </tr>
    </table>

    <table class="form-table">
      <thead>
        <tr>
          <th rowspan="2" style="width:28px;">No.</th>
          <th rowspan="2" style="width:110px;">Hari / Tanggal</th>
          <th rowspan="2" style="width:56px;">Pertemuan ke-</th>
          <th rowspan="2" style="width:130px;">Kompetensi Dasar</th>
          <th rowspan="2" style="width:130px;">Materi</th>
          <th rowspan="2">Kegiatan</th>
          <th colspan="3">Absensi Siswa</th>
          <th rowspan="2" style="width:72px;">Prosentase Kehadiran Siswa</th>
          <th rowspan="2" style="width:105px;">Keterangan</th>
        </tr>
        <tr>
          <th style="width:26px;">S</th>
          <th style="width:26px;">I</th>
          <th style="width:26px;">A</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join('')}</tbody>
    </table>

    <table class="ttd-table">
      <tr>
        <td>Mengetahui:<br/>Kasi Bina Prestasi</td>
        <td>Bogor, ${escapeHtml(formatTanggalSingkatID(getTodayISO()))}<br/>Pembina Ekskul</td>
      </tr>
      <tr>
        <td class="ttd-area"></td>
        <td class="ttd-area">${lastWithTtd?.ttd_data ? `<img src="${lastWithTtd.ttd_data}" alt="TTD Pembina" />` : ''}</td>
      </tr>
      <tr>
        <td><span class="ttd-name">&nbsp;</span></td>
        <td><span class="ttd-name">${escapeHtml(namaPembina)}</span></td>
      </tr>
    </table>
  `;

  bukaJendelaCetak('JURNAL KEGIATAN EKSTRAKURIKULER', 'AIS-FRM-DPA.03.06', body, true);
}

// ============================================================
// 6. AIS-FRM-DPA.03.07 — FORM PROGRAM PERLOMBAAN SANTRI
// ============================================================
export function cetakForm0307(list = [], periode = '2026/2027') {
  const totalRows = Math.max(19, list.length);
  const rowsHtml = [];

  for (let i = 0; i < totalRows; i++) {
    const item = list[i];
    if (item) {
      const bulanSet = new Set(item.bulan_pelaksanaan || []);
      const cells = Array.from({ length: 12 }, (_, m) => {
        const hit = bulanSet.has(m + 1);
        return `<td class="center" style="width:28px;${hit ? 'background:#e2e8f0;font-weight:700;' : ''}">${hit ? '&#10003;' : ''}</td>`;
      }).join('');
      rowsHtml.push(`
        <tr class="row-std">
          <td class="center">${i + 1}</td>
          <td>${escapeHtml(item.nama_event || '')}</td>
          <td>${escapeHtml(item.penyelenggara || '')}</td>
          ${cells}
        </tr>
      `);
    } else {
      const emptyCells = '<td style="width:28px;"></td>'.repeat(12);
      rowsHtml.push(`
        <tr class="row-std">
          <td class="center"></td><td></td><td></td>${emptyCells}
        </tr>
      `);
    }
  }

  const body = `
    <table class="info-bar">
      <tr>
        <td><strong>Periode Tahun :</strong> ${escapeHtml(periode)}</td>
      </tr>
    </table>

    <table class="form-table">
      <thead>
        <tr>
          <th rowspan="2" style="width:34px;">No</th>
          <th rowspan="2">Nama Jenis Perlombaan/Even</th>
          <th rowspan="2" style="width:220px;">Penyelenggara</th>
          <th colspan="12">Bulan Pelaksanaan</th>
        </tr>
        <tr>
          <th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th>
          <th>7</th><th>8</th><th>9</th><th>10</th><th>11</th><th>12</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join('')}</tbody>
    </table>
  `;

  bukaJendelaCetak('PROGRAM PERLOMBAAN SANTRI', 'AIS-FRM-DPA.03.07', body, true);
}

// ============================================================
// 7. AIS-FRM-DPA.03.08 — DAFTAR PRESTASI SANTRI/WATI
// ============================================================
export function cetakForm0308(list = [], periode = '2026/2027') {
  const totalRows = Math.max(24, list.length);
  const rowsHtml = [];

  for (let i = 0; i < totalRows; i++) {
    const item = list[i];
    if (item) {
      rowsHtml.push(`
        <tr class="row-std">
          <td class="center">${i + 1}</td>
          <td>${escapeHtml(item.nama_event || '')}</td>
          <td>${escapeHtml(item.penyelenggara || '')}</td>
          <td>${escapeHtml(item.nama_santri || '')}${item.kelas ? ` (${escapeHtml(item.kelas)})` : ''}</td>
          <td>${escapeHtml(item.prestasi_dicapai || '')}</td>
          <td class="center">${escapeHtml(formatTanggalSingkatID(item.tanggal_event))}</td>
        </tr>
      `);
    } else {
      rowsHtml.push(`
        <tr class="row-std">
          <td class="center"></td><td></td><td></td><td></td><td></td><td></td>
        </tr>
      `);
    }
  }

  const body = `
    <table class="info-bar">
      <tr>
        <td><strong>Periode/Tahun :</strong> ${escapeHtml(periode)}</td>
      </tr>
    </table>

    <table class="form-table">
      <thead>
        <tr>
          <th style="width:32px;">No</th>
          <th>Nama Jenis<br/>Perlombaan/Event</th>
          <th style="width:130px;">Penyelenggara</th>
          <th style="width:140px;">Nama Santri<br/>Berprestasi</th>
          <th style="width:115px;">Prestasi<br/>Dicapai</th>
          <th style="width:88px;">Tanggal<br/>Event</th>
        </tr>
      </thead>
      <tbody>${rowsHtml.join('')}</tbody>
    </table>
  `;

  bukaJendelaCetak('DAFTAR PRESTASI SANTRI/WATI', 'AIS-FRM-DPA.03.08', body, false);
}
