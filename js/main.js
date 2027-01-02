import { supabase, $, showToast, escapeHtml, getTodayISO, getMonthRange } from './config.js';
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

const VIEW_META_KEPSEK = {
  viewDashboard: ['Dashboard Pimpinan', 'Pemantauan eksekutif ekstrakurikuler, kehadiran & prestasi santri'],
  viewRiwayat: ['Rekap & Validasi Jurnal', 'Pantau kehadiran pelatih, persetujuan jurnal & cetak laporan resmi'],
  viewJadwal: ['Jadwal Ekstrakurikuler', 'Pantau jadwal latihan, pembina aktif & cetak Form 03.02'],
  viewBinaPrestasi: ['Lomba & Prestasi', 'Persetujuan (ACC) pengajuan lomba, program tahunan & arsip prestasi']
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

let modulesInitialized = false;
let loginMode = 'pelatih';
let activeUser = null;
let activeProfile = null;
let isKepsekMode = false;
let daftarPelatihCache = [];

function deteksiModeKepsek(user, profile) {
  const jab = (user?.user_metadata?.jabatan || profile?.jabatan || '').trim();
  return profile?.role === 'admin' && /kepala\s*sekolah|pimpinan/i.test(jab);
}

function terapkanModeKepsekUI(user, profile) {
  const jab = (user?.user_metadata?.jabatan || profile?.jabatan || '').trim();
  isKepsekMode = deteksiModeKepsek(user, profile);

  document.body.classList.toggle('mode-kepsek', isKepsekMode);
  $('userRoleBadge').textContent = jab || profile.role;

  if (!isKepsekMode) {
    $('bannerKepsekMode')?.remove();
    return;
  }

  // Sesuaikan label menu & tombol cepat agar ramah Pimpinan
  const navJadwalLabel = document.querySelector('.nav-item[data-view="viewJadwal"] span:last-child');
  if (navJadwalLabel) navJadwalLabel.textContent = 'Jadwal Ekskul';

  const quickJadwal = document.querySelector('.quick-btn[data-goto="viewJadwal"]');
  if (quickJadwal) {
    const st = quickJadwal.querySelector('strong');
    const sm = quickJadwal.querySelector('small');
    if (st) st.textContent = 'Jadwal Kegiatan Ekskul';
    if (sm) sm.textContent = 'Pantau jadwal latihan, pembina & cetak Form 03.02';
  }

  // Pasang banner eksekutif di bagian atas Dashboard
  const dash = $('viewDashboard');
  if (dash && !$('bannerKepsekMode')) {
    const banner = document.createElement('div');
    banner.id = 'bannerKepsekMode';
    banner.className = 'kepsek-banner';
    banner.innerHTML = `
      <div>
        <h3>🎓 Mode Pimpinan — ${escapeHtml(jab || 'Kepala Sekolah')}</h3>
        <p>Selamat datang, <strong>${escapeHtml(profile.nama_lengkap)}</strong>. Akses difokuskan untuk pemantauan, persetujuan (ACC) jurnal &amp; lomba, serta cetak laporan resmi tanpa risiko mengubah master data.</p>
      </div>
      <span class="kepsek-pill">👁️ Pantau • ✓ ACC • 🖨️ Cetak</span>
    `;
    dash.prepend(banner);
  }

  const [title, subtitle] = VIEW_META_KEPSEK.viewDashboard;
  $('pageTitle').textContent = title;
  $('pageSubtitle').textContent = subtitle;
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
  document.querySelectorAll('.view-section').forEach((sec) => {
    const show = sec.id === viewId;
    sec.classList.toggle('active', show);
    sec.classList.toggle('hidden', !show);
  });

  const metaMap = isKepsekMode ? VIEW_META_KEPSEK : VIEW_META;
  const [title, subtitle] = metaMap[viewId] || VIEW_META[viewId] || ['Portal Ekstrakurikuler', ''];
  $('pageTitle').textContent = title;
  $('pageSubtitle').textContent = subtitle;

  // Muat ulang data sandi pelatih otomatis saat Admin operasional membuka tab Jadwal & Master Data
  if (viewId === 'viewJadwal' && activeProfile?.role === 'admin' && !isKepsekMode) {
    jadwalMod.muatAkunPelatihAdmin?.();
  }

  // Muat ulang info & pengajuan lomba otomatis saat membuka tab Lomba & Prestasi
  if (viewId === 'viewBinaPrestasi') {
    muatPengajuanLomba();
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
// VISUALISASI GRAFIK DASHBOARD (OTOMATIS TANPA UBAH index.html)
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

function renderDashboardCharts(jurnalBulan, ekskulAktif, ym) {
  if (!pastikanContainerGrafikDashboard()) return;

  const [yStr, mStr] = (ym || getTodayISO().slice(0, 7)).split('-');
  const labelPeriode = `${BULAN_NAMA_ID[Number(mStr) - 1] || mStr} ${yStr}`;
  if ($('dashChartPeriodeLabel')) {
    $('dashChartPeriodeLabel').textContent = `Rata-rata kehadiran santri periode ${labelPeriode}`;
  }
  if ($('dashChartTotalSesi')) {
    $('dashChartTotalSesi').textContent = `${jurnalBulan.length} Sesi`;
  }

  // 1. Grafik Batang Horizontal per Cabang Ekskul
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

  // 2. Donut Chart Status Validasi (SVG) + Perbandingan Cabang SMP vs SMA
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
          <span style="font-weight:700; color:#334155;">Sebaran Cabang Ekskul Aktif</span>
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
      </div>
    `;
  }
}

async function muatDashboardKPI() {
  const ym = getTodayISO().slice(0, 7);
  const { start, end } = getMonthRange(ym);

  const [
    { data: ekskulAktif },
    { count: cSiswa },
    { count: cLomba },
    { count: cPrestasi },
    { data: jurnalBulan },
    { data: recent }
  ] = await Promise.all([
    supabase.from('ekskul').select('id, nama_ekskul, jenjang').eq('aktif', true),
    supabase.from('siswa').select('id', { count: 'exact', head: true }).eq('aktif', true),
    supabase.from('program_perlombaan').select('id', { count: 'exact', head: true }),
    supabase.from('prestasi_santri').select('id', { count: 'exact', head: true }),
    supabase.from('jurnal_kegiatan').select('status_validasi, persentase_hadir, ekskul:ekskul_id (nama_ekskul, jenjang)').gte('tanggal', start).lte('tanggal', end),
    supabase.from('jurnal_kegiatan').select('tanggal, materi, status_validasi, ekskul:ekskul_id (nama_ekskul), pelatih:pelatih_id (nama_lengkap)').order('created_at', { ascending: false }).limit(5)
  ]);

  const eList = ekskulAktif || [];
  const jList = jurnalBulan || [];
  const menunggu = jList.filter((j) => j.status_validasi === 'menunggu').length;
  const rataHadir = jList.length > 0
    ? Math.round(jList.reduce((acc, j) => acc + Number(j.persentase_hadir || 0), 0) / jList.length)
    : 0;

  $('kpiEkskul').textContent = eList.length;
  $('kpiSantri').textContent = cSiswa ?? 0;
  $('kpiHadir').textContent = `${rataHadir}%`;
  $('kpiMenunggu').textContent = menunggu;
  $('kpiLomba').textContent = cLomba ?? 0;
  $('kpiPrestasi').textContent = cPrestasi ?? 0;

  renderDashboardCharts(jList, eList, ym);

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
    el.classList.toggle('hidden', !isAdmin);
  });

  // Aktifkan mode khusus Kepala Sekolah jika jabatan = Kepala Sekolah / Pimpinan
  terapkanModeKepsekUI(user, profile);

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
    initPengajuanLombaModule({ profile, onDataChanged: muatDashboardKPI });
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

  // Hanya Admin operasional yang perlu memuat master data, akun pelatih & pendaftaran santri
  if (!isKepsekMode) {
    tugasMuat.push(
      jadwalMod.muatMasterAdmin(),
      jadwalMod.muatAkunPelatihAdmin?.(),
      jadwalMod.muatPendaftaran()
    );
  }

  await Promise.all(tugasMuat);
}

function tampilkanLogin() {
  document.body.classList.remove('mode-kepsek');
  isKepsekMode = false;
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
