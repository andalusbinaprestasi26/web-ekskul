import { supabase, $, showToast, escapeHtml, getTodayISO, getMonthRange } from './config.js';
import { initJurnalModule, deteksiLokasiGPS, muatDropdownEkskul, muatRiwayat } from './jurnal.js';
import { initJadwalModule, muatJadwal, muatMasterAdmin, muatPendaftaran } from './jadwal.js';
import { initBinaPrestasiModule, muatProgramLomba, muatDaftarPrestasi } from './bina-prestasi.js';

const VIEW_META = {
  viewDashboard: ['Dashboard', 'Ringkasan operasional ekstrakurikuler & bina prestasi'],
  viewInputJurnal: ['Input Presensi & Jurnal', 'Catat pertemuan, foto GPS, presensi santri & tanda tangan'],
  viewRiwayat: ['Riwayat & Rekap', 'Validasi sesi, rekap honor pelatih & cetak Form 03.04 / 03.06'],
  viewJadwal: ['Jadwal & Master Data', 'Kelola jadwal resmi (03.02), akun pembina & daftar peserta'],
  viewPendaftaran: ['Pendaftaran Santri', 'Persetujuan Form Angket Minat (03.01) & Pendaftaran (03.03)'],
  viewBinaPrestasi: ['Lomba & Prestasi', 'Program Perlombaan 12 bulan (03.07) & Daftar Prestasi (03.08)']
};

let modulesInitialized = false;
let loginMode = 'pelatih';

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

  $('loginSection').classList.add('hidden');
  $('appSection').classList.remove('hidden');

  $('userNameDisplay').textContent = profile.nama_lengkap;
  $('userRoleBadge').textContent = profile.role;
  $('userAvatarInitial').textContent = (profile.nama_lengkap || 'U').charAt(0).toUpperCase();

  const isAdmin = profile.role === 'admin';
  document.querySelectorAll('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', !isAdmin);
  });

  if (!modulesInitialized) {
    initJurnalModule({ user, profile, onDataChanged: muatDashboardKPI });
    initJadwalModule({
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
    muatJadwal(),
    muatMasterAdmin(),
    muatPendaftaran(),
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
