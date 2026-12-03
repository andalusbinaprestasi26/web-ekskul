import { escapeHtml, formatTanggalID, formatTanggalSingkatID, getTodayISO } from './config.js';

function bukaJendelaCetak(judulDokumen, kodeForm, bodyHtml, landscape = false) {
  const orientation = landscape ? 'A4 landscape' : 'A4 portrait';
  const win = window.open('', '_blank', 'width=1050,height=780');
  if (!win) {
    alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak dokumen.');
    return;
  }

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(kodeForm)} - ${escapeHtml(judulDokumen)}</title>
  <style>
    @page { size: ${orientation}; margin: 12mm; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; color: #111; }
    body { margin: 0; padding: 16px; background: #fff; font-size: 11px; line-height: 1.4; }
    .toolbar-print {
      display: flex; justify-content: flex-end; gap: 8px;
      margin-bottom: 14px; padding-bottom: 10px; border-bottom: 1px dashed #cbd5e1;
    }
    .toolbar-print button {
      padding: 8px 16px; border: none; border-radius: 6px;
      background: #0d9488; color: #fff; font-weight: 700; cursor: pointer;
    }
    .toolbar-print button.btn-close { background: #64748b; }
    @media print { .toolbar-print { display: none; } body { padding: 0; } }

    .kop-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    .kop-table td { border: 1px solid #000; padding: 5px 8px; vertical-align: middle; }
    .kop-title-org { font-size: 12px; font-weight: 700; text-align: center; }
    .kop-title-doc { font-size: 14px; font-weight: 800; text-align: center; letter-spacing: 0.4px; margin-top: 2px; }
    .kop-meta { font-size: 10px; text-align: center; }

    .info-grid { width: 100%; margin-bottom: 10px; border-collapse: collapse; }
    .info-grid td { padding: 3px 6px 3px 0; font-size: 11px; vertical-align: top; }

    .data-table { width: 100%; border-collapse: collapse; margin-top: 6px; }
    .data-table th, .data-table td {
      border: 1px solid #000; padding: 5px 6px; font-size: 10.5px; vertical-align: top;
    }
    .data-table th { background: #eef2f6; text-align: center; font-weight: 700; }
    .center { text-align: center; }

    .ttd-grid { width: 100%; margin-top: 26px; border-collapse: collapse; page-break-inside: avoid; }
    .ttd-grid td { width: 50%; text-align: center; vertical-align: top; padding: 4px 12px; }
    .ttd-space { height: 64px; display: flex; align-items: center; justify-content: center; }
    .ttd-space img { max-height: 58px; max-width: 170px; object-fit: contain; }
    .ttd-line { font-weight: 700; text-decoration: underline; }
    .box-alasan { border: 1px solid #000; min-height: 75px; padding: 8px; margin: 6px 0 12px; }
  </style>
</head>
<body>
  <div class="toolbar-print">
    <button onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
    <button class="btn-close" onclick="window.close()">Tutup</button>
  </div>

  <table class="kop-table">
    <tr>
      <td colspan="4">
        <div class="kop-title-org">PESANTREN ISLAM INTERNASIONAL AL-ANDALUS</div>
        <div style="text-align:center; font-size:10.5px;">Dokumen Informasi – Form (FRM)</div>
        <div class="kop-title-doc">${escapeHtml(judulDokumen)}</div>
      </td>
    </tr>
    <tr>
      <td class="kop-meta"><strong>Kode :</strong> ${escapeHtml(kodeForm)}</td>
      <td class="kop-meta"><strong>Terbit/Revisi :</strong> A/0</td>
      <td class="kop-meta"><strong>Tanggal Terbit :</strong> 01 Juli 2024</td>
      <td class="kop-meta"><strong>Halaman :</strong> 1 dari 1</td>
    </tr>
  </table>

  ${bodyHtml}
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
}

// 1. FORM AIS-FRM-DPA.03.01 — ANGKET MINAT EKSTRAKURIKULER
export function cetakForm0301(row) {
  const pilihan = [row.ekskul1?.nama_ekskul, row.ekskul2?.nama_ekskul, row.ekskul3?.nama_ekskul].filter(Boolean);
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  const body = `
    <p style="margin-bottom:10px;">Saya yang bertanda tangan di bawah ini:</p>
    <table class="info-grid">
      <tr><td style="width:140px;">Nama Lengkap</td><td>: <strong>${escapeHtml(row.nama_lengkap)}</strong></td></tr>
      <tr><td>Kelas</td><td>: ${escapeHtml(row.kelas)}</td></tr>
      <tr><td>NIS</td><td>: ${escapeHtml(row.nis || '-')}</td></tr>
    </table>
    <p style="margin:12px 0 8px;">
      Dengan sungguh-sungguh dan penuh tanggung jawab menyatakan bahwa selama tahun ajaran
      <strong>${escapeHtml(row.tahun_ajaran || '2026/2027')}</strong> saya akan mengikuti kegiatan ekstrakurikuler pilihan:
    </p>
    <ol style="margin:0 0 14px 20px; font-size:12px; font-weight:700;">
      ${pilihan.map((p) => `<li style="margin-bottom:4px;">${escapeHtml(p)}</li>`).join('') || '<li>-</li>'}
    </ol>
    <p>Pernyataan ini saya buat dengan sebenar-benarnya dan tanpa tekanan dari pihak manapun serta diketahui/disetujui orangtua/wali saya.</p>
    <table class="ttd-grid">
      <tr>
        <td><br/>Mengetahui/Menyetujui,<br/>Orang Tua/Wali Siswa</td>
        <td>Bogor, ${escapeHtml(tgl)}<br/><br/>Santri</td>
      </tr>
      <tr>
        <td class="ttd-space">${row.ttd_ortu ? `<img src="${row.ttd_ortu}" alt="TTD Ortu" />` : ''}</td>
        <td class="ttd-space">${row.ttd_santri ? `<img src="${row.ttd_santri}" alt="TTD Santri" />` : ''}</td>
      </tr>
      <tr>
        <td class="ttd-line">${escapeHtml(row.nama_ortu || '..............................')}</td>
        <td class="ttd-line">${escapeHtml(row.nama_lengkap)}</td>
      </tr>
    </table>
  `;
  bukaJendelaCetak('FORM ANGKET MINAT EKSTRAKURIKULER', 'AIS-FRM-DPA.03.01', body, false);
}

// 2. FORM AIS-FRM-DPA.03.02 — JADWAL KEGIATAN EKSTRAKURIKULER
export function cetakForm0302(list, meta = {}) {
  const rows = list.map((e, i) => `
    <tr>
      <td class="center">${i + 1}</td>
      <td>${escapeHtml(e.hari_latihan || '-')}</td>
      <td>${escapeHtml(e.program_eskul || '-')}</td>
      <td><strong>${escapeHtml(e.nama_ekskul)}</strong></td>
      <td class="center">${escapeHtml(e.target_kelas || '-')}</td>
      <td>${escapeHtml(e.nama_pelatih_gabung || '-')}</td>
      <td>${escapeHtml(e.lokasi || '-')}</td>
      <td class="center">${escapeHtml(e.jam_latihan || '-')}</td>
    </tr>
  `).join('');

  const body = `
    <table class="info-grid">
      <tr>
        <td><strong>Pesantren :</strong> ${escapeHtml(meta.pesantren || 'Putra / Putri')}</td>
        <td><strong>Semester :</strong> ${escapeHtml(meta.semester || 'Ganjil')}</td>
        <td><strong>Tahun :</strong> ${escapeHtml(meta.tahun || '2026/2027')}</td>
      </tr>
    </table>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:32px;">No</th>
          <th>Hari</th>
          <th>Program Eskul</th>
          <th>Kegiatan Ekstrakurikuler</th>
          <th>Kelas</th>
          <th>Nama Pelatih</th>
          <th>Tempat</th>
          <th>Waktu</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="8" class="center">Belum ada jadwal.</td></tr>'}</tbody>
    </table>
  `;
  bukaJendelaCetak('JADWAL KEGIATAN EKSTRAKURIKULER', 'AIS-FRM-DPA.03.02', body, true);
}

// 3. FORM AIS-FRM-DPA.03.03 — PENDAFTARAN PROGRAM EKSTRAKURIKULER
export function cetakForm0303(row) {
  const tgl = formatTanggalSingkatID(row.created_at || getTodayISO());
  const body = `
    <table class="info-grid">
      <tr><td style="width:180px;">Nama Lengkap</td><td>: <strong>${escapeHtml(row.nama_lengkap)}</strong></td></tr>
      <tr><td>Kelas</td><td>: ${escapeHtml(row.kelas)}</td></tr>
      <tr><td>Tahun Ajaran</td><td>: ${escapeHtml(row.tahun_ajaran || '2026/2027')}</td></tr>
    </table>
    <p style="margin-top:12px; font-weight:700;">Ekstrakurikuler yang diikuti:</p>
    <table class="info-grid" style="margin-left:16px;">
      <tr><td style="width:150px;">Ekstrakurikuler 1</td><td>: <strong>${escapeHtml(row.ekskul1?.nama_ekskul || '-')}</strong></td></tr>
      <tr><td>Ekstrakurikuler 2</td><td>: <strong>${escapeHtml(row.ekskul2?.nama_ekskul || '-')}</strong></td></tr>
    </table>
    <p style="margin-top:12px; font-weight:700;">Alasan mengikuti ekstrakurikuler:</p>
    <div class="box-alasan">${escapeHtml(row.alasan || '-')}</div>
    <table class="ttd-grid">
      <tr>
        <td><br/>Menyetujui,<br/>Orangtua/Wali Murid</td>
        <td>Bogor, ${escapeHtml(tgl)}<br/><br/>Siswa</td>
      </tr>
      <tr>
        <td class="ttd-space">${row.ttd_ortu ? `<img src="${row.ttd_ortu}" alt="TTD Ortu" />` : ''}</td>
        <td class="ttd-space">${row.ttd_santri ? `<img src="${row.ttd_santri}" alt="TTD Santri" />` : ''}</td>
      </tr>
      <tr>
        <td class="ttd-line">${escapeHtml(row.nama_ortu || '..............................')}</td>
        <td class="ttd-line">${escapeHtml(row.nama_lengkap)}</td>
      </tr>
    </table>
  `;
  bukaJendelaCetak('FORM PENDAFTARAN PROGRAM EKSTRAKURIKULER', 'AIS-FRM-DPA.03.03', body, false);
}

// 4. FORM AIS-FRM-DPA.03.04 — ABSENSI EKSTRAKURIKULER
export function cetakForm0304(jurnal, presensiList = []) {
  const tglJam = `${formatTanggalSingkatID(jurnal.tanggal)}${jurnal.jam_pelaksanaan ? ' / ' + jurnal.jam_pelaksanaan : ''}`;
  const rows = presensiList.map((p, idx) => `
    <tr>
      <td class="center">${idx + 1}</td>
      <td class="center">${escapeHtml(tglJam)}</td>
      <td>${escapeHtml(p.siswa?.nama_siswa || '-')}</td>
      <td class="center">${escapeHtml(p.siswa?.kelas || '-')}</td>
      <td class="center"><strong>${escapeHtml(p.status)}</strong></td>
    </tr>
  `).join('');

  const body = `
    <table class="info-grid">
      <tr>
        <td><strong>Semester/Tahun :</strong> ${escapeHtml(jurnal.semester || 'Ganjil')} / ${escapeHtml(jurnal.tahun_pelajaran || '2026/2027')}</td>
        <td><strong>Kegiatan Ekstrakurikuler :</strong> ${escapeHtml(jurnal.ekskul?.nama_ekskul || '-')}</td>
        <td><strong>Pesantren :</strong> ${escapeHtml(jurnal.pesantren || 'Putra')}</td>
      </tr>
    </table>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:35px;">No</th>
          <th style="width:150px;">Tanggal / Jam</th>
          <th>Nama Peserta</th>
          <th style="width:85px;">Kelas</th>
          <th style="width:120px;">Status / Paraf</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="5" class="center">Belum ada daftar peserta.</td></tr>'}</tbody>
    </table>
    <table class="ttd-grid">
      <tr>
        <td>Mengetahui,<br/>Kasi Bina Prestasi</td>
        <td>Bogor, ${escapeHtml(formatTanggalSingkatID(jurnal.tanggal))}<br/>Pembina / Pelatih Ekskul</td>
      </tr>
      <tr>
        <td class="ttd-space"></td>
        <td class="ttd-space">${jurnal.ttd_data ? `<img src="${jurnal.ttd_data}" alt="TTD Pelatih" />` : ''}</td>
      </tr>
      <tr>
        <td class="ttd-line">..............................</td>
        <td class="ttd-line">${escapeHtml(jurnal.pelatih?.nama_lengkap || '..............................')}</td>
      </tr>
    </table>
  `;
  bukaJendelaCetak('ABSENSI EKSTRAKURIKULER', 'AIS-FRM-DPA.03.04', body, false);
}

// 5. FORM AIS-FRM-DPA.03.06 — JURNAL KEGIATAN EKSTRAKURIKULER
export function cetakForm0306(jurnalList = [], meta = {}) {
  const first = jurnalList[0] || {};
  const lastWithTtd = jurnalList.find((j) => j.ttd_data);

  const rows = jurnalList.map((j, i) => {
    const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
    (j.presensi_siswa || []).forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
    const total = c.Hadir + c.Sakit + c.Izin + c.Alpa;
    const persen = total > 0 ? `${Math.round((c.Hadir / total) * 100)}%` : `${j.persentase_hadir ?? 0}%`;

    return `
      <tr>
        <td class="center">${i + 1}</td>
        <td>${escapeHtml(formatTanggalID(j.tanggal))}</td>
        <td class="center">${escapeHtml(j.pertemuan_ke ?? i + 1)}</td>
        <td>${escapeHtml(j.kompetensi_dasar || '-')}</td>
        <td>${escapeHtml(j.materi || '-')}</td>
        <td>${escapeHtml(j.kegiatan || '-')}</td>
        <td class="center">${c.Sakit}</td>
        <td class="center">${c.Izin}</td>
        <td class="center">${c.Alpa}</td>
        <td class="center"><strong>${persen}</strong></td>
        <td>${escapeHtml(j.catatan || j.status_validasi)}</td>
      </tr>
    `;
  }).join('');

  const body = `
    <table class="info-grid">
      <tr>
        <td><strong>Jenjang :</strong> ${escapeHtml(first.jenjang || 'SMA')}</td>
        <td><strong>Nama Pembina :</strong> ${escapeHtml(meta.namaPembina || first.pelatih?.nama_lengkap || 'Semua Pembina')}</td>
      </tr>
      <tr>
        <td><strong>Semester :</strong> ${escapeHtml(first.semester || 'Ganjil')}</td>
        <td><strong>Tahun Pelajaran :</strong> ${escapeHtml(first.tahun_pelajaran || '2026/2027')}</td>
      </tr>
      <tr>
        <td colspan="2"><strong>Cabang Ekstrakurikuler :</strong> ${escapeHtml(meta.namaEkskul || first.ekskul?.nama_ekskul || 'Semua Cabang')}</td>
      </tr>
    </table>
    <table class="data-table">
      <thead>
        <tr>
          <th rowspan="2" style="width:28px;">No</th>
          <th rowspan="2" style="width:115px;">Hari / Tanggal</th>
          <th rowspan="2" style="width:52px;">Pert. ke-</th>
          <th rowspan="2">Kompetensi Dasar</th>
          <th rowspan="2">Materi</th>
          <th rowspan="2">Kegiatan</th>
          <th colspan="3">Absensi Siswa</th>
          <th rowspan="2" style="width:66px;">% Hadir</th>
          <th rowspan="2">Keterangan</th>
        </tr>
        <tr>
          <th style="width:26px;">S</th>
          <th style="width:26px;">I</th>
          <th style="width:26px;">A</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="11" class="center">Tidak ada data jurnal pada filter ini.</td></tr>'}</tbody>
    </table>
    <table class="ttd-grid">
      <tr>
        <td>Mengetahui,<br/>Kasi Bina Prestasi</td>
        <td>Bogor, ${escapeHtml(formatTanggalSingkatID(getTodayISO()))}<br/>Pembina Ekskul</td>
      </tr>
      <tr>
        <td class="ttd-space"></td>
        <td class="ttd-space">${lastWithTtd?.ttd_data ? `<img src="${lastWithTtd.ttd_data}" alt="TTD Pembina" />` : ''}</td>
      </tr>
      <tr>
        <td class="ttd-line">..............................</td>
        <td class="ttd-line">${escapeHtml(meta.namaPembina || first.pelatih?.nama_lengkap || '..............................')}</td>
      </tr>
    </table>
  `;
  bukaJendelaCetak('JURNAL KEGIATAN EKSTRAKURIKULER', 'AIS-FRM-DPA.03.06', body, true);
}

// 6. FORM AIS-FRM-DPA.03.07 — PROGRAM PERLOMBAAN SANTRI
export function cetakForm0307(list = [], periode = '2026/2027') {
  const rows = list.map((item, idx) => {
    const bulanSet = new Set(item.bulan_pelaksanaan || []);
    const cells = Array.from({ length: 12 }, (_, m) => {
      const hit = bulanSet.has(m + 1);
      return `<td class="center" style="${hit ? 'background:#ccfbf1;font-weight:700;' : ''}">${hit ? '✓' : ''}</td>`;
    }).join('');
    return `
      <tr>
        <td class="center">${idx + 1}</td>
        <td><strong>${escapeHtml(item.nama_event)}</strong></td>
        <td>${escapeHtml(item.penyelenggara)}</td>
        ${cells}
      </tr>
    `;
  }).join('');

  const body = `
    <p style="margin-bottom:8px;"><strong>Periode Tahun :</strong> ${escapeHtml(periode)}</p>
    <table class="data-table">
      <thead>
        <tr>
          <th rowspan="2" style="width:32px;">No</th>
          <th rowspan="2">Nama Jenis Perlombaan / Event</th>
          <th rowspan="2">Penyelenggara</th>
          <th colspan="12">Bulan Pelaksanaan</th>
        </tr>
        <tr>
          <th>1</th><th>2</th><th>3</th><th>4</th><th>5</th><th>6</th>
          <th>7</th><th>8</th><th>9</th><th>10</th><th>11</th><th>12</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="15" class="center">Belum ada program perlombaan.</td></tr>'}</tbody>
    </table>
  `;
  bukaJendelaCetak('PROGRAM PERLOMBAAN SANTRI', 'AIS-FRM-DPA.03.07', body, true);
}

// 7. FORM AIS-FRM-DPA.03.08 — DAFTAR PRESTASI SANTRI/WATI
export function cetakForm0308(list = [], periode = '2026/2027') {
  const rows = list.map((item, idx) => `
    <tr>
      <td class="center">${idx + 1}</td>
      <td><strong>${escapeHtml(item.nama_event)}</strong></td>
      <td>${escapeHtml(item.penyelenggara)}</td>
      <td>${escapeHtml(item.nama_santri)}${item.kelas ? ` (${escapeHtml(item.kelas)})` : ''}</td>
      <td><strong>${escapeHtml(item.prestasi_dicapai)}</strong></td>
      <td class="center">${escapeHtml(formatTanggalSingkatID(item.tanggal_event))}</td>
    </tr>
  `).join('');

  const body = `
    <p style="margin-bottom:8px;"><strong>Periode / Tahun :</strong> ${escapeHtml(periode)}</p>
    <table class="data-table">
      <thead>
        <tr>
          <th style="width:32px;">No</th>
          <th>Nama Jenis Perlombaan / Event</th>
          <th>Penyelenggara</th>
          <th>Nama Santri Berprestasi</th>
          <th>Prestasi Dicapai</th>
          <th style="width:110px;">Tanggal Event</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="6" class="center">Belum ada data prestasi.</td></tr>'}</tbody>
    </table>
  `;
  bukaJendelaCetak('DAFTAR PRESTASI SANTRI/WATI', 'AIS-FRM-DPA.03.08', body, true);
}
