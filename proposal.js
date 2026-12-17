import { $, escapeHtml, showToast, getTodayISO } from './config.js';

const STORAGE_SETTINGS_KEY = 'binpres_proposal_settings_v1';
const STORAGE_TARIF_KEY = 'binpres_proposal_tarif_v1';

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const ROMAWI_BULAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

let proposalState = {
  riwayat: [],
  bulan: '',
  profile: null,
  rows: [],
  initialized: false
};

function formatRupiah(angka) {
  return 'Rp ' + Math.round(Number(angka) || 0).toLocaleString('id-ID');
}

function terbilangCore(n) {
  const satuan = ['', 'Satu', 'Dua', 'Tiga', 'Empat', 'Lima', 'Enam', 'Tujuh', 'Delapan', 'Sembilan', 'Sepuluh', 'Sebelas'];
  n = Math.floor(Number(n) || 0);
  if (n < 12) return satuan[n];
  if (n < 20) return `${terbilangCore(n - 10)} Belas`;
  if (n < 100) return `${terbilangCore(Math.floor(n / 10))} Puluh ${terbilangCore(n % 10)}`.trim();
  if (n < 200) return `Seratus ${terbilangCore(n - 100)}`.trim();
  if (n < 1000) return `${terbilangCore(Math.floor(n / 100))} Ratus ${terbilangCore(n % 100)}`.trim();
  if (n < 2000) return `Seribu ${terbilangCore(n - 1000)}`.trim();
  if (n < 1000000) return `${terbilangCore(Math.floor(n / 1000))} Ribu ${terbilangCore(n % 1000)}`.trim();
  if (n < 1000000000) return `${terbilangCore(Math.floor(n / 1000000))} Juta ${terbilangCore(n % 1000000)}`.trim();
  return `${terbilangCore(Math.floor(n / 1000000000))} Miliar ${terbilangCore(n % 1000000000)}`.trim();
}

function terbilangRupiah(angka) {
  const n = Math.round(Number(angka) || 0);
  if (n <= 0) return 'Nol Rupiah';
  return terbilangCore(n).replace(/\s+/g, ' ').trim() + ' Rupiah';
}

function formatPeriodeBulan(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return 'Semua Periode';
  const [y, m] = ym.split('-').map(Number);
  return `${NAMA_BULAN[m - 1] || ''} ${y}`.trim();
}

function formatTanggalPanjangID(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || '-';
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${NAMA_BULAN[m - 1] || ''} ${y}`;
}

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch { /* abaikan jika storage penuh */ }
}

function bangunRekapProposal() {
  const hanyaDisetujui = $('propHanyaDisetujui')?.checked !== false;
  const tarifDefault = Math.max(0, Number($('propTarifDefault')?.value) || 0);
  const savedTarifs = loadJSON(STORAGE_TARIF_KEY, {});

  const map = new Map();
  for (const j of proposalState.riwayat) {
    if (hanyaDisetujui && j.status_validasi !== 'disetujui') continue;
    const namaPelatih = j.pelatih?.nama_lengkap || '-';
    const namaEkskul = j.ekskul?.nama_ekskul || '-';
    const key = `${namaPelatih}__${namaEkskul}`;

    if (!map.has(key)) {
      const tarifTersimpan = savedTarifs[key];
      const tarif = Number.isFinite(Number(tarifTersimpan)) ? Number(tarifTersimpan) : tarifDefault;
      map.set(key, {
        key,
        nama_pelatih: namaPelatih,
        nama_ekskul: namaEkskul,
        jumlah_sesi: 0,
        tarif,
        sesi_list: []
      });
    }
    const row = map.get(key);
    row.jumlah_sesi++;
    row.sesi_list.push({
      tanggal: j.tanggal || '-',
      pertemuan_ke: j.pertemuan_ke ?? 1,
      materi: j.materi || '-',
      status: j.status_validasi || '-'
    });
  }

  proposalState.rows = Array.from(map.values()).sort((a, b) =>
    a.nama_pelatih.localeCompare(b.nama_pelatih, 'id') ||
    a.nama_ekskul.localeCompare(b.nama_ekskul, 'id')
  );
  renderTabelProposal();
}

function hitungTotalProposal() {
  let grandTotal = 0;
  for (const r of proposalState.rows) {
    grandTotal += r.jumlah_sesi * (Number(r.tarif) || 0);
  }
  if ($('propTotalDisplay')) $('propTotalDisplay').textContent = formatRupiah(grandTotal);
  if ($('propTerbilangText')) $('propTerbilangText').textContent = `Terbilang: ${terbilangRupiah(grandTotal)}`;
  return grandTotal;
}

function renderTabelProposal() {
  const tbody = $('propTabelBody');
  if (!tbody) return;

  if (proposalState.rows.length === 0) {
    const pesan = $('propHanyaDisetujui')?.checked
      ? 'Belum ada sesi berstatus "Disetujui" pada periode ini. Validasi jurnal terlebih dahulu atau hapus centang filter.'
      : 'Tidak ada data jurnal pada periode ini.';
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">${pesan}</td></tr>`;
    hitungTotalProposal();
    return;
  }

  tbody.innerHTML = proposalState.rows.map((r, idx) => {
    const subtotal = r.jumlah_sesi * (Number(r.tarif) || 0);
    return `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(r.nama_pelatih)}</strong></td>
        <td>${escapeHtml(r.nama_ekskul)}</td>
        <td style="text-align:center;"><strong>${r.jumlah_sesi}</strong></td>
        <td>
          <input type="number" class="prop-tarif-input" data-idx="${idx}" min="0" step="5000" value="${Number(r.tarif) || 0}" style="width:120px; padding:6px 8px;" />
        </td>
        <td id="propSub_${idx}" style="font-weight:700; white-space:nowrap;">${formatRupiah(subtotal)}</td>
      </tr>
    `;
  }).join('');

  hitungTotalProposal();
}

function simpanPengaturanProposal() {
  const settings = {
    tujuan: $('propTujuan')?.value.trim() || '',
    tarifDefault: Math.max(0, Number($('propTarifDefault')?.value) || 0),
    namaPemohon: $('propNamaPemohon')?.value.trim() || '',
    jabatanPemohon: $('propJabatanPemohon')?.value.trim() || '',
    namaMengetahui: $('propNamaMengetahui')?.value.trim() || '',
    jabatanMengetahui: $('propJabatanMengetahui')?.value.trim() || '',
    namaMenyetujui: $('propNamaMenyetujui')?.value.trim() || '',
    jabatanMenyetujui: $('propJabatanMenyetujui')?.value.trim() || ''
  };
  saveJSON(STORAGE_SETTINGS_KEY, settings);

  const savedTarifs = loadJSON(STORAGE_TARIF_KEY, {});
  for (const r of proposalState.rows) {
    savedTarifs[r.key] = Math.max(0, Number(r.tarif) || 0);
  }
  saveJSON(STORAGE_TARIF_KEY, savedTarifs);
}

function cetakDokumenProposal() {
  if (proposalState.rows.length === 0) {
    return showToast('Belum ada data kehadiran pelatih untuk dicetak.');
  }

  simpanPengaturanProposal();

  const nomorSurat = $('propNomorSurat').value.trim() || '-';
  const tanggalSurat = formatTanggalPanjangID($('propTanggalSurat').value || getTodayISO());
  const tujuan = $('propTujuan').value.trim() || 'Bagian Keuangan Pesantren Islam Internasional Al-Andalus';
  const perihal = $('propPerihal').value.trim() || `Pengajuan Honorarium Pelatih Ekstrakurikuler Bulan ${formatPeriodeBulan(proposalState.bulan)}`;
  const periodeLabel = formatPeriodeBulan(proposalState.bulan);
  const sertakanLampiran = $('propSertakanLampiran')?.checked !== false;

  const namaPemohon = $('propNamaPemohon').value.trim() || '........................................';
  const jabatanPemohon = $('propJabatanPemohon').value.trim() || 'Koordinator Ekstrakurikuler';
  const namaMengetahui = $('propNamaMengetahui').value.trim() || '........................................';
  const jabatanMengetahui = $('propJabatanMengetahui').value.trim() || 'Kasi Bina Prestasi';
  const namaMenyetujui = $('propNamaMenyetujui').value.trim();
  const jabatanMenyetujui = $('propJabatanMenyetujui').value.trim() || 'Bagian Keuangan';

  const totalSesi = proposalState.rows.reduce((a, r) => a + r.jumlah_sesi, 0);
  const grandTotal = hitungTotalProposal();
  const terbilang = terbilangRupiah(grandTotal);
  const logoUrl = `${window.location.origin}/logo.png`;

  const rowsHtml = proposalState.rows.map((r, i) => `
    <tr>
      <td class="tc">${i + 1}</td>
      <td>${escapeHtml(r.nama_pelatih)}</td>
      <td>${escapeHtml(r.nama_ekskul)}</td>
      <td class="tc">${r.jumlah_sesi}</td>
      <td class="tr">${formatRupiah(r.tarif)}</td>
      <td class="tr"><strong>${formatRupiah(r.jumlah_sesi * (Number(r.tarif) || 0))}</strong></td>
    </tr>
  `).join('');

  let lampiranHtml = '';
  if (sertakanLampiran) {
    const semuaSesi = [];
    for (const r of proposalState.rows) {
      const sorted = [...r.sesi_list].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
      for (const s of sorted) {
        semuaSesi.push({
          pelatih: r.nama_pelatih,
          ekskul: r.nama_ekskul,
          tanggal: s.tanggal,
          pertemuan: s.pertemuan_ke,
          materi: s.materi
        });
      }
    }

    const lampRows = semuaSesi.map((s, idx) => `
      <tr>
        <td class="tc">${idx + 1}</td>
        <td class="tc" style="white-space:nowrap;">${escapeHtml(formatTanggalPanjangID(s.tanggal))}</td>
        <td>${escapeHtml(s.pelatih)}</td>
        <td>${escapeHtml(s.ekskul)}</td>
        <td class="tc">${s.pertemuan}</td>
        <td>${escapeHtml(s.materi)}</td>
      </tr>
    `).join('');

    lampiranHtml = `
      <div class="page-break"></div>
      <div class="lampiran-title">LAMPIRAN RINCIAN PERTEMUAN EKSTRAKURIKULER</div>
      <div class="lampiran-sub">Periode: ${escapeHtml(periodeLabel)} &bull; Nomor: ${escapeHtml(nomorSurat)}</div>
      <table class="data-table">
        <thead>
          <tr>
            <th style="width:34px;">No</th>
            <th style="width:125px;">Tanggal</th>
            <th>Nama Pelatih</th>
            <th>Ekstrakurikuler</th>
            <th style="width:45px;">Pert.</th>
            <th>Materi Latihan</th>
          </tr>
        </thead>
        <tbody>${lampRows}</tbody>
      </table>
    `;
  }

  const blokMenyetujuiHtml = namaMenyetujui ? `
    <div class="ttd-center">
      <div>Menyetujui,</div>
      <div>${escapeHtml(jabatanMenyetujui)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(namaMenyetujui)}</div>
    </div>
  ` : '';

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Proposal Honor Ekskul - ${escapeHtml(periodeLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 15mm 18mm; }
    * { box-sizing: border-box; }
    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 11pt;
      line-height: 1.45;
      color: #111827;
      margin: 0;
    }
    .no-print {
      background: #0f766e;
      color: #fff;
      padding: 10px 16px;
      font-family: system-ui, sans-serif;
      font-size: 13px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 14px;
      border-radius: 6px;
    }
    .no-print button {
      background: #fff;
      color: #0f766e;
      border: none;
      padding: 6px 14px;
      border-radius: 6px;
      font-weight: 700;
      cursor: pointer;
    }
    @media print { .no-print { display: none !important; } }
    .kop {
      display: flex;
      align-items: center;
      gap: 14px;
      border-bottom: 3px double #111827;
      padding-bottom: 10px;
      margin-bottom: 14px;
    }
    .kop img { width: 62px; height: 62px; object-fit: contain; }
    .kop-text { flex: 1; text-align: center; padding-right: 62px; }
    .kop-yayasan { font-size: 10pt; letter-spacing: 0.5px; }
    .kop-nama { font-size: 14pt; font-weight: 700; letter-spacing: 0.4px; }
    .kop-unit { font-size: 11pt; font-weight: 700; margin-top: 2px; }
    .kop-alamat { font-size: 8.8pt; color: #374151; margin-top: 2px; }
    .meta-table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    .meta-table td { padding: 1.5px 4px; vertical-align: top; }
    .meta-table td:first-child { width: 85px; }
    .meta-table td:nth-child(2) { width: 12px; }
    .tujuan-box { margin: 8px 0 12px; }
    p { margin: 0 0 10px; text-align: justify; }
    .data-table { width: 100%; border-collapse: collapse; margin: 10px 0 12px; font-size: 10pt; }
    .data-table th, .data-table td { border: 1px solid #1f2937; padding: 5px 7px; }
    .data-table th { background: #f3f4f6; text-align: center; font-weight: 700; }
    .tc { text-align: center; }
    .tr { text-align: right; white-space: nowrap; }
    .total-row td { background: #f9fafb; font-weight: 700; }
    .terbilang-box {
      border: 1px dashed #4b5563;
      background: #f9fafb;
      padding: 6px 10px;
      font-style: italic;
      font-size: 10pt;
      margin-bottom: 12px;
    }
    .ttd-grid {
      display: flex;
      justify-content: space-between;
      margin-top: 20px;
      page-break-inside: avoid;
    }
    .ttd-col { width: 44%; text-align: center; }
    .ttd-center { width: 48%; margin: 22px auto 0; text-align: center; page-break-inside: avoid; }
    .ttd-space { height: 62px; }
    .ttd-name { font-weight: 700; text-decoration: underline; }
    .page-break { page-break-before: always; }
    .lampiran-title { text-align: center; font-size: 12pt; font-weight: 700; margin-bottom: 3px; }
    .lampiran-sub { text-align: center; font-size: 10pt; color: #374151; margin-bottom: 12px; }
  </style>
</head>
<body>
  <div class="no-print">
    <span>Pratinjau Proposal A4 — pilih <strong>Save as PDF</strong> pada dialog cetak untuk menyimpan file PDF.</span>
    <button type="button" onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
  </div>

  <div class="kop">
    <img src="${escapeHtml(logoUrl)}" alt="Logo" onerror="this.style.display='none'" />
    <div class="kop-text">
      <div class="kop-yayasan">YAYASAN DARUL HIKMAH AL-ANDALUS</div>
      <div class="kop-nama">PESANTREN ISLAM INTERNASIONAL AL-ANDALUS</div>
      <div class="kop-unit">BIDANG BINA PRESTASI &amp; EKSTRAKURIKULER</div>
      <div class="kop-alamat">Sukadamai, Kec. Sukamakmur, Kab. Bogor, Jawa Barat</div>
    </div>
  </div>

  <table class="meta-table">
    <tr>
      <td>Nomor</td><td>:</td><td>${escapeHtml(nomorSurat)}</td>
      <td style="text-align:right; white-space:nowrap;">Bogor, ${escapeHtml(tanggalSurat)}</td>
    </tr>
    <tr>
      <td>Lampiran</td><td>:</td><td colspan="2">${sertakanLampiran ? '1 (Satu) Berkas Rincian Pertemuan' : '-'}</td>
    </tr>
    <tr>
      <td>Perihal</td><td>:</td><td colspan="2"><strong>${escapeHtml(perihal)}</strong></td>
    </tr>
  </table>

  <div class="tujuan-box">
    Kepada Yth.<br />
    <strong>${escapeHtml(tujuan)}</strong><br />
    di Tempat
  </div>

  <p><em>Assalamu'alaikum warahmatullahi wabarakatuh.</em></p>
  <p>
    Puji syukur kehadirat Allah Subhanahu wa Ta'ala atas segala nikmat dan karunia-Nya. Sehubungan dengan telah terlaksananya kegiatan ekstrakurikuler santri Pesantren Islam Internasional Al-Andalus pada periode bulan <strong>${escapeHtml(periodeLabel)}</strong>, bersama ini kami mengajukan permohonan pencairan honorarium pelatih/pembina ekstrakurikuler berdasarkan rekapitulasi jurnal dan presensi yang telah diverifikasi, dengan rincian sebagai berikut:
  </p>

  <table class="data-table">
    <thead>
      <tr>
        <th style="width:34px;">No</th>
        <th>Nama Pelatih / Pembina</th>
        <th>Cabang Ekstrakurikuler</th>
        <th style="width:65px;">Jumlah Sesi</th>
        <th style="width:110px;">Tarif / Sesi</th>
        <th style="width:120px;">Subtotal</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="total-row">
        <td colspan="3" class="tc">TOTAL PENGAJUAN</td>
        <td class="tc">${totalSesi}</td>
        <td></td>
        <td class="tr">${formatRupiah(grandTotal)}</td>
      </tr>
    </tbody>
  </table>

  <div class="terbilang-box">
    <strong>Terbilang:</strong> # ${escapeHtml(terbilang)} #
  </div>

  <p>
    Demikian surat pengajuan honorarium ini kami sampaikan. Atas perhatian, dukungan, dan kerja samanya kami ucapkan <em>jazakumullahu khairan</em>.
  </p>
  <p><em>Wassalamu'alaikum warahmatullahi wabarakatuh.</em></p>

  <div class="ttd-grid">
    <div class="ttd-col">
      <div>Mengetahui,</div>
      <div>${escapeHtml(jabatanMengetahui)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(namaMengetahui)}</div>
    </div>
    <div class="ttd-col">
      <div>Bogor, ${escapeHtml(tanggalSurat)}</div>
      <div>${escapeHtml(jabatanPemohon)}</div>
      <div class="ttd-space"></div>
      <div class="ttd-name">${escapeHtml(namaPemohon)}</div>
    </div>
  </div>

  ${blokMenyetujuiHtml}
  ${lampiranHtml}

  <script>
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 350);
    });
  </script>
</body>
</html>`;

  const w = window.open('', '_blank');
  if (!w) return alert('Pop-up diblokir browser. Izinkan pop-up untuk mencetak proposal.');
  w.document.open();
  w.document.write(html);
  w.document.close();
}

function eksporExcelHonor() {
  if (proposalState.rows.length === 0) {
    return showToast('Tidak ada data honor untuk diekspor.');
  }
  simpanPengaturanProposal();

  const periodeLabel = formatPeriodeBulan(proposalState.bulan);
  let totalSesi = 0;
  let grandTotal = 0;

  const sheetData = proposalState.rows.map((r, i) => {
    const subtotal = r.jumlah_sesi * (Number(r.tarif) || 0);
    totalSesi += r.jumlah_sesi;
    grandTotal += subtotal;
    return {
      No: i + 1,
      Nama_Pelatih: r.nama_pelatih,
      Cabang_Ekskul: r.nama_ekskul,
      Jumlah_Sesi: r.jumlah_sesi,
      Tarif_Per_Sesi: Number(r.tarif) || 0,
      Subtotal_Rp: subtotal
    };
  });

  sheetData.push({
    No: '',
    Nama_Pelatih: 'TOTAL PENGAJUAN',
    Cabang_Ekskul: periodeLabel,
    Jumlah_Sesi: totalSesi,
    Tarif_Per_Sesi: '',
    Subtotal_Rp: grandTotal
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetData), 'Pengajuan_Honor');
  XLSX.writeFile(wb, `Proposal_Honor_Ekskul_${proposalState.bulan || 'semua'}.xlsx`);
  showToast('File Excel Pengajuan Honor berhasil diunduh.');
}

function tutupModalProposal() {
  $('modalProposalHonor')?.classList.add('hidden');
}

function bindEventsOnce() {
  if (proposalState.initialized) return;
  proposalState.initialized = true;

  $('btnTutupModalProposal')?.addEventListener('click', tutupModalProposal);
  $('btnBatalProposal')?.addEventListener('click', tutupModalProposal);
  $('modalProposalHonor')?.addEventListener('click', (e) => {
    if (e.target === $('modalProposalHonor')) tutupModalProposal();
  });

  $('propHanyaDisetujui')?.addEventListener('change', bangunRekapProposal);

  $('btnTerapkanTarifSemua')?.addEventListener('click', () => {
    const tarif = Math.max(0, Number($('propTarifDefault').value) || 0);
    for (const r of proposalState.rows) r.tarif = tarif;
    renderTabelProposal();
    simpanPengaturanProposal();
    showToast(`Tarif ${formatRupiah(tarif)} diterapkan ke semua pelatih.`);
  });

  $('propTabelBody')?.addEventListener('input', (e) => {
    const inp = e.target.closest('.prop-tarif-input');
    if (!inp) return;
    const idx = Number(inp.dataset.idx);
    const row = proposalState.rows[idx];
    if (!row) return;
    row.tarif = Math.max(0, Number(inp.value) || 0);
    const subEl = $(`propSub_${idx}`);
    if (subEl) subEl.textContent = formatRupiah(row.jumlah_sesi * row.tarif);
    hitungTotalProposal();
  });

  $('btnExportExcelHonor')?.addEventListener('click', eksporExcelHonor);

  $('formProposalHonor')?.addEventListener('submit', (e) => {
    e.preventDefault();
    cetakDokumenProposal();
  });
}

export function bukaModalProposalHonor({ riwayat, bulan, profile }) {
  if (profile?.role !== 'admin') return;
  if (!$('modalProposalHonor')) return;

  bindEventsOnce();
  proposalState.riwayat = riwayat || [];
  proposalState.bulan = bulan || '';
  proposalState.profile = profile;

  const settings = loadJSON(STORAGE_SETTINGS_KEY, {});
  const periodeLabel = formatPeriodeBulan(proposalState.bulan);
  const todayISO = getTodayISO();

  const [yNow, mNow] = (proposalState.bulan && /^\d{4}-\d{2}$/.test(proposalState.bulan)
    ? proposalState.bulan
    : todayISO.slice(0, 7)
  ).split('-').map(Number);

  $('propInfoPeriode').textContent = `Periode: ${periodeLabel} — Tarif per pelatih tersimpan otomatis untuk bulan berikutnya.`;
  $('propNomorSurat').value = `001/BINPRES/${ROMAWI_BULAN[mNow - 1] || 'I'}/${yNow}`;
  $('propTanggalSurat').value = todayISO;
  $('propTujuan').value = settings.tujuan || 'Bagian Keuangan Pesantren Islam Internasional Al-Andalus';
  $('propPerihal').value = `Pengajuan Honorarium Pelatih Ekstrakurikuler Bulan ${periodeLabel}`;
  $('propTarifDefault').value = settings.tarifDefault ?? 100000;

  $('propNamaPemohon').value = settings.namaPemohon || '';
  $('propJabatanPemohon').value = settings.jabatanPemohon || 'Koordinator Ekstrakurikuler';
  $('propNamaMengetahui').value = settings.namaMengetahui || '';
  $('propJabatanMengetahui').value = settings.jabatanMengetahui || 'Kasi Bina Prestasi';
  $('propNamaMenyetujui').value = settings.namaMenyetujui || '';
  $('propJabatanMenyetujui').value = settings.jabatanMenyetujui || 'Bagian Keuangan';

  bangunRekapProposal();
  $('modalProposalHonor').classList.remove('hidden');
}
