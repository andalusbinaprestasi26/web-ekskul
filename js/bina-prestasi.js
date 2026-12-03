import {
  supabase, $, showToast, escapeHtml, getTodayISO,
  formatTanggalSingkatID, buatFotoBerwatermark, uploadFotoKeDrive
} from './config.js';
import { cetakForm0307, cetakForm0308 } from './cetak.js';

let ctx = { profile: null, onDataChanged: () => {} };
let cachedLomba = [];
let cachedPrestasi = [];

const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

export async function muatProgramLomba() {
  const periode = $('filterPeriodeLomba').value.trim();
  const tbody = $('tabelLombaBody');
  tbody.innerHTML = '<tr><td colspan="16" class="empty-state">Memuat program lomba...</td></tr>';

  let query = supabase.from('program_perlombaan').select('*').order('created_at', { ascending: true });
  if (periode) query = query.eq('periode_tahun', periode);

  const { data, error } = await query;
  if (error) {
    tbody.innerHTML = `<tr><td colspan="16" class="empty-state">${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  cachedLomba = data || [];
  const isAdmin = ctx.profile.role === 'admin';

  if (cachedLomba.length === 0) {
    tbody.innerHTML = '<tr><td colspan="16" class="empty-state">Belum ada program perlombaan pada periode ini.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedLomba.map((item, idx) => {
    const bSet = new Set(item.bulan_pelaksanaan || []);
    const cells = Array.from({ length: 12 }, (_, m) => {
      const hit = bSet.has(m + 1);
      return `<td class="month-cell ${hit ? 'month-hit' : ''}">${hit ? '✓' : ''}</td>`;
    }).join('');
    return `
      <tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(item.nama_event)}</strong></td>
        <td>${escapeHtml(item.penyelenggara)}</td>
        ${cells}
        ${isAdmin ? `<td><button class="btn btn-danger btn-sm btn-hapus-lomba" data-id="${item.id}">Hapus</button></td>` : ''}
      </tr>
    `;
  }).join('');
}

export async function muatDaftarPrestasi() {
  const periode = $('filterPeriodePrestasi').value.trim();
  const keyword = $('filterSearchPrestasi').value.trim().toLowerCase();
  const tbody = $('tabelPrestasiBody');
  tbody.innerHTML = '<tr><td colspan="8" class="empty-state">Memuat daftar prestasi...</td></tr>';

  let query = supabase.from('prestasi_santri').select('*').order('tanggal_event', { ascending: false });
  if (periode) query = query.eq('periode_tahun', periode);

  const { data, error } = await query;
  if (error) {
    tbody.innerHTML = `<tr><td colspan="8" class="empty-state">${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  let list = data || [];
  if (keyword) {
    list = list.filter((x) =>
      `${x.nama_santri} ${x.nama_event} ${x.penyelenggara} ${x.prestasi_dicapai}`.toLowerCase().includes(keyword)
    );
  }
  cachedPrestasi = list;
  const isAdmin = ctx.profile.role === 'admin';

  if (cachedPrestasi.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" class="empty-state">Belum ada data prestasi ditemukan.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedPrestasi.map((p, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td><strong>${escapeHtml(p.nama_event)}</strong></td>
      <td>${escapeHtml(p.penyelenggara)}</td>
      <td>${escapeHtml(p.nama_santri)}${p.kelas ? ` <span class="muted">(${escapeHtml(p.kelas)})</span>` : ''}</td>
      <td><span class="badge badge-disetujui">${escapeHtml(p.prestasi_dicapai)}</span></td>
      <td>${escapeHtml(formatTanggalSingkatID(p.tanggal_event))}</td>
      <td>${p.sertifikat_url ? `<a href="${escapeHtml(p.sertifikat_url)}" target="_blank" class="link-inline">Lihat Foto</a>` : '-'}</td>
      ${isAdmin ? `<td><button class="btn btn-danger btn-sm btn-hapus-prestasi" data-id="${p.id}">Hapus</button></td>` : ''}
    </tr>
  `).join('');
}

export function initBinaPrestasiModule(context) {
  ctx = context;

  // Render pemilih 12 bulan untuk Form 03.07
  $('lombaBulanPicker').innerHTML = NAMA_BULAN.map((label, i) => `
    <label class="month-check">
      <input type="checkbox" name="bulanLomba" value="${i + 1}" />
      <span>${i + 1} (${label})</span>
    </label>
  `).join('');

  $('prestasiTanggal').value = getTodayISO();

  // Sub-tab switcher
  document.querySelectorAll('.sub-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sub-tab-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.subtab-content').forEach((c) => {
        c.classList.remove('active');
        c.classList.add('hidden');
      });
      btn.classList.add('active');
      const target = $(btn.dataset.subtab);
      target.classList.remove('hidden');
      target.classList.add('active');
    });
  });

  // Tambah Program Lomba
  $('formTambahLomba').addEventListener('submit', async (e) => {
    e.preventDefault();
    const checked = Array.from(document.querySelectorAll('input[name="bulanLomba"]:checked'))
      .map((el) => Number(el.value));
    if (checked.length === 0) return showToast('Pilih minimal 1 bulan pelaksanaan.');

    const { error } = await supabase.from('program_perlombaan').insert([{
      periode_tahun: $('lombaPeriode').value.trim(),
      nama_event: $('lombaNama').value.trim(),
      penyelenggara: $('lombaPenyelenggara').value.trim(),
      bulan_pelaksanaan: checked
    }]);
    if (error) return alert(error.message);

    showToast('Program perlombaan ditambahkan!');
    e.target.reset();
    $('lombaPeriode').value = $('filterPeriodeLomba').value || '2026/2027';
    await muatProgramLomba();
    ctx.onDataChanged();
  });

  $('btnMuatLomba').addEventListener('click', muatProgramLomba);
  $('btnCetakLomba0307').addEventListener('click', () => {
    cetakForm0307(cachedLomba, $('filterPeriodeLomba').value || '2026/2027');
  });

  $('tabelLombaBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-hapus-lomba');
    if (!btn) return;
    if (!confirm('Hapus program lomba ini?')) return;
    const { error } = await supabase.from('program_perlombaan').delete().eq('id', Number(btn.dataset.id));
    if (error) return alert(error.message);
    showToast('Program lomba dihapus.');
    await muatProgramLomba();
    ctx.onDataChanged();
  });

  // Tambah Prestasi Santri (+ opsional upload foto sertifikat ke Drive)
  $('formTambahPrestasi').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('btnSimpanPrestasi');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      let sertifikatId = null;
      let sertifikatUrl = null;
      const file = $('prestasiFoto').files[0];

      if (file) {
        btn.textContent = 'Mengunggah bukti sertifikat ke Drive...';
        const { data: { session } } = await supabase.auth.getSession();
        const compressed = await buatFotoBerwatermark(file, { skipWatermark: true });
        const up = await uploadFotoKeDrive(compressed.base64, 'Sertifikat_Prestasi', session.access_token);
        sertifikatId = up.fileId;
        sertifikatUrl = up.imageUrl;
      }

      const { error } = await supabase.from('prestasi_santri').insert([{
        periode_tahun: $('prestasiPeriode').value.trim(),
        nama_event: $('prestasiEvent').value.trim(),
        penyelenggara: $('prestasiPenyelenggara').value.trim(),
        nama_santri: $('prestasiSantri').value.trim(),
        kelas: $('prestasiKelas').value.trim() || null,
        prestasi_dicapai: $('prestasiCapaian').value.trim(),
        tanggal_event: $('prestasiTanggal').value,
        sertifikat_drive_id: sertifikatId,
        sertifikat_url: sertifikatUrl
      }]);
      if (error) throw error;

      showToast('Data prestasi santri berhasil dicatat!');
      e.target.reset();
      $('prestasiPeriode').value = $('filterPeriodePrestasi').value || '2026/2027';
      $('prestasiTanggal').value = getTodayISO();
      await muatDaftarPrestasi();
      ctx.onDataChanged();
    } catch (err) {
      alert('Gagal menyimpan prestasi: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Data Prestasi';
    }
  });

  $('btnMuatPrestasi').addEventListener('click', muatDaftarPrestasi);
  $('filterSearchPrestasi').addEventListener('input', muatDaftarPrestasi);
  $('btnCetakPrestasi0308').addEventListener('click', () => {
    cetakForm0308(cachedPrestasi, $('filterPeriodePrestasi').value || '2026/2027');
  });

  $('btnExportPrestasi').addEventListener('click', () => {
    if (cachedPrestasi.length === 0) return showToast('Tidak ada data prestasi untuk diekspor.');
    const rows = cachedPrestasi.map((p, idx) => ({
      No: idx + 1,
      Periode: p.periode_tahun,
      Nama_Perlombaan: p.nama_event,
      Penyelenggara: p.penyelenggara,
      Nama_Santri: p.nama_santri,
      Kelas: p.kelas || '',
      Prestasi_Dicapai: p.prestasi_dicapai,
      Tanggal_Event: p.tanggal_event,
      Link_Bukti: p.sertifikat_url || ''
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Prestasi_03_08');
    XLSX.writeFile(wb, `Daftar_Prestasi_Santri_${$('filterPeriodePrestasi').value || 'semua'}.xlsx`);
  });

  $('tabelPrestasiBody').addEventListener('click', async (e) => {
    const btn = e.target.closest('.btn-hapus-prestasi');
    if (!btn) return;
    if (!confirm('Hapus catatan prestasi ini?')) return;
    const { error } = await supabase.from('prestasi_santri').delete().eq('id', Number(btn.dataset.id));
    if (error) return alert(error.message);
    showToast('Catatan prestasi dihapus.');
    await muatDaftarPrestasi();
    ctx.onDataChanged();
  });
}
