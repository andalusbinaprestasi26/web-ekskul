import { supabase, $, showToast, escapeHtml, getTodayISO, getMonthRange } from './config.js';
import { initJurnalModule, deteksiLokasiGPS, muatDropdownEkskul, muatRiwayat } from './jurnal.js';
import * as jadwalMod from './jadwal.js';
import { initBinaPrestasiModule, muatProgramLomba, muatDaftarPrestasi } from './bina-prestasi.js';

const VIEW_META = {
  viewDashboard: ['Dashboard', 'Ringkasan operasional ekstrakurikuler & bina prestasi'],
  viewInputJurnal: ['Input Presensi & Jurnal', 'Catat pertemuan, foto GPS, presensi santri & tanda tangan'],
  viewRiwayat: ['Riwayat & Rekap', 'Validasi sesi, rekap kehadiran pelatih & laporan kegiatan'],
  viewJadwal: ['Jadwal & Master Data', 'Kelola jadwal kegiatan, akun pembina & daftar peserta'],
  viewPendaftaran: ['Pendaftaran Santri', 'Persetujuan formulir angket minat & pendaftaran santri'],
  viewBinaPrestasi: ['Lomba & Prestasi', 'Program perlombaan tahunan & arsip prestasi santri']
};

let modulesInitialized = false;
let loginMode = 'pelatih';
let activeUser = null;
let activeProfile = null;
let daftarPelatihCache = [];

function saringDaftarPelatih(list, keyword) {
  const qRaw = (keyword || '').trim().toLowerCase();
  if (qRaw.length < 3) return { filtered: list, aktif: false, kurang: qRaw.length > 0 };

  const qNorm = qRaw.replace(/['`]/g, '');
  if (!qNorm) return { filtered: [], aktif: true, kurang: false };

  const matched = [];
  for (const item of list) {
    const nNorm = (item.nama_lengkap || '').toLowerCase().replace(/['`]/g, '');
    const words = nNorm.split(/[\s,.()]+/).filter(Boolean);

    if (nNorm.startsWith(qNorm)) {
      matched.push({ rank: 0, item });
    } else if (words.some((w) => w.startsWith(qNorm))) {
      matched.push({ rank: 1, item });
    }
  }

  matched.sort((a, b) => a.rank - b.rank || (a.item.nama_lengkap || '').localeCompare(b.item.nama_lengkap || '', 'id'));
  return { filtered: matched.map((m) => m.item), aktif: true, kurang: false };
}

function renderDropdownPelatih(selectEl, hintEl, keyword = '', placeholder = '-- Pilih Nama Anda --') {
  if (!selectEl) return;
  const nilaiLama = selectEl.value;
  const { filtered, aktif, kurang } = saringDaftarPelatih(daftarPelatihCache, keyword);

  if (hintEl) {
    if (kurang) {
      hintEl.textContent = 'Ketik minimal 3 huruf depan untuk menyaring nama...';
      hintEl.style.color = '#64748b';
      hintEl.classList.remove('hidden');
    } else if (aktif && filtered.length === 0) {
      hintEl.textContent = `Tidak ada nama pelatih dengan awalan "${keyword.trim()}".`;
      hintEl.style.color = '#dc2626';
      hintEl.classList.remove('hidden');
    } else if (aktif && filtered.length === 1) {
      hintEl.textContent = '✓ 1 nama ditemukan & otomatis dipilih.';
      hintEl.style.color = '#0f766e';
      hintEl.classList.remove('hidden');
    } else if (aktif) {
      hintEl.textContent = `Ditemukan ${filtered.length} nama cocok — silakan pilih di bawah.`;
      hintEl.style.color = '#0f766e';
      hintEl.classList.remove('hidden');
    } else {
      hintEl.textContent = '';
      hintEl.classList.add('hidden');
    }
  }

  if (aktif && filtered.length === 0) {
    selectEl.innerHTML = '<option value="">-- Nama tidak ditemukan --</option>';
    return;
  }

  const labelAwal = aktif && filtered.length > 1
    ? `-- Pilih dari ${filtered.length} nama cocok --`
    : placeholder;

  selectEl.innerHTML = `<option value="">${escapeHtml(labelAwal)}</option>` +
    filtered.map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.nama_lengkap)}</option>`).join('');

  if (aktif && filtered.length === 1) {
    selectEl.value = filtered[0].email;
  } else if (nilaiLama && filtered.some((p) => p.email === nilaiLama)) {
    selectEl.value = nilaiLama;
  }
}

function switchView(viewId) {
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === viewId));
  document.querySelectorAll('.view-section').forEach((sec) => {
    const show = sec.id === viewId;
    sec.classList.toggle('active', show);
    sec.classList.toggle('hidden', !show);
  });

  const [title, subtitle] = VIEW_META[viewId] || ['Portal Ekstrakurikuler', ''];
  $('pageTitle').textContent = title;
  $('pageSubtitle').textContent = subtitle;

  // Muat ulang data sandi pelatih otomatis saat Admin membuka tab Jadwal & Master Data
  if (viewId === 'viewJadwal' && activeProfile?.role === 'admin') {
    jadwalMod.muatAkunPelatihAdmin?.();
  }

  $('sidebar').classList.remove('open');
  $('sidebarBackdrop').classList.add('hidden');
}

function bukaModalGantiSandi() {
  if (!$('modalGantiSandi')) return;
  $('formGantiSandi').reset();
  $('errorGantiSandi').classList.add('hidden');
  $('modalGantiSandi').classList.remove('hidden');
  $('sidebar').classList.remove('open');
  $('sidebarBackdrop').classList.add('hidden');
  setTimeout(() => $('inputSandiLama')?.focus(), 50);
}

function tutupModalGantiSandi() {
  $('modalGantiSandi')?.classList.add('hidden');
}

function bukaModalLupaSandi() {
  if (!$('modalLupaSandi')) return;
  $('formLupaSandi').reset();
  if ($('cariLupaPelatih')) $('cariLupaPelatih').value = '';
  const infoEl = $('infoLupaSandi');
  if (infoEl) {
    infoEl.textContent = '';
    infoEl.classList.add('hidden');
  }
  const selectLupa = $('lupaPilihPelatih');
  if (selectLupa && daftarPelatihCache.length > 0) {
    renderDropdownPelatih(selectLupa, $('hintLupaPelatih'), '', '-- Pilih Nama Anda --');
    const selectedLogin = $('loginPilihPelatih')?.value;
    if (selectedLogin) selectLupa.value = selectedLogin;
  }
  $('modalLupaSandi').classList.remove('hidden');
  setTimeout(() => $('cariLupaPelatih')?.focus(), 50);
}

function tutupModalLupaSandi() {
  $('modalLupaSandi')?.classList.add('hidden');
}

async function muatDaftarPelatihLogin() {
  const selectEl = $('loginPilihPelatih');
  if (!selectEl) return;

  const { data, error } = await supabase.rpc('daftar_pelatih_login');
  if (error || !data || data.length === 0) {
    selectEl.innerHTML = '<option value="">Daftar pelatih belum tersedia</option>';
    return;
  }

  daftarPelatihCache = data;
  const kwLogin = $('cariLoginPelatih')?.value || '';
  renderDropdownPelatih(selectEl, $('hintLoginPelatih'), kwLogin, '-- Pilih Nama Anda --');
  if ($('lupaPilihPelatih')) {
    renderDropdownPelatih($('lupaPilihPelatih'), $('hintLupaPelatih'), '', '-- Pilih Nama Anda --');
  }
}

function setLoginMode(mode) {
  loginMode = mode;
  const isPelatih = mode === 'pelatih';

  document.querySelectorAll('[data-login-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.loginMode === mode);
  });

  $('wrapLoginPelatih').classList.toggle('hidden', !isPelatih);
  $('wrapLoginAdmin').classList.toggle('hidden', isPelatih);
  $('loginPilihPelatih').required = isPelatih;
  $('loginEmail').required = !isPelatih;
  $('loginError').classList.add('hidden');
}

async function muatDashboardKPI() {
  const ym = getTodayISO().slice(0, 7);
  const { start, end } = getMonthRange(ym);

  const [
    { count: cEkskul },
    { count: cSiswa },
    { count: cLomba },
    { count: cPrestasi },
    { data: jurnalBulan },
    { data: recent }
  ] = await Promise.all([
    supabase.from('ekskul').select('id', { count: 'exact', head: true }).eq('aktif', true),
    supabase.from('siswa').select('id', { count: 'exact', head: true }).eq('aktif', true),
    supabase.from('program_perlombaan').select('id', { count: 'exact', head: true }),
    supabase.from('prestasi_santri').select('id', { count: 'exact', head: true }),
    supabase.from('jurnal_kegiatan').select('status_validasi, persentase_hadir').gte('tanggal', start).lte('tanggal', end),
    supabase.from('jurnal_kegiatan').select('tanggal, materi, status_validasi, ekskul:ekskul_id (nama_ekskul), pelatih:pelatih_id (nama_lengkap)').order('created_at', { ascending: false }).limit(5)
  ]);

  const jList = jurnalBulan || [];
  const menunggu = jList.filter((j) => j.status_validasi === 'menunggu').length;
  const rataHadir = jList.length > 0
    ? Math.round(jList.reduce((acc, j) => acc + Number(j.persentase_hadir || 0), 0) / jList.length)
    : 0;

  $('kpiEkskul').textContent = cEkskul ?? 0;
  $('kpiSantri').textContent = cSiswa ?? 0;
  $('kpiHadir').textContent = `${rataHadir}%`;
  $('kpiMenunggu').textContent = menunggu;
  $('kpiLomba').textContent = cLomba ?? 0;
  $('kpiPrestasi').textContent = cPrestasi ?? 0;

  const recentEl = $('dashRecentJurnal');
  if (!recent || recent.length === 0) {
    recentEl.innerHTML = '<p class="empty-state">Belum ada sesi latihan yang diinput.</p>';
  } else {
    recentEl.innerHTML = recent.map((r) => `
      <div class="mini-item">
        <div>
          <strong>${escapeHtml(r.ekskul?.nama_ekskul || '-')}</strong>
          <div class="muted">${escapeHtml(r.tanggal)} • ${escapeHtml(r.pelatih?.nama_lengkap || '-')}</div>
        </div>
        <span class="badge badge-${escapeHtml(r.status_validasi)}">${escapeHtml(r.status_validasi)}</span>
      </div>
    `).join('');
  }
}

async function masukKeAplikasi(user) {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error || !profile) {
    showToast('Profil pengguna tidak ditemukan di database.');
    await supabase.auth.signOut();
    return tampilkanLogin();
  }

  activeUser = user;
  activeProfile = profile;

  $('loginSection').classList.add('hidden');
  $('appSection').classList.remove('hidden');

  $('userNameDisplay').textContent = profile.nama_lengkap;
  $('userRoleBadge').textContent = profile.role;
  $('userAvatarInitial').textContent = (profile.nama_lengkap || 'U').charAt(0).toUpperCase();

  const isAdmin = profile.role === 'admin';
  document.querySelectorAll('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', !isAdmin);
  });

  const banner = $('bannerGantiSandi');
  if (banner) {
    const perluGanti = !isAdmin && !profile.sudah_ganti_sandi;
    banner.classList.toggle('hidden', !perluGanti);
  }

  if (!modulesInitialized) {
    initJurnalModule({ user, profile, onDataChanged: muatDashboardKPI });
    jadwalMod.initJadwalModule({
      profile,
      onMasterChanged: async () => {
        await muatDropdownEkskul();
        await muatDashboardKPI();
      }
    });
    initBinaPrestasiModule({ profile, onDataChanged: muatDashboardKPI });
    modulesInitialized = true;
  }

  deteksiLokasiGPS();
  await Promise.all([
    muatDashboardKPI(),
    muatDropdownEkskul(),
    muatRiwayat(),
    jadwalMod.muatJadwal(),
    jadwalMod.muatMasterAdmin(),
    jadwalMod.muatAkunPelatihAdmin?.(),
    jadwalMod.muatPendaftaran(),
    muatProgramLomba(),
    muatDaftarPrestasi()
  ]);
}

function tampilkanLogin() {
  $('loginSection').classList.remove('hidden');
  $('appSection').classList.add('hidden');
  if ($('cariLoginPelatih')) $('cariLoginPelatih').value = '';
  setLoginMode('pelatih');
  muatDaftarPelatihLogin();
}

// Event Listener Pencarian Cepat 3 Huruf Depan (Login & Lupa Sandi)
$('cariLoginPelatih')?.addEventListener('input', (e) => {
  renderDropdownPelatih($('loginPilihPelatih'), $('hintLoginPelatih'), e.target.value, '-- Pilih Nama Anda --');
});
$('cariLupaPelatih')?.addEventListener('input', (e) => {
  renderDropdownPelatih($('lupaPilihPelatih'), $('hintLupaPelatih'), e.target.value, '-- Pilih Nama Anda --');
});

// Event Listener Switch Mode Login
document.querySelectorAll('[data-login-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setLoginMode(btn.dataset.loginMode));
});

// Event Listener Navigasi & Global
document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});
document.querySelectorAll('[data-goto]').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.goto));
});

$('btnOpenSidebar').addEventListener('click', () => {
  $('sidebar').classList.add('open');
  $('sidebarBackdrop').classList.remove('hidden');
});
const closeSidebar = () => {
  $('sidebar').classList.remove('open');
  $('sidebarBackdrop').classList.add('hidden');
};
$('btnCloseSidebar').addEventListener('click', closeSidebar);
$('sidebarBackdrop').addEventListener('click', closeSidebar);

$('btnCopyDaftarLink').addEventListener('click', async () => {
  const url = `${window.location.origin}/daftar.html`;
  try {
    await navigator.clipboard.writeText(url);
    showToast(`Link disalin: ${url}`);
  } catch {
    prompt('Salin link formulir pendaftaran santri berikut:', url);
  }
});

// Event Listener Modal Lupa Kata Sandi (Halaman Login Depan)
$('btnBukaLupaSandi')?.addEventListener('click', () => {
  if (loginMode === 'admin') {
    alert('Untuk reset kata sandi Admin, silakan ubah langsung melalui dashboard Supabase → Authentication → Users.');
    return;
  }
  bukaModalLupaSandi();
});
$('btnTutupModalLupa')?.addEventListener('click', tutupModalLupaSandi);
$('btnBatalLupaSandi')?.addEventListener('click', tutupModalLupaSandi);
$('modalLupaSandi')?.addEventListener('click', (e) => {
  if (e.target === $('modalLupaSandi')) tutupModalLupaSandi();
});

$('formLupaSandi')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('lupaPilihPelatih').value;
  const catatan = $('lupaCatatan').value.trim();
  const infoEl = $('infoLupaSandi');
  const btn = $('btnKirimLupaSandi');

  if (!email) {
    infoEl.textContent = 'Silakan pilih nama pelatih terlebih dahulu.';
    infoEl.style.color = '#dc2626';
    infoEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Mengirim...';
  infoEl.classList.add('hidden');

  try {
    const { error } = await supabase.rpc('ajukan_reset_sandi', {
      p_email: email,
      p_catatan: catatan || 'Lupa kata sandi'
    });
    if (error) throw error;

    infoEl.textContent = '✅ Permintaan reset sandi sudah masuk ke Admin Bina Prestasi. Setelah direset oleh Admin, silakan masuk kembali menggunakan sandi baru dari Admin.';
    infoEl.style.color = '#0f766e';
    infoEl.classList.remove('hidden');
    showToast('Permintaan reset sandi berhasil dikirim ke Admin!');
    $('lupaCatatan').value = '';
  } catch (err) {
    infoEl.textContent = 'Gagal mengirim permintaan: ' + (err.message || 'Coba lagi.');
    infoEl.style.color = '#dc2626';
    infoEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Kirim Permintaan ke Admin';
  }
});

// Event Listener Modal Ganti Kata Sandi (Di dalam Portal)
$('btnBukaGantiSandi')?.addEventListener('click', bukaModalGantiSandi);
$('btnTopbarGantiSandi')?.addEventListener('click', bukaModalGantiSandi);
$('btnBannerGantiSandi')?.addEventListener('click', bukaModalGantiSandi);
$('btnTutupModalSandi')?.addEventListener('click', tutupModalGantiSandi);
$('btnBatalGantiSandi')?.addEventListener('click', tutupModalGantiSandi);
$('modalGantiSandi')?.addEventListener('click', (e) => {
  if (e.target === $('modalGantiSandi')) tutupModalGantiSandi();
});

$('formGantiSandi')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('errorGantiSandi');
  const btn = $('btnSimpanGantiSandi');
  errEl.classList.add('hidden');

  const sandiLama = $('inputSandiLama').value;
  const sandiBaru = $('inputSandiBaru').value;
  const konfirmasi = $('inputSandiKonfirmasi').value;

  if (sandiBaru.length < 6) {
    errEl.textContent = 'Kata sandi baru minimal 6 karakter.';
    errEl.classList.remove('hidden');
    return;
  }
  if (sandiBaru !== konfirmasi) {
    errEl.textContent = 'Konfirmasi kata sandi baru tidak cocok.';
    errEl.classList.remove('hidden');
    return;
  }
  if (sandiBaru === sandiLama) {
    errEl.textContent = 'Kata sandi baru harus berbeda dari kata sandi lama.';
    errEl.classList.remove('hidden');
    return;
  }
  if (activeProfile?.role !== 'admin' && sandiBaru === '12345678') {
    errEl.textContent = 'Gunakan kata sandi pribadi selain 12345678.';
    errEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Menyimpan...';

  try {
    const emailAktif = activeUser?.email || activeProfile?.email;
    const { error: errVerif } = await supabase.auth.signInWithPassword({
      email: emailAktif,
      password: sandiLama
    });
    if (errVerif) throw new Error('Kata sandi lama tidak sesuai.');

    const { error: errUpdate } = await supabase.auth.updateUser({
      password: sandiBaru
    });
    if (errUpdate) throw errUpdate;

    const { error: errLog } = await supabase.rpc('catat_ganti_sandi');
    if (errLog) {
      throw new Error('Kata sandi berhasil berubah, tetapi gagal tercatat ke Admin (' + errLog.message + ').');
    }

    if (activeProfile) activeProfile.sudah_ganti_sandi = true;
    $('bannerGantiSandi')?.classList.add('hidden');
    tutupModalGantiSandi();
    showToast('Kata sandi berhasil diperbarui & tercatat di Admin!');

    if (activeProfile?.role === 'admin') {
      await jadwalMod.muatAkunPelatihAdmin?.();
    }
  } catch (err) {
    errEl.textContent = err.message || 'Gagal mengganti kata sandi.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Simpan Sandi Baru';
  }
});

$('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('btnLogin');
  const errEl = $('loginError');
  errEl.classList.add('hidden');

  const email = loginMode === 'pelatih'
    ? $('loginPilihPelatih').value
    : $('loginEmail').value.trim();

  if (!email) {
    errEl.textContent = loginMode === 'pelatih'
      ? 'Silakan pilih nama pelatih terlebih dahulu.'
      : 'Silakan masukkan email admin.';
    errEl.classList.remove('hidden');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Memeriksa akun...';

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: $('loginPassword').value
  });

  btn.disabled = false;
  btn.textContent = 'Masuk ke Portal';

  if (error) {
    errEl.textContent = loginMode === 'pelatih'
      ? 'Kata sandi salah. Jika lupa, klik "Lupa kata sandi?" di atas.'
      : 'Email atau kata sandi salah.';
    errEl.classList.remove('hidden');
    return;
  }

  await masukKeAplikasi(data.user);
});

$('btnLogout').addEventListener('click', async () => {
  await supabase.auth.signOut();
  location.reload();
});

// Sinkronisasi otomatis jika akun login berubah di tab browser lain
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' && activeUser) {
    location.reload();
  } else if (event === 'SIGNED_IN' && activeUser && session?.user?.id && session.user.id !== activeUser.id) {
    showToast('Akun berubah di tab lain. Memuat ulang halaman...');
    setTimeout(() => location.reload(), 600);
  }
});

// Boot
(async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) await masukKeAplikasi(session.user);
  else tampilkanLogin();
})();
