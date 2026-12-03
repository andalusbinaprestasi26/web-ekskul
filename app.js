import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// ============================================================
// KONFIGURASI UTAMA
// ============================================================
const SUPABASE_URL = 'https://whjmtfkuykwordririfj.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_KRPqaEZFqFfMA1T2809cNQ_Cxo0gwva';
const GAS_UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbzpjbGk6zg3ALTGKKRlvJFzAJhpvWJa_PZDDNw1hMPsvz31OTgOtYNK_nSQWhHCQmU/exec';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// State Aplikasi
let currentUser = null;
let currentProfile = null;
let cachedRiwayat = [];
let cachedRekapPelatih = [];

// ============================================================
// UTILITAS
// ============================================================
const $ = (id) => document.getElementById(id);

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 3200);
}

function escapeHtml(str = '') {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now - offset).toISOString().slice(0, 10);
}

function getMonthRange(ym) {
  const [year, month] = ym.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`
  };
}

// Kompresi foto di browser (maks lebar 1200px, kualitas JPEG 75%)
function kompresFotoKeBase64(file, maxWidth = 1200, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl.split(',')[1]);
      };
      img.onerror = () => reject(new Error('Gagal memproses file gambar.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
  });
}

async function uploadFotoKeDrive(file, namaEkskul, accessToken) {
  if (!GAS_UPLOAD_URL.startsWith('https://script.google.com/')) {
    throw new Error('URL Apps Script belum diisi di app.js (variabel GAS_UPLOAD_URL).');
  }

  const base64Data = await kompresFotoKeBase64(file);
  const fileName = `${getTodayISO()}_${namaEkskul.replace(/\s+/g, '_')}_${Date.now()}.jpg`;

  const response = await fetch(GAS_UPLOAD_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      accessToken,
      namaEkskul,
      fileName,
      mimeType: 'image/jpeg',
      base64Data
    })
  });

  const result = await response.json();
  if (result.status !== 'success') {
    throw new Error(result.message || 'Gagal mengunggah foto ke Google Drive.');
  }
  return result;
}

// ============================================================
// AUTENTIKASI & INISIALISASI
// ============================================================
async function initApp() {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    await masukKeDashboard(session.user);
  } else {
    tampilkanHalamanLogin();
  }
}

function tampilkanHalamanLogin() {
  $('loginSection').classList.remove('hidden');
  $('appSection').classList.add('hidden');
}

async function masukKeDashboard(user) {
  currentUser = user;

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error || !profile) {
    showToast('Profil pengguna tidak ditemukan di database.');
    await supabase.auth.signOut();
    return tampilkanHalamanLogin();
  }

  currentProfile = profile;
  $('loginSection').classList.add('hidden');
  $('appSection').classList.remove('hidden');

  $('userNameDisplay').textContent = profile.nama_lengkap;
  $('userRoleBadge').textContent = profile.role;

  // Tampilkan fitur khusus admin
  const isAdmin = profile.role === 'admin';
  document.querySelectorAll('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', !isAdmin);
  });

  // Set default tanggal & bulan hari ini
  const today = getTodayISO();
  $('inputTanggal').value = today;
  $('filterBulan').value = today.slice(0, 7);

  await muatDropdownEkskul();
  await muatRiwayat();
  if (isAdmin) await muatMasterAdmin();
}

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btnLogin');
  const errEl = $('loginError');
  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Memeriksa...';

  const { data, error } = await supabase.auth.signInWithPassword({
    email: $('loginEmail').value.trim(),
    password: $('loginPassword').value
  });

  btn.disabled = false;
  btn.textContent = 'Masuk';

  if (error) {
    errEl.textContent = 'Email atau password salah.';
    errEl.classList.remove('hidden');
    return;
  }

  await masukKeDashboard(data.user);
});

$('btnLogout').addEventListener('click', async () => {
  await supabase.auth.signOut();
  location.reload();
});

// Navigasi Tab
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => {
      c.classList.remove('active');
      c.classList.add('hidden');
    });
    btn.classList.add('active');
    const target = $(btn.dataset.tab);
    target.classList.remove('hidden');
    target.classList.add('active');
  });
});

// ============================================================
// TAB 1: INPUT JURNAL & PRESENSI SISWA
// ============================================================
async function muatDropdownEkskul() {
  let daftarEkskul = [];

  if (currentProfile.role === 'admin') {
    const { data } = await supabase
      .from('ekskul')
      .select('id, nama_ekskul')
      .eq('aktif', true)
      .order('nama_ekskul');
    daftarEkskul = data || [];
  } else {
    const { data } = await supabase
      .from('ekskul_pelatih')
      .select('ekskul:ekskul_id (id, nama_ekskul)')
      .eq('pelatih_id', currentUser.id);
    daftarEkskul = (data || []).map((row) => row.ekskul).filter(Boolean);
  }

  const optionsHtml = daftarEkskul
    .map((e) => `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}</option>`)
    .join('');

  $('inputEkskul').innerHTML = `<option value="">-- Pilih Ekskul --</option>${optionsHtml}`;
  $('filterEkskul').innerHTML = `<option value="">Semua Ekskul</option>${optionsHtml}`;
}

$('inputEkskul').addEventListener('change', async (e) => {
  const ekskulId = e.target.value;
  const container = $('daftarPresensiSiswa');
  const info = $('jumlahSiswaInfo');

  if (!ekskulId) {
    info.textContent = 'Pilih ekskul terlebih dahulu';
    container.innerHTML = '<p class="empty-state">Belum ada siswa yang dimuat.</p>';
    return;
  }

  container.innerHTML = '<p class="empty-state">Memuat daftar siswa...</p>';

  const { data, error } = await supabase
    .from('anggota_ekskul')
    .select('siswa:siswa_id (id, nis, nama_siswa, kelas)')
    .eq('ekskul_id', ekskulId)
    .eq('aktif', true);

  if (error) {
    container.innerHTML = '<p class="empty-state">Gagal memuat data siswa.</p>';
    return;
  }

  const siswaList = (data || [])
    .map((row) => row.siswa)
    .filter(Boolean)
    .sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

  info.textContent = `${siswaList.length} siswa terdaftar`;

  if (siswaList.length === 0) {
    container.innerHTML = '<p class="empty-state">Belum ada siswa terdaftar di ekskul ini. Jurnal tetap bisa disimpan.</p>';
    return;
  }

  container.innerHTML = siswaList.map((s) => `
    <div class="presensi-item" data-siswa-id="${s.id}">
      <div>
        <strong>${escapeHtml(s.nama_siswa)}</strong>
        <div class="muted">${escapeHtml(s.kelas)} ${s.nis ? `• ${escapeHtml(s.nis)}` : ''}</div>
      </div>
      <div class="status-pills">
        ${['Hadir', 'Sakit', 'Izin', 'Alpa'].map((st) => `
          <label>
            <input type="radio" name="status_${s.id}" value="${st}" ${st === 'Hadir' ? 'checked' : ''} />
            <span>${st}</span>
          </label>
        `).join('')}
      </div>
    </div>
  `).join('');
});

// Pratinjau Foto
$('inputFoto').addEventListener('change', (e) => {
  const file = e.target.files[0];
  const preview = $('fotoPreview');
  if (!file) {
    preview.classList.add('hidden');
    return;
  }
  preview.src = URL.createObjectURL(file);
  preview.classList.remove('hidden');
});

// Submit Jurnal + Presensi
$('jurnalForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btnSimpanJurnal');
  btn.disabled = true;
  btn.textContent = 'Mengompres & mengunggah foto...';

  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) throw new Error('Sesi login habis, silakan masuk ulang.');

    const selectEkskul = $('inputEkskul');
    const ekskulId = Number(selectEkskul.value);
    const namaEkskul = selectEkskul.options[selectEkskul.selectedIndex].text;
    const fileFoto = $('inputFoto').files[0];

    // 1. Upload foto ke Google Drive via Apps Script
    const hasilDrive = await uploadFotoKeDrive(fileFoto, namaEkskul, session.access_token);

    btn.textContent = 'Menyimpan data ke database...';

    // 2. Simpan Jurnal ke Supabase
    const { data: jurnalBaru, error: errJurnal } = await supabase
      .from('jurnal_kegiatan')
      .insert([{
        ekskul_id: ekskulId,
        pelatih_id: currentUser.id,
        tanggal: $('inputTanggal').value,
        materi: $('inputMateri').value.trim(),
        catatan: $('inputCatatan').value.trim() || null,
        foto_drive_id: hasilDrive.fileId,
        foto_url: hasilDrive.imageUrl,
        status_validasi: 'menunggu'
      }])
      .select('id')
      .single();

    if (errJurnal) throw errJurnal;

    // 3. Simpan Presensi seluruh siswa
    const rowsPresensi = [];
    document.querySelectorAll('.presensi-item').forEach((item) => {
      const siswaId = Number(item.dataset.siswaId);
      const checked = item.querySelector(`input[name="status_${siswaId}"]:checked`);
      if (checked) {
        rowsPresensi.push({
          jurnal_id: jurnalBaru.id,
          siswa_id: siswaId,
          status: checked.value
        });
      }
    });

    if (rowsPresensi.length > 0) {
      const { error: errPresensi } = await supabase.from('presensi_siswa').insert(rowsPresensi);
      if (errPresensi) throw errPresensi;
    }

    showToast('Jurnal & presensi berhasil disimpan!');
    $('jurnalForm').reset();
    $('inputTanggal').value = getTodayISO();
    $('fotoPreview').classList.add('hidden');
    $('daftarPresensiSiswa').innerHTML = '<p class="empty-state">Pilih ekskul untuk sesi berikutnya.</p>';
    $('jumlahSiswaInfo').textContent = 'Pilih ekskul terlebih dahulu';

    await muatRiwayat();
  } catch (err) {
    alert('Gagal menyimpan: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Simpan Jurnal & Presensi';
  }
});

// ============================================================
// TAB 2: RIWAYAT, VALIDASI & EKSPOR EXCEL
// ============================================================
$('btnMuatRiwayat').addEventListener('click', muatRiwayat);

async function muatRiwayat() {
  const bulan = $('filterBulan').value;
  const ekskulId = $('filterEkskul').value;
  const container = $('daftarRiwayatJurnal');
  container.innerHTML = '<p class="empty-state">Memuat riwayat...</p>';

  let query = supabase
    .from('jurnal_kegiatan')
    .select(`
      id, tanggal, materi, catatan, foto_url, status_validasi,
      ekskul:ekskul_id (nama_ekskul),
      pelatih:pelatih_id (nama_lengkap),
      presensi_siswa (status)
    `)
    .order('tanggal', { ascending: false });

  if (bulan) {
    const { start, end } = getMonthRange(bulan);
    query = query.gte('tanggal', start).lte('tanggal', end);
  }
  if (ekskulId) {
    query = query.eq('ekskul_id', Number(ekskulId));
  }

  const { data, error } = await query;
  if (error) {
    container.innerHTML = `<p class="empty-state">Gagal memuat riwayat: ${escapeHtml(error.message)}</p>`;
    return;
  }

  cachedRiwayat = data || [];
  renderRiwayat(cachedRiwayat);
  if (currentProfile.role === 'admin') {
    renderRekapPelatih(cachedRiwayat);
  }
}

function renderRiwayat(list) {
  const container = $('daftarRiwayatJurnal');
  if (list.length === 0) {
    container.innerHTML = '<p class="empty-state">Belum ada jurnal kegiatan pada filter ini.</p>';
    return;
  }

  const isAdmin = currentProfile.role === 'admin';

  container.innerHTML = list.map((j) => {
    const counts = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
    (j.presensi_siswa || []).forEach((p) => {
      if (counts[p.status] !== undefined) counts[p.status]++;
    });

    const tombolAdmin = isAdmin ? `
      <div class="jurnal-actions">
        <button class="btn btn-success btn-sm btn-validasi" data-id="${j.id}" data-status="disetujui">Setujui</button>
        <button class="btn btn-danger btn-sm btn-validasi" data-id="${j.id}" data-status="ditolak">Tolak</button>
      </div>
    ` : '';

    return `
      <article class="jurnal-card">
        <a href="${escapeHtml(j.foto_url || '#')}" target="_blank" rel="noopener">
          <img class="jurnal-thumb" src="${escapeHtml(j.foto_url || '')}" alt="Dokumentasi latihan" loading="lazy" />
        </a>
        <div>
          <div class="jurnal-top">
            <div>
              <strong>${escapeHtml(j.ekskul?.nama_ekskul || '-')}</strong>
              <div class="muted">${escapeHtml(j.tanggal)} • Pelatih: ${escapeHtml(j.pelatih?.nama_lengkap || '-')}</div>
            </div>
            <span class="badge badge-${escapeHtml(j.status_validasi)}">${escapeHtml(j.status_validasi)}</span>
          </div>
          <p><strong>Materi:</strong> ${escapeHtml(j.materi)}</p>
          ${j.catatan ? `<p class="muted">Catatan: ${escapeHtml(j.catatan)}</p>` : ''}
          <p class="muted" style="margin-top:6px;">
            Presensi: <strong>H: ${counts.Hadir}</strong> | S: ${counts.Sakit} | I: ${counts.Izin} | A: ${counts.Alpa}
          </p>
          ${tombolAdmin}
        </div>
      </article>
    `;
  }).join('');
}

// Event Delegation untuk tombol Setujui / Tolak
$('daftarRiwayatJurnal').addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-validasi');
  if (!btn) return;

  const id = Number(btn.dataset.id);
  const status = btn.dataset.status;

  const { error } = await supabase
    .from('jurnal_kegiatan')
    .update({ status_validasi: status })
    .eq('id', id);

  if (error) {
    alert('Gagal memperbarui status: ' + error.message);
    return;
  }

  showToast(`Jurnal ditandai ${status}.`);
  await muatRiwayat();
});

function renderRekapPelatih(list) {
  const map = new Map();

  list.forEach((j) => {
    const namaPelatih = j.pelatih?.nama_lengkap || '-';
    const namaEkskul = j.ekskul?.nama_ekskul || '-';
    const key = `${namaPelatih}__${namaEkskul}`;

    if (!map.has(key)) {
      map.set(key, {
        'Nama Pelatih': namaPelatih,
        'Ekstrakurikuler': namaEkskul,
        'Disetujui': 0,
        'Menunggu': 0,
        'Total Input': 0
      });
    }
    const row = map.get(key);
    row['Total Input']++;
    if (j.status_validasi === 'disetujui') row['Disetujui']++;
    if (j.status_validasi === 'menunggu') row['Menunggu']++;
  });

  cachedRekapPelatih = Array.from(map.values());
  const tbody = $('rekapPelatihBody');

  if (cachedRekapPelatih.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Tidak ada data pada bulan ini.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedRekapPelatih.map((r) => `
    <tr>
      <td>${escapeHtml(r['Nama Pelatih'])}</td>
      <td>${escapeHtml(r['Ekstrakurikuler'])}</td>
      <td><strong>${r['Disetujui']}</strong></td>
      <td>${r['Menunggu']}</td>
      <td>${r['Total Input']}</td>
    </tr>
  `).join('');
}

// Ekspor ke Excel (.xlsx)
$('btnExportExcel').addEventListener('click', () => {
  if (cachedRiwayat.length === 0) {
    showToast('Tidak ada data untuk diekspor.');
    return;
  }

  const detailRows = cachedRiwayat.map((j) => {
    const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
    (j.presensi_siswa || []).forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
    return {
      Tanggal: j.tanggal,
      Ekstrakurikuler: j.ekskul?.nama_ekskul || '-',
      Pelatih: j.pelatih?.nama_lengkap || '-',
      Materi: j.materi,
      Catatan: j.catatan || '',
      Hadir: c.Hadir,
      Sakit: c.Sakit,
      Izin: c.Izin,
      Alpa: c.Alpa,
      Status: j.status_validasi,
      Link_Foto: j.foto_url || ''
    };
  });

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cachedRekapPelatih), 'Rekap Pelatih');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Detail Jurnal');

  const bulan = $('filterBulan').value || 'semua';
  XLSX.writeFile(wb, `Rekap_Ekskul_${bulan}.xlsx`);
});

// ============================================================
// TAB 3: KELOLA MASTER DATA (ADMIN)
// ============================================================
async function muatMasterAdmin() {
  const [{ data: ekskul }, { data: pelatih }, { data: siswa }] = await Promise.all([
    supabase.from('ekskul').select('id, nama_ekskul').order('nama_ekskul'),
    supabase.from('profiles').select('id, nama_lengkap, email').order('nama_lengkap'),
    supabase.from('siswa').select('id, nama_siswa, kelas').order('nama_siswa')
  ]);

  const optEkskul = (ekskul || [])
    .map((e) => `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}</option>`).join('');
  $('adminPilihEkskulPelatih').innerHTML = optEkskul || '<option value="">Belum ada ekskul</option>';
  $('adminPilihEkskulSiswa').innerHTML = optEkskul || '<option value="">Belum ada ekskul</option>';

  $('adminPilihPelatih').innerHTML = (pelatih || [])
    .map((p) => `<option value="${p.id}">${escapeHtml(p.nama_lengkap)} (${escapeHtml(p.email)})</option>`).join('');

  $('adminPilihSiswa').innerHTML = (siswa || [])
    .map((s) => `<option value="${s.id}">${escapeHtml(s.nama_siswa)} - ${escapeHtml(s.kelas)}</option>`).join('');
}

$('formTambahEkskul').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('ekskul').insert([{
    nama_ekskul: $('adminNamaEkskul').value.trim(),
    hari_latihan: $('adminJadwalEkskul').value.trim() || null,
    lokasi: $('adminLokasiEkskul').value.trim() || null
  }]);
  if (error) return alert(error.message);
  showToast('Cabang ekskul berhasil ditambahkan!');
  e.target.reset();
  await muatDropdownEkskul();
  await muatMasterAdmin();
});

$('formTugaskanPelatih').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('ekskul_pelatih').insert([{
    pelatih_id: $('adminPilihPelatih').value,
    ekskul_id: Number($('adminPilihEkskulPelatih').value)
  }]);
  if (error) return alert(error.message);
  showToast('Pelatih berhasil ditugaskan ke ekskul!');
});

$('formTambahSiswa').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('siswa').insert([{
    nis: $('adminNisSiswa').value.trim() || null,
    nama_siswa: $('adminNamaSiswa').value.trim(),
    kelas: $('adminKelasSiswa').value.trim()
  }]);
  if (error) return alert(error.message);
  showToast('Data siswa berhasil ditambahkan!');
  e.target.reset();
  await muatMasterAdmin();
});

$('formTambahAnggota').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('anggota_ekskul').insert([{
    siswa_id: Number($('adminPilihSiswa').value),
    ekskul_id: Number($('adminPilihEkskulSiswa').value)
  }]);
  if (error) return alert(error.message);
  showToast('Siswa berhasil didaftarkan ke ekskul!');
});

// Jalankan aplikasi saat halaman dimuat
initApp();
