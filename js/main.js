import { supabase, $, showToast, escapeHtml, getTodayISO, getMonthRange, formatTanggalSingkatID } from './config.js';
import { initJurnalModule, deteksiLokasiGPS, muatDropdownEkskul, muatRiwayat } from './jurnal.js';
import * as jadwalMod from './jadwal.js';
import { initBinaPrestasiModule, muatProgramLomba, muatDaftarPrestasi } from './bina-prestasi.js';
import { initPengajuanLombaModule, muatPengajuanLomba } from './pengajuan-lomba.js';

const VIEW_META = {
  viewDashboard: ['Dashboard', 'Ringkasan operasional ekstrakurikuler & bina prestasi'],
  viewInputJurnal: ['Input Presensi & Jurnal', 'Catat pertemuan, foto GPS, presensi santri & tanda tangan'],
  viewRiwayat: ['Riwayat & Rekap', 'Validasi sesi, rekap kehadiran pelatih & laporan kegiatan'],
  viewJadwal: ['Jadwal & Master Data', 'Kelola jadwal kegiatan, akun pembina & daftar peserta'],
  viewPendaftaran: ['Pendaftaran Santri', 'Persetujuan formulir angket minat & pendaftaran santri'],
  viewBinaPrestasi: ['Lomba & Prestasi', 'Info & pengajuan lomba, program tahunan & arsip prestasi santri']
};

const BULAN_NAMA_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const BAR_GRADIENTS = [
  'linear-gradient(90deg, #2563eb 0%, #3b82f6 100%)',
  'linear-gradient(90deg, #0d9488 0%, #14b8a6 100%)',
  'linear-gradient(90deg, #059669 0%, #10b981 100%)',
  'linear-gradient(90deg, #d97706 0%, #f59e0b 100%)',
  'linear-gradient(90deg, #7c3aed 0%, #8b5cf6 100%)',
  'linear-gradient(90deg, #0284c7 0%, #38bdf8 100%)'
];

const GLOBAL_REFRESH_CSS = `
@keyframes spinRefreshPortal {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.global-refresh-icon {
  display: inline-block;
  line-height: 1;
}
.is-refreshing .global-refresh-icon {
  animation: spinRefreshPortal 0.75s linear infinite;
}
.global-refresh-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
@media (max-width: 560px) {
  .global-refresh-label {
    display: none;
  }
}
`;

const KEPSEK_MINIMAL_CSS = `
body.mode-kepsek { background: #f8fafc !important; color: #0f172a; }
body.mode-kepsek .sidebar,
body.mode-kepsek .sidebar-backdrop,
body.mode-kepsek .topbar,
body.mode-kepsek #viewInputJurnal,
body.mode-kepsek #viewPendaftaran { display: none !important; }
body.mode-kepsek .app-shell { display: block !important; }
body.mode-kepsek .main-wrap { margin-left: 0 !important; width: 100% !important; min-height: 100vh; }
body.mode-kepsek .content-area { max-width: 960px; margin: 0 auto; padding: 20px 16px 56px !important; }

.kepsek-topbar { position: sticky; top: 0; z-index: 60; background: rgba(255,255,255,0.94); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border-bottom: 1px solid #e2e8f0; }
.kepsek-topbar-inner { max-width: 960px; margin: 0 auto; padding: 12px 16px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.kepsek-brand { display: flex; align-items: center; gap: 10px; }
.kepsek-brand img { width: 34px !important; height: 34px !important; max-width: 34px !important; max-height: 34px !important; object-fit: contain; flex-shrink: 0; }
.kepsek-brand-title { font-size: 0.96rem; font-weight: 800; color: #0f172a; line-height: 1.15; }
.kepsek-brand-sub { font-size: 0.75rem; color: #64748b; font-weight: 600; }

.kepsek-nav { display: flex; align-items: center; gap: 4px; background: #f1f5f9; padding: 4px; border-radius: 12px; overflow-x: auto; max-width: 100%; }
.kepsek-nav-btn { border: 0; background: transparent; color: #475569; font-family: inherit; font-size: 0.83rem; font-weight: 700; padding: 7px 13px; border-radius: 9px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; transition: all 0.15s ease; }
.kepsek-nav-btn:hover { color: #0f172a; }
.kepsek-nav-btn.active { background: #ffffff; color: #0f172a; box-shadow: 0 1px 3px rgba(15,23,42,0.08); }
.kepsek-count-dot { background: #ef4444; color: #ffffff; font-size: 0.7rem; font-weight: 800; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; display: inline-flex; align-items: center; justify-content: center; }

.kepsek-actions { display: flex; align-items: center; gap: 6px; }
.kepsek-icon-pill { border: 1px solid #e2e8f0; background: #ffffff; color: #334155; font-family: inherit; font-size: 0.8rem; font-weight: 600; padding: 6px 11px; border-radius: 9px; cursor: pointer; transition: background 0.15s ease; display: inline-flex; align-items: center; gap: 5px; }
.kepsek-icon-pill:hover { background: #f1f5f9; color: #0f172a; }
.kepsek-icon-pill:disabled { opacity: 0.65; cursor: wait; }

body.mode-kepsek #viewDashboard .stats-grid,
body.mode-kepsek #viewDashboard #dashChartsWrap,
body.mode-kepsek #viewDashboard > .grid-2 { display: none; }
body.mode-kepsek.kepsek-show-stats #viewDashboard .stats-grid { display: grid; margin-top: 16px; }
body.mode-kepsek.kepsek-show-stats #viewDashboard #dashChartsWrap { display: grid; }

.kepsek-hero { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 12px; margin-bottom: 18px; }
.kepsek-hero h2 { margin: 0; font-size: 1.3rem; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
.kepsek-hero p { margin: 3px 0 0; font-size: 0.86rem; color: #64748b; }

.kepsek-tabs-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin-bottom: 18px; }
@media (max-width: 640px) { .kepsek-tabs-grid { grid-template-columns: 1fr; } }
.kepsek-tab-card { text-align: left; background: #ffffff; border: 1.5px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; cursor: pointer; font-family: inherit; transition: all 0.15s ease; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.kepsek-tab-card:hover { border-color: #cbd5e1; }
.kepsek-tab-card.active { border-color: #0f172a; background: #ffffff; box-shadow: 0 4px 14px rgba(15,23,42,0.06); }
.kepsek-tab-label { font-size: 0.8rem; font-weight: 700; color: #64748b; display: block; }
.kepsek-tab-sub { font-size: 0.74rem; color: #94a3b8; display: block; margin-top: 2px; }
.kepsek-tab-num { font-size: 1.5rem; font-weight: 800; color: #0f172a; line-height: 1; }
.kepsek-tab-num.has-pending { color: #d97706; }

.kepsek-list { display: flex; flex-direction: column; gap: 12px; }
.kepsek-item { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px 20px; transition: border-color 0.15s ease; }
.kepsek-item:hover { border-color: #cbd5e1; }
.kepsek-item-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 8px; }
.kepsek-item-title { font-size: 1.02rem; font-weight: 800; color: #0f172a; }
.kepsek-item-meta { font-size: 0.83rem; color: #64748b; margin-top: 2px; }
.kepsek-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.kepsek-chip { font-size: 0.76rem; font-weight: 600; color: #334155; background: #f1f5f9; padding: 3px 10px; border-radius: 999px; }
.kepsek-details { margin-top: 10px; font-size: 0.84rem; color: #334155; }
.kepsek-details summary { cursor: pointer; font-weight: 700; color: #2563eb; list-style: none; display: inline-flex; align-items: center; gap: 5px; }
.kepsek-details summary::-webkit-details-marker { display: none; }
.kepsek-details-body { margin-top: 8px; padding: 10px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; line-height: 1.55; }
.kepsek-item-foot { margin-top: 14px; padding-top: 12px; border-top: 1px solid #f1f5f9; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; }
.kepsek-empty { text-align: center; background: #ffffff; border: 1px dashed #cbd5e1; border-radius: 14px; padding: 34px 20px; color: #64748b; }
.kepsek-empty strong { display: block; color: #0f172a; font-size: 0.98rem; margin-bottom: 4px; }
.kepsek-stats-toggle-row { margin-top: 18px; display: flex; justify-content: center; }

body.mode-kepsek .card { box-shadow: 0 1px 2px rgba(15,23,42,0.04) !important; border-color: #e2e8f0 !important; }
body.mode-kepsek #viewJadwal > .admin-only,
body.mode-kepsek #viewJadwal thead th.admin-only,
body.mode-kepsek #viewJadwal tbody td:nth-child(9),
body.mode-kepsek #viewJadwal .btn-lepas-pelatih,
body.mode-kepsek #viewJadwal .btn-pilih-tugaskan,
body.mode-kepsek #daftarRiwayatJurnal .btn-hapus-jurnal,
body.mode-kepsek #daftarRiwayatJurnal .btn-delete-jurnal,
body.mode-kepsek #subProgramLomba > .card.admin-only,
body.mode-kepsek #subDaftarPrestasi > .card.admin-only,
body.mode-kepsek #subProgramLomba table thead th.admin-only,
body.mode-kepsek #subProgramLomba table tbody td:nth-child(16),
body.mode-kepsek #subDaftarPrestasi table thead th.admin-only,
body.mode-kepsek #subDaftarPrestasi table tbody td:nth-child(8),
body.mode-kepsek #subPengajuanLomba > .card:first-child,
body.mode-kepsek #btnAjukanLombaMandiri,
body.mode-kepsek #listPengajuanLomba .btn-edit-pengajuan,
body.mode-kepsek #listPengajuanLomba .btn-hapus-pengajuan,
body.mode-kepsek #listPengajuanLomba .btn-ke-program-lomba,
body.mode-kepsek #listPengajuanLomba .btn-catat-prestasi-santri,
body.mode-kepsek #listPengajuanLomba table th:nth-child(6),
body.mode-kepsek #listPengajuanLomba table td:nth-child(6) { display: none !important; }
`;

let modulesInitialized = false;
let loginMode = 'pelatih';
let activeUser = null;
let activeProfile = null;
let isKepsekMode = false;
let isRefreshingAll = false;
let daftarPelatihCache = [];

// State khusus Pusat Persetujuan Kepala Sekolah
let kepsekTab = 'lomba_acc'; // 'lomba_acc' | 'lomba_selesai' | 'jurnal_acc'
let kepsekData = { lombaAcc: [], lombaSelesai: [], jurnalMenunggu: [] };

function deteksiModeKepsek(user, profile) {
  const jab = (user?.user_metadata?.jabatan || profile?.jabatan || '').trim();
  return profile?.role === 'admin' && /kepala\s*sekolah|pimpinan/i.test(jab);
}

function getIdentitasKepsek() {
  const jab = (activeUser?.user_metadata?.jabatan || activeProfile?.jabatan || '').trim();
  return {
    nama: activeProfile?.nama_lengkap || 'Kepala Sekolah',
    jabatan: jab || 'Kepala Sekolah'
  };
}

function formatRupiahRingkas(n) {
  const val = Number(n || 0);
  if (!val) return 'Gratis';
  return 'Rp ' + val.toLocaleString('id-ID');
}

function amanLink(url) {
  const u = (url || '').trim();
  if (!u) return '';
  return /^https?:\/\//i.test(u) ? u : 'https://' + u;
}

function ubahLabelKpi(valueId, labelBaru) {
  const valEl = $(valueId);
  const labelEl = valEl?.previousElementSibling;
  if (labelEl && labelEl.children.length === 0) {
    labelEl.textContent = labelBaru;
  }
}

function pastikanStyleGlobalRefresh() {
  if ($('globalRefreshStyle')) return;
  const st = document.createElement('style');
  st.id = 'globalRefreshStyle';
  st.textContent = GLOBAL_REFRESH_CSS;
  document.head.appendChild(st);
}

function pastikanStyleKepsek() {
  if ($('kepsekDynamicStyle')) return;
  const st = document.createElement('style');
  st.id = 'kepsekDynamicStyle';
  st.textContent = KEPSEK_MINIMAL_CSS;
  document.head.appendChild(st);
}

// ============================================================
// TOMBOL REFRESH DATA GLOBAL (ADMIN, PELATIH & KEPALA SEKOLAH)
// ============================================================
function pasangTombolRefreshTopbar() {
  pastikanStyleGlobalRefresh();
  if ($('btnGlobalRefresh')) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'btnGlobalRefresh';
  btn.className = 'btn btn-soft btn-sm global-refresh-btn';
  btn.title = 'Segarkan semua data terbaru dari server';
  btn.innerHTML = '<span class="global-refresh-icon" aria-hidden="true">🔄</span><span class="global-refresh-label">Segarkan</span>';
  btn.addEventListener('click', segarkanSemuaDataPortal);

  const btnSandi = $('btnTopbarGantiSandi');
  if (btnSandi && btnSandi.parentNode) {
    btnSandi.insertAdjacentElement('beforebegin', btn);
  } else {
    const topbarActions = document.querySelector('.topbar .inline-actions, .topbar-actions, .topbar');
    topbarActions?.appendChild(btn);
  }
}

async function segarkanSemuaDataPortal() {
  if (isRefreshingAll || !activeProfile) return;
  isRefreshingAll = true;

  const tombolRefresh = [$('btnGlobalRefresh'), $('btnKepsekGlobalRefresh')].filter(Boolean);
  tombolRefresh.forEach((b) => {
    b.disabled = true;
    b.classList.add('is-refreshing');
  });

  try {
    const tugas = [
      muatDashboardKPI(),
      muatDropdownEkskul(),
      muatRiwayat(),
      jadwalMod.muatJadwal(),
      muatProgramLomba(),
      muatDaftarPrestasi(),
      muatPengajuanLomba()
    ];

    if (isKepsekMode) {
      tugas.push(muatAntreanPersetujuanKepsek());
    } else if (activeProfile?.role === 'admin') {
      tugas.push(
        jadwalMod.muatMasterAdmin(),
        jadwalMod.muatAkunPelatihAdmin?.(),
        jadwalMod.muatPendaftaran()
      );
    }

    await Promise.all(tugas);
    showToast('Data terbaru berhasil dimuat!');
  } catch (err) {
    showToast('Sebagian data gagal dimuat: ' + (err?.message || 'periksa koneksi internet'));
  } finally {
    isRefreshingAll = false;
    tombolRefresh.forEach((b) => {
      b.disabled = false;
      b.classList.remove('is-refreshing');
    });
  }
}

// ============================================================
// MODE KHUSUS KEPALA SEKOLAH — HEADER & PUSAT PERSETUJUAN MINIMALIS
// ============================================================
function pasangHeaderMinimalisKepsek(user, profile) {
  pastikanStyleGlobalRefresh();
  pastikanStyleKepsek();
  const jab = (user?.user_metadata?.jabatan || profile?.jabatan || 'Kepala Sekolah').trim();
  const mainWrap = document.querySelector('.main-wrap');
  if (!mainWrap) return;

  let header = $('kepsekHeader');
  if (!header) {
    header = document.createElement('header');
    header.id = 'kepsekHeader';
    header.className = 'kepsek-topbar';
    header.innerHTML = `
      <div class="kepsek-topbar-inner">
        <div class="kepsek-brand">
          <img src="logo.png" alt="Logo Al-Andalus" width="34" height="34" style="width:34px; height:34px; object-fit:contain;" />
          <div>
            <div class="kepsek-brand-title" id="kepsekHeaderName">-</div>
            <div class="kepsek-brand-sub" id="kepsekHeaderRole">Kepala Sekolah</div>
          </div>
        </div>

        <nav class="kepsek-nav" aria-label="Menu Kepala Sekolah">
          <button type="button" class="kepsek-nav-btn active" data-kepsek-view="viewDashboard">
            <span>✓ Persetujuan</span>
            <span id="kepsekTotalBadge" class="kepsek-count-dot hidden">0</span>
          </button>
          <button type="button" class="kepsek-nav-btn" data-kepsek-view="viewBinaPrestasi">
            <span>🏆 Lomba &amp; Surat</span>
          </button>
          <button type="button" class="kepsek-nav-btn" data-kepsek-view="viewRiwayat">
            <span>🗂️ Rekap Jurnal</span>
          </button>
          <button type="button" class="kepsek-nav-btn" data-kepsek-view="viewJadwal">
            <span>📅 Jadwal</span>
          </button>
        </nav>

        <div class="kepsek-actions">
          <button type="button" id="btnKepsekGlobalRefresh" class="kepsek-icon-pill" title="Segarkan semua data terbaru">
            <span class="global-refresh-icon" aria-hidden="true">🔄</span><span class="global-refresh-label">Segarkan</span>
          </button>
          <button type="button" id="btnKepsekSandi" class="kepsek-icon-pill" title="Ganti Kata Sandi">🔑 Sandi</button>
          <button type="button" id="btnKepsekLogout" class="kepsek-icon-pill" title="Keluar">Keluar</button>
        </div>
      </div>
    `;
    mainWrap.prepend(header);

    header.querySelectorAll('[data-kepsek-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.kepsekView));
    });
    $('btnKepsekGlobalRefresh')?.addEventListener('click', segarkanSemuaDataPortal);
    $('btnKepsekSandi')?.addEventListener('click', bukaModalGantiSandi);
    $('btnKepsekLogout')?.addEventListener('click', async () => {
      await supabase.auth.signOut();
      location.reload();
    });
  }

  $('kepsekHeaderName').textContent = profile.nama_lengkap || 'Kepala Sekolah';
  $('kepsekHeaderRole').textContent = `${jab} • Al-Andalus`;
}

function pastikanHubPersetujuanKepsek() {
  const dash = $('viewDashboard');
  if (!dash) return null;

  let hub = $('kepsekApprovalHub');
  if (hub) return hub;

  hub = document.createElement('div');
  hub.id = 'kepsekApprovalHub';
  hub.innerHTML = `
    <div class="kepsek-hero">
      <div>
        <h2 id="kepsekGreeting">Pusat Persetujuan</h2>
        <p id="kepsekHeroSub">Fokus pada pengajuan lomba, penyelesaian hasil, dan validasi jurnal yang memerlukan keputusan Anda.</p>
      </div>
    </div>

    <div class="kepsek-tabs-grid">
      <button type="button" class="kepsek-tab-card active" data-ktab="lomba_acc">
        <div>
          <span class="kepsek-tab-label">ACC Pengajuan Lomba</span>
          <span class="kepsek-tab-sub">Menunggu persetujuan</span>
        </div>
        <span id="kCountLombaAcc" class="kepsek-tab-num">0</span>
      </button>

      <button type="button" class="kepsek-tab-card" data-ktab="lomba_selesai">
        <div>
          <span class="kepsek-tab-label">Selesaikan Lomba</span>
          <span class="kepsek-tab-sub">Hasil sudah dilaporkan</span>
        </div>
        <span id="kCountLombaSelesai" class="kepsek-tab-num">0</span>
      </button>

      <button type="button" class="kepsek-tab-card" data-ktab="jurnal_acc">
        <div>
          <span class="kepsek-tab-label">Validasi Jurnal Ekskul</span>
          <span class="kepsek-tab-sub">Jurnal pelatih menunggu</span>
        </div>
        <span id="kCountJurnalAcc" class="kepsek-tab-num">0</span>
      </button>
    </div>

    <div id="kepsekInboxBody" class="kepsek-list">
      <div class="kepsek-empty">Memuat antrean persetujuan...</div>
    </div>

    <div class="kepsek-stats-toggle-row">
      <button type="button" id="btnKepsekToggleStats" class="kepsek-icon-pill">
        📊 Tampilkan Ringkasan Statistik &amp; Grafik
      </button>
    </div>
  `;

  dash.prepend(hub);

  hub.querySelectorAll('[data-ktab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      kepsekTab = btn.dataset.ktab;
      hub.querySelectorAll('[data-ktab]').forEach((b) => b.classList.toggle('active', b.dataset.ktab === kepsekTab));
      renderKepsekInbox();
    });
  });

  $('btnKepsekToggleStats')?.addEventListener('click', () => {
    const shown = document.body.classList.toggle('kepsek-show-stats');
    $('btnKepsekToggleStats').textContent = shown
      ? '▲ Sembunyikan Statistik & Grafik'
      : '📊 Tampilkan Ringkasan Statistik & Grafik';
  });

  $('kepsekInboxBody')?.addEventListener('click', handleAksiPersetujuanKepsek);

  return hub;
}

async function muatAntreanPersetujuanKepsek() {
  if (!isKepsekMode) return;
  pastikanHubPersetujuanKepsek();

  const [{ data: lombaRows }, { data: jurnalRows }] = await Promise.all([
    supabase
      .from('pengajuan_lomba')
      .select(`
        *,
        pelatih:pelatih_id (nama_lengkap),
        ekskul:ekskul_id (nama_ekskul),
        peserta:pengajuan_lomba_peserta (nama_siswa, kelas, cabang_tanding, peran, status_hasil, capaian, bukti_url)
      `)
      .in('status', ['diajukan', 'hasil_dilaporkan'])
      .order('created_at', { ascending: false }),
    supabase
      .from('jurnal_kegiatan')
      .select('*, ekskul:ekskul_id (nama_ekskul), pelatih:pelatih_id (nama_lengkap)')
      .eq('status_validasi', 'menunggu')
      .order('tanggal', { ascending: false })
      .limit(30)
  ]);

  const lList = lombaRows || [];
  kepsekData = {
    lombaAcc: lList.filter((x) => x.status === 'diajukan'),
    lombaSelesai: lList.filter((x) => x.status === 'hasil_dilaporkan'),
    jurnalMenunggu: jurnalRows || []
  };

  if (kepsekTab === 'lomba_acc' && kepsekData.lombaAcc.length === 0) {
    if (kepsekData.lombaSelesai.length > 0) kepsekTab = 'lomba_selesai';
    else if (kepsekData.jurnalMenunggu.length > 0) kepsekTab = 'jurnal_acc';
  }

  const totalPending = kepsekData.lombaAcc.length + kepsekData.lombaSelesai.length + kepsekData.jurnalMenunggu.length;

  const setNum = (id, n) => {
    const el = $(id);
    if (!el) return;
    el.textContent = String(n);
    el.classList.toggle('has-pending', n > 0);
  };
  setNum('kCountLombaAcc', kepsekData.lombaAcc.length);
  setNum('kCountLombaSelesai', kepsekData.lombaSelesai.length);
  setNum('kCountJurnalAcc', kepsekData.jurnalMenunggu.length);

  const badgeTop = $('kepsekTotalBadge');
  if (badgeTop) {
    if (totalPending > 0) {
      badgeTop.textContent = String(totalPending);
      badgeTop.classList.remove('hidden');
    } else {
      badgeTop.classList.add('hidden');
    }
  }

  document.querySelectorAll('#kepsekApprovalHub [data-ktab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.ktab === kepsekTab);
  });

  renderKepsekInbox();
}

function renderKepsekInbox() {
  const body = $('kepsekInboxBody');
  if (!body) return;

  if (kepsekTab === 'lomba_acc') {
    const list = kepsekData.lombaAcc;
    if (list.length === 0) {
      body.innerHTML = `
        <div class="kepsek-empty">
          <strong>✓ Semua pengajuan lomba sudah ditinjau</strong>
          Tidak ada pengajuan lomba baru yang menunggu persetujuan saat ini.
        </div>
      `;
      return;
    }

    body.innerHTML = list.map((p) => {
      const peserta = p.peserta || [];
      const brosur = amanLink(p.brosur_url);
      const juknis = amanLink(p.link_juknis);
      const listSantriHtml = peserta.length > 0
        ? peserta.map((s, i) => `<div>${i + 1}. <strong>${escapeHtml(s.nama_siswa)}</strong> (${escapeHtml(s.kelas || '-')})${s.cabang_tanding ? ` — ${escapeHtml(s.cabang_tanding)}` : ''}</div>`).join('')
        : '<div class="muted">Belum ada daftar santri dilampirkan.</div>';

      return `
        <article class="kepsek-item">
          <div class="kepsek-item-head">
            <div>
              <div class="kepsek-item-title">${escapeHtml(p.nama_lomba)}</div>
              <div class="kepsek-item-meta">
                ${escapeHtml(p.penyelenggara)} &bull; Pengaju: <strong>${escapeHtml(p.pelatih?.nama_lengkap || '-')}</strong>${p.ekskul?.nama_ekskul ? ` (${escapeHtml(p.ekskul.nama_ekskul)})` : ''}
              </div>
            </div>
            <span class="badge badge-menunggu">Menunggu ACC</span>
          </div>

          <div class="kepsek-chips">
            <span class="kepsek-chip">${escapeHtml(p.jenjang || 'SMA')}</span>
            <span class="kepsek-chip">${escapeHtml(p.tingkat || 'Kabupaten/Kota')}</span>
            <span class="kepsek-chip">${escapeHtml(p.mode_pelaksanaan || 'Offline')}</span>
            ${p.tanggal_pelaksanaan ? `<span class="kepsek-chip">📅 ${escapeHtml(formatTanggalSingkatID(p.tanggal_pelaksanaan))}</span>` : ''}
            <span class="kepsek-chip">💰 ${escapeHtml(formatRupiahRingkas(p.estimasi_biaya))}</span>
            <span class="kepsek-chip">👥 ${peserta.length} Santri</span>
          </div>

          ${p.catatan_pelatih ? `<p class="muted" style="margin:8px 0 0; font-size:0.84rem;">"${escapeHtml(p.catatan_pelatih)}"</p>` : ''}

          <details class="kepsek-details">
            <summary>Lihat daftar santri delegasi (${peserta.length}) ▾</summary>
            <div class="kepsek-details-body">${listSantriHtml}</div>
          </details>

          <div class="kepsek-item-foot">
            <div class="inline-actions">
              ${brosur ? `<a href="${escapeHtml(brosur)}" target="_blank" rel="noopener" class="kepsek-icon-pill" style="text-decoration:none;">📎 Brosur ↗</a>` : ''}
              ${juknis ? `<a href="${escapeHtml(juknis)}" target="_blank" rel="noopener" class="kepsek-icon-pill" style="text-decoration:none;">🔗 Link ↗</a>` : ''}
            </div>
            <div class="inline-actions">
              <button type="button" class="btn btn-success btn-sm btn-k-review-lomba" data-id="${p.id}" data-aksi="disetujui">✓ Setujui (ACC)</button>
              <button type="button" class="btn btn-ghost btn-sm btn-k-review-lomba" data-id="${p.id}" data-aksi="revisi">↩️ Revisi</button>
              <button type="button" class="btn btn-danger btn-sm btn-k-review-lomba" data-id="${p.id}" data-aksi="ditolak">✕ Tolak</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
    return;
  }

  if (kepsekTab === 'lomba_selesai') {
    const list = kepsekData.lombaSelesai;
    if (list.length === 0) {
      body.innerHTML = `
        <div class="kepsek-empty">
          <strong>✓ Tidak ada laporan hasil yang menunggu penyelesaian</strong>
          Laporan hasil dari pelatih akan otomatis muncul di sini untuk Anda sahkan ke arsip prestasi.
        </div>
      `;
      return;
    }

    body.innerHTML = list.map((p) => {
      const peserta = p.peserta || [];
      const bukti = amanLink(p.hasil_bukti_url);
      let ringkasHasil = '';
      if (p.hasil_tipe === 'individu') {
        const juara = peserta.filter((s) => s.status_hasil === 'juara' && (s.capaian || '').trim());
        ringkasHasil = juara.length > 0
          ? juara.map((s) => `🏆 <strong>${escapeHtml(s.nama_siswa)}</strong> (${escapeHtml(s.kelas || '-')}) — ${escapeHtml(s.capaian)}`).join('<br/>')
          : '📋 Berpartisipasi (belum meraih juara)';
      } else {
        ringkasHasil = p.hasil_meraih_prestasi
          ? `🏆 <strong>${escapeHtml(p.hasil_nama_tim || 'Tim Al-Andalus')}</strong> — ${escapeHtml(p.hasil_capaian_tim || 'Meraih Prestasi')} <span class="muted">(1 baris tim di Form 03.08)</span>`
          : '📋 Berpartisipasi (belum meraih juara)';
      }

      return `
        <article class="kepsek-item">
          <div class="kepsek-item-head">
            <div>
              <div class="kepsek-item-title">${escapeHtml(p.nama_lomba)}</div>
              <div class="kepsek-item-meta">
                ${escapeHtml(p.penyelenggara)} &bull; Pelatih: <strong>${escapeHtml(p.pelatih?.nama_lengkap || '-')}</strong> (${escapeHtml(p.jenjang || '-')})
              </div>
            </div>
            <span class="badge badge-menunggu">Hasil Dilaporkan</span>
          </div>

          <div style="margin-top:10px; padding:10px 12px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; font-size:0.86rem; color:#0f172a; line-height:1.5;">
            ${ringkasHasil}
            ${p.hasil_evaluasi ? `<div class="muted" style="margin-top:5px; font-size:0.82rem;">Evaluasi: ${escapeHtml(p.hasil_evaluasi)}</div>` : ''}
          </div>

          <div class="kepsek-item-foot">
            <div class="inline-actions">
              ${bukti ? `<a href="${escapeHtml(bukti)}" target="_blank" rel="noopener" class="kepsek-icon-pill" style="text-decoration:none;">🏆 Bukti Sertifikat/Piala ↗</a>` : '<span class="muted" style="font-size:0.8rem;">Tanpa lampiran bukti</span>'}
            </div>
            <div class="inline-actions">
              <button type="button" class="btn btn-success btn-sm btn-k-selesai-lomba" data-id="${p.id}">🏁 Selesaikan &amp; Arsipkan</button>
              <button type="button" class="btn btn-ghost btn-sm btn-k-kembali-hasil" data-id="${p.id}">↩️ Minta Lengkapi</button>
            </div>
          </div>
        </article>
      `;
    }).join('');
    return;
  }

  const jList = kepsekData.jurnalMenunggu;
  if (jList.length === 0) {
    body.innerHTML = `
      <div class="kepsek-empty">
        <strong>✓ Semua jurnal latihan sudah tervalidasi</strong>
        Tidak ada jurnal pelatih yang menunggu persetujuan.
      </div>
    `;
    return;
  }

  body.innerHTML = jList.map((j) => {
    const foto = amanLink(j.foto_url || j.foto_drive_url || j.url_foto || '');
    return `
      <article class="kepsek-item">
        <div class="kepsek-item-head">
          <div>
            <div class="kepsek-item-title">${escapeHtml(j.ekskul?.nama_ekskul || 'Ekstrakurikuler')}</div>
            <div class="kepsek-item-meta">
              ${escapeHtml(formatTanggalSingkatID(j.tanggal))} &bull; Pelatih: <strong>${escapeHtml(j.pelatih?.nama_lengkap || '-')}</strong>
            </div>
          </div>
          <span class="badge badge-menunggu">Hadir ${Math.round(Number(j.persentase_hadir || 0))}%</span>
        </div>

        <div style="margin-top:8px; font-size:0.85rem; color:#334155;">
          <strong>Materi:</strong> ${escapeHtml(j.materi || '-')}
          ${j.kegiatan ? `<div class="muted" style="margin-top:2px;">Kegiatan: ${escapeHtml(j.kegiatan)}</div>` : ''}
        </div>

        <div class="kepsek-item-foot">
          <div class="inline-actions">
            ${foto ? `<a href="${escapeHtml(foto)}" target="_blank" rel="noopener" class="kepsek-icon-pill" style="text-decoration:none;">📷 Lihat Foto ↗</a>` : ''}
            <button type="button" class="kepsek-icon-pill btn-k-buka-rekap">Detail di Rekap →</button>
          </div>
          <div class="inline-actions">
            <button type="button" class="btn btn-success btn-sm btn-k-val-jurnal" data-id="${j.id}" data-aksi="disetujui">✓ Setujui</button>
            <button type="button" class="btn btn-danger btn-sm btn-k-val-jurnal" data-id="${j.id}" data-aksi="ditolak">✕ Tolak</button>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

async function handleAksiPersetujuanKepsek(e) {
  const btnBukaRekap = e.target.closest('.btn-k-buka-rekap');
  if (btnBukaRekap) {
    switchView('viewRiwayat');
    return;
  }

  const btnLomba = e.target.closest('.btn-k-review-lomba');
  if (btnLomba) {
    const id = Number(btnLomba.dataset.id);
    const aksi = btnLomba.dataset.aksi;
    const p = kepsekData.lombaAcc.find((x) => x.id === id);
    if (!p) return;

    let catatan = '';
    if (aksi === 'revisi' || aksi === 'ditolak') {
      const msg = aksi === 'revisi' ? 'Tulis catatan perbaikan untuk pelatih (wajib):' : 'Alasan penolakan (opsional):';
      const val = prompt(msg, '');
      if (val === null) return;
      if (aksi === 'revisi' && !val.trim()) return alert('Catatan revisi wajib diisi.');
      catatan = val.trim();
    } else {
      const val = prompt(`Setujui (ACC) "${p.nama_lomba}"?\nTambahkan catatan singkat (opsional):`, '');
      if (val === null) return;
      catatan = val.trim();
    }

    const rev = getIdentitasKepsek();
    btnLomba.disabled = true;
    const { error } = await supabase
      .from('pengajuan_lomba')
      .update({
        status: aksi,
        catatan_admin: catatan || null,
        reviewed_by: activeProfile.id,
        reviewed_at: new Date().toISOString(),
        reviewed_by_name: rev.nama,
        reviewed_by_jabatan: rev.jabatan,
        updated_at: new Date().toISOString()
      })
      .eq('id', id);

    if (error) {
      btnLomba.disabled = false;
      return alert('Gagal memperbarui status: ' + error.message);
    }

    showToast(`"${p.nama_lomba}" berhasil diperbarui (${aksi}) oleh ${rev.nama}.`);
    await Promise.all([muatAntreanPersetujuanKepsek(), muatPengajuanLomba(), muatDashboardKPI()]);
    return;
  }

  const btnSelesai = e.target.closest('.btn-k-selesai-lomba');
  if (btnSelesai) {
    const id = Number(btnSelesai.dataset.id);
    const p = kepsekData.lombaSelesai.find((x) => x.id === id);
    if (!p) return;

    const catatan = prompt(`Selesaikan & arsipkan "${p.nama_lomba}"?\nData prestasi akan otomatis masuk Daftar Prestasi (03.08).\n\nCatatan penutup (opsional):`, '');
    if (catatan === null) return;

    const rev = getIdentitasKepsek();
    btnSelesai.disabled = true;
    btnSelesai.textContent = 'Menyelesaikan...';

    const { data: hasil, error } = await supabase.rpc('admin_selesaikan_pengajuan_lomba', {
      p_pengajuan_id: id,
      p_catatan: catatan.trim() || null,
      p_penyelesai_nama: rev.nama,
      p_penyelesai_jabatan: rev.jabatan
    });

    if (error) {
      btnSelesai.disabled = false;
      btnSelesai.textContent = '🏁 Selesaikan & Arsipkan';
      return alert('Gagal menyelesaikan lomba: ' + error.message);
    }

    const jml = Number(hasil?.jumlah_prestasi_0308 || 0);
    showToast(jml > 0 ? `Selesai! ${jml} baris prestasi otomatis masuk Form 03.08.` : `"${p.nama_lomba}" ditandai Selesai.`);
    await Promise.all([muatAntreanPersetujuanKepsek(), muatPengajuanLomba(), muatDaftarPrestasi(), muatDashboardKPI()]);
    return;
  }

  const btnKembali = e.target.closest('.btn-k-kembali-hasil');
  if (btnKembali) {
    const id = Number(btnKembali.dataset.id);
    const catatan = prompt('Tulis catatan bagian laporan hasil yang perlu dilengkapi pelatih (wajib):', '');
    if (catatan === null) return;
    if (!catatan.trim()) return alert('Catatan wajib diisi.');

    const rev = getIdentitasKepsek();
    const { error } = await supabase.rpc('admin_kembalikan_laporan_hasil', {
      p_pengajuan_id: id,
      p_catatan: catatan.trim(),
      p_reviewer_nama: rev.nama,
      p_reviewer_jabatan: rev.jabatan
    });
    if (error) return alert('Gagal mengembalikan laporan: ' + error.message);

    showToast('Laporan hasil dikembalikan ke pelatih untuk dilengkapi.');
    await Promise.all([muatAntreanPersetujuanKepsek(), muatPengajuanLomba()]);
    return;
  }

  const btnJurnal = e.target.closest('.btn-k-val-jurnal');
  if (btnJurnal) {
    const id = Number(btnJurnal.dataset.id);
    const aksi = btnJurnal.dataset.aksi;
    if (aksi === 'ditolak' && !confirm('Tolak jurnal kegiatan ini?')) return;

    btnJurnal.disabled = true;
    const { error } = await supabase
      .from('jurnal_kegiatan')
      .update({ status_validasi: aksi })
      .eq('id', id);

    if (error) {
      btnJurnal.disabled = false;
      return alert('Gagal memvalidasi jurnal: ' + error.message);
    }

    showToast(aksi === 'disetujui' ? 'Jurnal berhasil disetujui!' : 'Jurnal ditolak.');
    await Promise.all([muatAntreanPersetujuanKepsek(), muatRiwayat(), muatDashboardKPI()]);
  }
}

function terapkanModeKepsekUI(user, profile) {
  const jab = (user?.user_metadata?.jabatan || profile?.jabatan || '').trim();
  isKepsekMode = deteksiModeKepsek(user, profile);

  document.body.classList.toggle('mode-kepsek', isKepsekMode);
  document.body.classList.remove('kepsek-show-stats');
  $('userRoleBadge').textContent = jab || profile.role;

  if (!isKepsekMode) {
    $('kepsekHeader')?.remove();
    $('kepsekApprovalHub')?.remove();
    return;
  }

  pasangHeaderMinimalisKepsek(user, profile);
  pastikanHubPersetujuanKepsek();
  if ($('kepsekGreeting')) {
    $('kepsekGreeting').textContent = `Pusat Persetujuan — ${profile.nama_lengkap}`;
  }
}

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
      hintEl.style.color = '#059669';
      hintEl.classList.remove('hidden');
    } else if (aktif) {
      hintEl.textContent = `Ditemukan ${filtered.length} nama cocok — silakan pilih di bawah.`;
      hintEl.style.color = '#2563eb';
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
  if (isKepsekMode && (viewId === 'viewInputJurnal' || viewId === 'viewPendaftaran')) {
    viewId = 'viewDashboard';
  }

  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === viewId));
  document.querySelectorAll('[data-kepsek-view]').forEach((n) => n.classList.toggle('active', n.dataset.kepsekView === viewId));
  document.querySelectorAll('.view-section').forEach((sec) => {
    const show = sec.id === viewId;
    sec.classList.toggle('active', show);
    sec.classList.toggle('hidden', !show);
  });

  const [title, subtitle] = VIEW_META[viewId] || ['Portal Ekstrakurikuler', ''];
  $('pageTitle').textContent = title;
  $('pageSubtitle').textContent = (viewId === 'viewDashboard' && activeProfile?.role !== 'admin')
    ? 'Ringkasan ekskul yang diampu, santri binaan & jurnal latihan Anda'
    : subtitle;

  if (viewId === 'viewDashboard' && isKepsekMode) {
    muatAntreanPersetujuanKepsek();
  }

  if (viewId === 'viewJadwal' && activeProfile?.role === 'admin' && !isKepsekMode) {
    jadwalMod.muatAkunPelatihAdmin?.();
  }

  if (viewId === 'viewBinaPrestasi') {
    if (isKepsekMode) {
      const btnTab = $('viewBinaPrestasi')?.querySelector('[data-subtab="subPengajuanLomba"]');
      btnTab?.click();
    } else {
      muatPengajuanLomba();
    }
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

// ============================================================
// VISUALISASI GRAFIK DASHBOARD
// ============================================================
function pastikanContainerGrafikDashboard() {
  let wrap = $('dashChartsWrap');
  if (wrap) return wrap;

  const dash = $('viewDashboard');
  if (!dash) return null;

  wrap = document.createElement('div');
  wrap.id = 'dashChartsWrap';
  wrap.className = 'grid-2';
  wrap.innerHTML = `
    <div class="card">
      <div class="card-head" style="margin-bottom:12px;">
        <div>
          <h2 style="color:#1e3a8a;">📊 Kehadiran per Cabang Ekskul</h2>
          <p id="dashChartPeriodeLabel" class="muted">Rata-rata kehadiran santri bulan ini</p>
        </div>
        <span id="dashChartTotalSesi" class="badge badge-disetujui">0 Sesi</span>
      </div>
      <div id="dashBarEkskulBody">
        <p class="empty-state">Memuat grafik...</p>
      </div>
    </div>

    <div class="card">
      <div class="card-head" style="margin-bottom:12px;">
        <div>
          <h2 style="color:#1e3a8a;">🎯 Validasi Jurnal &amp; Proporsi Jenjang</h2>
          <p class="muted">Distribusi status jurnal bulan ini &amp; cabang SMP vs SMA</p>
        </div>
      </div>
      <div id="dashDonutStatusBody">
        <p class="empty-state">Memuat statistik...</p>
      </div>
    </div>
  `;

  const statsGrid = dash.querySelector('.stats-grid');
  if (statsGrid && statsGrid.parentNode === dash) {
    statsGrid.insertAdjacentElement('afterend', wrap);
  } else {
    dash.appendChild(wrap);
  }
  return wrap;
}

function deteksiJenjangItem(ekskulObj) {
  const j = String(ekskulObj?.jenjang || '').toUpperCase().trim();
  if (j === 'SMP') return 'SMP';
  if (j === 'SMA') return 'SMA';
  const nm = String(ekskulObj?.nama_ekskul || '');
  if (/\(smp\)/i.test(nm)) return 'SMP';
  if (/\(sma\)/i.test(nm)) return 'SMA';
  return 'Lainnya';
}

function renderDashboardCharts(jurnalBulan, ekskulAktif, ym, isAdminRole = true) {
  if (!pastikanContainerGrafikDashboard()) return;

  const [yStr, mStr] = (ym || getTodayISO().slice(0, 7)).split('-');
  const labelPeriode = `${BULAN_NAMA_ID[Number(mStr) - 1] || mStr} ${yStr}`;
  if ($('dashChartPeriodeLabel')) {
    $('dashChartPeriodeLabel').textContent = isAdminRole
      ? `Rata-rata kehadiran santri periode ${labelPeriode}`
      : `Rata-rata kehadiran santri binaan Anda periode ${labelPeriode}`;
  }
  if ($('dashChartTotalSesi')) {
    $('dashChartTotalSesi').textContent = `${jurnalBulan.length} Sesi`;
  }

  const barWrap = $('dashBarEkskulBody');
  if (barWrap) {
    if (jurnalBulan.length === 0) {
      barWrap.innerHTML = `<p class="empty-state">Belum ada sesi latihan tercatat di bulan ${escapeHtml(labelPeriode)}.</p>`;
    } else {
      const grouped = new Map();
      for (const j of jurnalBulan) {
        const nama = j.ekskul?.nama_ekskul || 'Ekskul Lainnya';
        if (!grouped.has(nama)) grouped.set(nama, { nama, totalPersen: 0, sesi: 0 });
        const g = grouped.get(nama);
        g.totalPersen += Number(j.persentase_hadir || 0);
        g.sesi += 1;
      }

      const items = Array.from(grouped.values())
        .map((g) => ({ ...g, rata: Math.round(g.totalPersen / g.sesi) }))
        .sort((a, b) => b.rata - a.rata || b.sesi - a.sesi)
        .slice(0, 8);

      barWrap.innerHTML = `
        <div style="display:flex; flex-direction:column; gap:11px;">
          ${items.map((item, idx) => {
            const bg = BAR_GRADIENTS[idx % BAR_GRADIENTS.length];
            const pct = Math.max(4, Math.min(100, item.rata));
            return `
              <div>
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px; font-size:0.84rem;">
                  <span style="font-weight:700; color:#1e293b; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(item.nama)}</span>
                  <span style="white-space:nowrap; font-size:0.8rem; color:#475569;">
                    <strong style="color:#1d4ed8;">${item.rata}%</strong>
                    <span class="muted">(${item.sesi} sesi)</span>
                  </span>
                </div>
                <div style="height:10px; background:#e6effc; border-radius:999px; overflow:hidden;">
                  <div style="width:${pct}%; height:100%; background:${bg}; border-radius:999px; transition:width 0.35s ease;"></div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }
  }

  const donutWrap = $('dashDonutStatusBody');
  if (donutWrap) {
    const disetujui = jurnalBulan.filter((j) => j.status_validasi === 'disetujui').length;
    const menunggu = jurnalBulan.filter((j) => j.status_validasi === 'menunggu').length;
    const ditolak = jurnalBulan.filter((j) => j.status_validasi === 'ditolak').length;
    const totalJurnal = jurnalBulan.length;

    const r = 42;
    const circ = 2 * Math.PI * r;
    const seg1 = totalJurnal > 0 ? (disetujui / totalJurnal) * circ : 0;
    const seg2 = totalJurnal > 0 ? (menunggu / totalJurnal) * circ : 0;
    const seg3 = totalJurnal > 0 ? (ditolak / totalJurnal) * circ : 0;

    let jmlSmp = 0;
    let jmlSma = 0;
    let jmlLain = 0;
    for (const e of ekskulAktif) {
      const jj = deteksiJenjangItem(e);
      if (jj === 'SMP') jmlSmp++;
      else if (jj === 'SMA') jmlSma++;
      else jmlLain++;
    }
    const totalUnit = Math.max(1, jmlSmp + jmlSma + jmlLain);
    const pctSmp = Math.round((jmlSmp / totalUnit) * 100);
    const pctSma = Math.round((jmlSma / totalUnit) * 100);

    const daftarChipEkskul = !isAdminRole && ekskulAktif.length > 0
      ? `<div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:8px;">
          ${ekskulAktif.map((e) => `<span class="chip" style="font-size:0.74rem;">${escapeHtml(e.nama_ekskul)}</span>`).join('')}
        </div>`
      : '';

    donutWrap.innerHTML = `
      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:18px; margin-bottom:16px;">
        <div style="position:relative; width:112px; height:112px; flex-shrink:0;">
          <svg viewBox="0 0 110 110" width="112" height="112" style="transform:rotate(-90deg);">
            <circle cx="55" cy="55" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="14"></circle>
            ${seg1 > 0 ? `<circle cx="55" cy="55" r="${r}" fill="none" stroke="#10b981" stroke-width="14" stroke-dasharray="${seg1.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="0"></circle>` : ''}
            ${seg2 > 0 ? `<circle cx="55" cy="55" r="${r}" fill="none" stroke="#f59e0b" stroke-width="14" stroke-dasharray="${seg2.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-seg1).toFixed(1)}"></circle>` : ''}
            ${seg3 > 0 ? `<circle cx="55" cy="55" r="${r}" fill="none" stroke="#ef4444" stroke-width="14" stroke-dasharray="${seg3.toFixed(1)} ${circ.toFixed(1)}" stroke-dashoffset="${(-(seg1 + seg2)).toFixed(1)}"></circle>` : ''}
          </svg>
          <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
            <strong style="font-size:1.3rem; line-height:1.1; color:#1e3a8a;">${totalJurnal}</strong>
            <span style="font-size:0.7rem; color:#64748b; font-weight:700;">SESI</span>
          </div>
        </div>

        <div style="flex:1; min-width:160px; display:flex; flex-direction:column; gap:8px;">
          <div style="display:flex; justify-content:space-between; align-items:center; background:#ecfdf5; border:1px solid #a7f3d0; border-radius:9px; padding:6px 10px; font-size:0.84rem;">
            <span style="display:inline-flex; align-items:center; gap:7px; font-weight:700; color:#065f46;">
              <span style="width:10px; height:10px; border-radius:50%; background:#10b981;"></span>Disetujui
            </span>
            <strong style="color:#047857;">${disetujui}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; background:#fffbeb; border:1px solid #fde68a; border-radius:9px; padding:6px 10px; font-size:0.84rem;">
            <span style="display:inline-flex; align-items:center; gap:7px; font-weight:700; color:#92400e;">
              <span style="width:10px; height:10px; border-radius:50%; background:#f59e0b;"></span>Menunggu
            </span>
            <strong style="color:#b45309;">${menunggu}</strong>
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; background:#fef2f2; border:1px solid #fecaca; border-radius:9px; padding:6px 10px; font-size:0.84rem;">
            <span style="display:inline-flex; align-items:center; gap:7px; font-weight:700; color:#991b1b;">
              <span style="width:10px; height:10px; border-radius:50%; background:#ef4444;"></span>Ditolak
            </span>
            <strong style="color:#dc2626;">${ditolak}</strong>
          </div>
        </div>
      </div>

      <div style="border-top:1px dashed #dbe6f5; padding-top:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; font-size:0.82rem; margin-bottom:6px;">
          <span style="font-weight:700; color:#334155;">${isAdminRole ? 'Sebaran Cabang Ekskul Aktif' : 'Cabang Ekskul yang Anda Ampu'}</span>
          <span class="muted">
            <strong style="color:#0284c7;">SMP: ${jmlSmp}</strong> &bull;
            <strong style="color:#059669;">SMA: ${jmlSma}</strong>
            ${jmlLain > 0 ? ` &bull; <strong>Lainnya: ${jmlLain}</strong>` : ''}
          </span>
        </div>
        <div style="display:flex; height:11px; border-radius:999px; overflow:hidden; background:#e2e8f0; gap:2px;">
          ${jmlSmp > 0 ? `<div style="width:${pctSmp}%; background:linear-gradient(90deg, #0284c7, #38bdf8);" title="SMP: ${jmlSmp} cabang"></div>` : ''}
          ${jmlSma > 0 ? `<div style="width:${pctSma}%; background:linear-gradient(90deg, #059669, #34d399);" title="SMA: ${jmlSma} cabang"></div>` : ''}
          ${jmlLain > 0 ? `<div style="flex:1; background:#a78bfa;" title="Lainnya: ${jmlLain} cabang"></div>` : ''}
        </div>
        ${daftarChipEkskul}
      </div>
    `;
  }
}

async function muatDashboardKPI() {
  const ym = getTodayISO().slice(0, 7);
  const { start, end } = getMonthRange(ym);
  const isAdminRole = activeProfile?.role === 'admin';

  let eList = [];
  let jumlahSantri = 0;
  let cLomba = 0;
  let cPrestasi = 0;
  let jList = [];
  let recent = [];

  if (isAdminRole) {
    ubahLabelKpi('kpiEkskul', 'EKSKUL AKTIF');
    ubahLabelKpi('kpiSantri', 'TOTAL SANTRI');

    const [
      { data: ekskulAktif },
      { count: cntSiswa },
      { count: cntLomba },
      { count: cntPrestasi },
      { data: jurnalBulan },
      { data: recentRows }
    ] = await Promise.all([
      supabase.from('ekskul').select('id, nama_ekskul, jenjang').eq('aktif', true),
      supabase.from('siswa').select('id', { count: 'exact', head: true }).eq('aktif', true),
      supabase.from('program_perlombaan').select('id', { count: 'exact', head: true }),
      supabase.from('prestasi_santri').select('id', { count: 'exact', head: true }),
      supabase.from('jurnal_kegiatan').select('status_validasi, persentase_hadir, ekskul:ekskul_id (nama_ekskul, jenjang)').gte('tanggal', start).lte('tanggal', end),
      supabase.from('jurnal_kegiatan').select('tanggal, materi, status_validasi, ekskul:ekskul_id (nama_ekskul), pelatih:pelatih_id (nama_lengkap)').order('created_at', { ascending: false }).limit(5)
    ]);

    eList = ekskulAktif || [];
    jumlahSantri = cntSiswa ?? 0;
    cLomba = cntLomba ?? 0;
    cPrestasi = cntPrestasi ?? 0;
    jList = jurnalBulan || [];
    recent = recentRows || [];
  } else {
    ubahLabelKpi('kpiEkskul', 'EKSKUL DIAMPU');
    ubahLabelKpi('kpiSantri', 'SANTRI DIAMPU');
    if ($('pageSubtitle') && $('viewDashboard')?.classList.contains('active')) {
      $('pageSubtitle').textContent = 'Ringkasan ekskul yang diampu, santri binaan & jurnal latihan Anda';
    }

    const pelatihId = activeProfile.id;
    const [
      { data: epRows },
      { count: cntLomba },
      { count: cntPrestasi },
      { data: jurnalBulan },
      { data: recentRows }
    ] = await Promise.all([
      supabase
        .from('ekskul_pelatih')
        .select('ekskul:ekskul_id (id, nama_ekskul, jenjang, aktif)')
        .eq('pelatih_id', pelatihId),
      supabase.from('program_perlombaan').select('id', { count: 'exact', head: true }),
      supabase.from('prestasi_santri').select('id', { count: 'exact', head: true }),
      supabase
        .from('jurnal_kegiatan')
        .select('status_validasi, persentase_hadir, ekskul:ekskul_id (nama_ekskul, jenjang)')
        .eq('pelatih_id', pelatihId)
        .gte('tanggal', start)
        .lte('tanggal', end),
      supabase
        .from('jurnal_kegiatan')
        .select('tanggal, materi, status_validasi, ekskul:ekskul_id (nama_ekskul), pelatih:pelatih_id (nama_lengkap)')
        .eq('pelatih_id', pelatihId)
        .order('created_at', { ascending: false })
        .limit(5)
    ]);

    eList = (epRows || [])
      .map((x) => x.ekskul)
      .filter((e) => e && e.aktif === true);

    const ekskulIds = eList.map((e) => e.id);
    if (ekskulIds.length > 0) {
      const [{ data: anggotaRows }, { data: siswaAktifRows }] = await Promise.all([
        supabase
          .from('anggota_ekskul')
          .select('siswa_id')
          .in('ekskul_id', ekskulIds)
          .eq('aktif', true),
        supabase
          .from('siswa')
          .select('id')
          .eq('aktif', true)
      ]);

      const aktifSet = new Set((siswaAktifRows || []).map((s) => Number(s.id)));
      const santriUnik = new Set();
      for (const a of anggotaRows || []) {
        const sid = Number(a.siswa_id);
        if (aktifSet.has(sid)) santriUnik.add(sid);
      }
      jumlahSantri = santriUnik.size;
    }

    cLomba = cntLomba ?? 0;
    cPrestasi = cntPrestasi ?? 0;
    jList = jurnalBulan || [];
    recent = recentRows || [];
  }

  const menunggu = jList.filter((j) => j.status_validasi === 'menunggu').length;
  const rataHadir = jList.length > 0
    ? Math.round(jList.reduce((acc, j) => acc + Number(j.persentase_hadir || 0), 0) / jList.length)
    : 0;

  $('kpiEkskul').textContent = eList.length;
  $('kpiSantri').textContent = jumlahSantri;
  $('kpiHadir').textContent = `${rataHadir}%`;
  $('kpiMenunggu').textContent = menunggu;
  $('kpiLomba').textContent = cLomba;
  $('kpiPrestasi').textContent = cPrestasi;

  renderDashboardCharts(jList, eList, ym, isAdminRole);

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
  $('userAvatarInitial').textContent = (profile.nama_lengkap || 'U').charAt(0).toUpperCase();

  const isAdmin = profile.role === 'admin';
  document.querySelectorAll('.admin-only').forEach((el) => {
    // Jangan ikut membuka section halaman lain (seperti #viewPendaftaran) di bawah Dashboard
    if (el.classList.contains('view-section')) return;
    el.classList.toggle('hidden', !isAdmin);
  });

  // Pastikan hanya viewDashboard yang tampil saat baru masuk
  document.querySelectorAll('.view-section').forEach((sec) => {
    const show = sec.id === 'viewDashboard';
    sec.classList.toggle('active', show);
    sec.classList.toggle('hidden', !show);
  });

  pasangTombolRefreshTopbar();
  terapkanModeKepsekUI(user, profile);

  const banner = $('bannerGantiSandi');
  if (banner) {
    const perluGanti = !isAdmin && !profile.sudah_ganti_sandi;
    banner.classList.toggle('hidden', !perluGanti);
  }

  if (!modulesInitialized) {
    initJurnalModule({ user, profile, onDataChanged: async () => { await muatDashboardKPI(); if (isKepsekMode) await muatAntreanPersetujuanKepsek(); } });
    jadwalMod.initJadwalModule({
      profile,
      onMasterChanged: async () => {
        await muatDropdownEkskul();
        await muatDashboardKPI();
      }
    });
    initPengajuanLombaModule({ profile, onDataChanged: async () => { await muatDashboardKPI(); if (isKepsekMode) await muatAntreanPersetujuanKepsek(); } });
    initBinaPrestasiModule({ profile, onDataChanged: muatDashboardKPI });
    modulesInitialized = true;
  }

  if (!isKepsekMode) {
    deteksiLokasiGPS();
  }

  const tugasMuat = [
    muatDashboardKPI(),
    muatDropdownEkskul(),
    muatRiwayat(),
    jadwalMod.muatJadwal(),
    muatProgramLomba(),
    muatDaftarPrestasi(),
    muatPengajuanLomba()
  ];

  if (isKepsekMode) {
    tugasMuat.push(muatAntreanPersetujuanKepsek());
  } else if (isAdmin) {
    tugasMuat.push(
      jadwalMod.muatMasterAdmin(),
      jadwalMod.muatAkunPelatihAdmin?.(),
      jadwalMod.muatPendaftaran()
    );
  }

  await Promise.all(tugasMuat);
}

function tampilkanLogin() {
  document.body.classList.remove('mode-kepsek', 'kepsek-show-stats');
  isKepsekMode = false;
  $('kepsekHeader')?.remove();
  $('kepsekApprovalHub')?.remove();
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
    alert('Untuk reset kata sandi Admin / Kepala Sekolah, silakan hubungi Admin Bina Prestasi atau ubah lewat Supabase.');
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
    infoEl.style.color = '#059669';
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
    showToast('Kata sandi berhasil diperbarui!');

    if (activeProfile?.role === 'admin' && !isKepsekMode) {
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
      : 'Silakan masukkan email admin / kepala sekolah.';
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
