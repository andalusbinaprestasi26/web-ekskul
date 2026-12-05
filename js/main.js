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

async function muatDaftarPelatihLogin() {
  const selectEl = $('loginPilihPelatih');
  if (!selectEl) return;

  const { data, error } = await supabase.rpc('daftar_pelatih_login');
  if (error || !data || data.length === 0) {
    selectEl.innerHTML = '<option value="">Daftar pelatih belum tersedia</option>';
    return;
  }

  selectEl.innerHTML = '<option value="">-- Pilih Nama Anda --</option>' +
    data.map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.nama_lengkap)}</option>`).join('');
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

  // Tampilkan banner pengingat ganti sandi khusus Pelatih yang masih memakai sandi awal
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
  setLoginMode('pelatih');
  muatDaftarPelatihLogin();
}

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

// Event Listener Modal Ganti Kata Sandi (Sidebar, Topbar, dan Banner Dashboard)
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

    // Kirim catatan perubahan sandi agar otomatis masuk ke panel Admin
    const { error: errLog } = await supabase.rpc('catat_ganti_sandi');
    if (errLog) console.warn('Catatan log sandi:', errLog.message);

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
      ? 'Kata sandi salah. Silakan coba lagi.'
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

// Boot
(async () => {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) await masukKeAplikasi(session.user);
  else tampilkanLogin();
})();
