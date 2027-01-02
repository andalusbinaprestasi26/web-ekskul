import { supabase, $, showToast, escapeHtml, formatTanggalSingkatID, formatWaktuWIB } from './config.js';
import { cetakForm0301, cetakForm0302, cetakForm0303 } from './cetak.js';

let ctx = { profile: null, onMasterChanged: () => {} };
let cachedJadwal = [];
let cachedPendaftaran = [];
let cachedAdminPelatih = [];
let cachedAdminEkskul = [];
let cachedAdminSiswa = [];
let cachedPesertaEkskul = [];
let modeTampilDaftar = 'list'; // 'list' (ringkas per santri) atau 'kartu' (per formulir + TTD)

// ============================================================
// UI FILTER & CARI SANTRI DI FORM "DAFTARKAN SANTRI KE EKSKUL"
// (OTOMATIS TANPA PERLU UBAH index.html)
// ============================================================
function pastikanUIFilterSiswaAnggota() {
  const selectSiswa = $('adminPilihSiswa');
  if (!selectSiswa || $('cariAdminSiswa')) return;

  const filterRow = document.createElement('div');
  filterRow.style.cssText = 'display:grid; grid-template-columns:1fr minmax(120px, 38%); gap:8px; margin-bottom:8px;';
  filterRow.innerHTML = `
    <input
      type="search"
      id="cariAdminSiswa"
      placeholder="Cari nama santri / NIS..."
      autocomplete="off"
    />
    <select id="filterKelasAdminSiswa" title="Saring berdasarkan kelas">
      <option value="">Semua Kelas</option>
    </select>
  `;

  const hintEl = document.createElement('div');
  hintEl.id = 'hintAdminSiswa';
  hintEl.className = 'muted hidden';
  hintEl.style.cssText = 'font-size:0.8rem; margin:-4px 0 8px;';

  selectSiswa.insertAdjacentElement('beforebegin', filterRow);
  selectSiswa.insertAdjacentElement('beforebegin', hintEl);

  $('cariAdminSiswa')?.addEventListener('input', () => renderAdminPilihSiswa());
  $('filterKelasAdminSiswa')?.addEventListener('change', () => renderAdminPilihSiswa());
}

function isiDropdownKelasAdminSiswa() {
  const selKelas = $('filterKelasAdminSiswa');
  if (!selKelas) return;

  const prev = selKelas.value;
  const kelasSet = new Set();
  for (const s of cachedAdminSiswa) {
    const k = (s.kelas || '').trim();
    if (k) kelasSet.add(k);
  }

  const kelasList = Array.from(kelasSet).sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  selKelas.innerHTML = '<option value="">Semua Kelas</option>' +
    kelasList.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');

  if (prev && kelasSet.has(prev)) {
    selKelas.value = prev;
  }
}

function renderAdminPilihSiswa() {
  const selectEl = $('adminPilihSiswa');
  const hintEl = $('hintAdminSiswa');
  if (!selectEl) return;

  const qRaw = ($('cariAdminSiswa')?.value || '').trim().toLowerCase();
  const kelasFilter = ($('filterKelasAdminSiswa')?.value || '').trim();
  const nilaiLama = selectEl.value;

  let filtered = cachedAdminSiswa;

  if (kelasFilter) {
    filtered = filtered.filter((s) => (s.kelas || '').trim() === kelasFilter);
  }

  if (qRaw) {
    const qNorm = qRaw.replace(/['`]/g, '');
    const matched = [];
    for (const s of filtered) {
      const nNorm = (s.nama_siswa || '').toLowerCase().replace(/['`]/g, '');
      const kNorm = (s.kelas || '').toLowerCase();
      const nisNorm = (s.nis || '').toLowerCase();
      const words = nNorm.split(/[\s,.()]+/).filter(Boolean);

      if (nNorm.startsWith(qNorm) || nisNorm === qNorm) {
        matched.push({ rank: 0, s });
      } else if (words.some((w) => w.startsWith(qNorm)) || nisNorm.startsWith(qNorm)) {
        matched.push({ rank: 1, s });
      } else if (nNorm.includes(qNorm) || kNorm.includes(qNorm) || nisNorm.includes(qNorm)) {
        matched.push({ rank: 2, s });
      }
    }
    matched.sort((a, b) =>
      a.rank - b.rank ||
      (a.s.nama_siswa || '').localeCompare(b.s.nama_siswa || '', 'id')
    );
    filtered = matched.map((m) => m.s);
  }

  const filterAktif = Boolean(qRaw || kelasFilter);

  if (hintEl) {
    if (filterAktif && filtered.length === 0) {
      hintEl.textContent = 'Tidak ada santri yang cocok dengan filter pencarian.';
      hintEl.style.color = '#dc2626';
      hintEl.classList.remove('hidden');
    } else if (filterAktif && filtered.length === 1) {
      hintEl.textContent = '✓ 1 santri ditemukan & otomatis dipilih.';
      hintEl.style.color = '#059669';
      hintEl.classList.remove('hidden');
    } else if (filterAktif) {
      hintEl.textContent = `Menampilkan ${filtered.length} dari ${cachedAdminSiswa.length} santri aktif.`;
      hintEl.style.color = '#2563eb';
      hintEl.classList.remove('hidden');
    } else {
      hintEl.textContent = '';
      hintEl.classList.add('hidden');
    }
  }

  if (filtered.length === 0) {
    selectEl.innerHTML = '<option value="">-- Santri tidak ditemukan --</option>';
    return;
  }

  const labelAwal = filterAktif && filtered.length > 1
    ? `-- Pilih dari ${filtered.length} santri cocok --`
    : '-- Pilih Santri --';

  selectEl.innerHTML = `<option value="">${escapeHtml(labelAwal)}</option>` +
    filtered.map((s) => {
      const nisTag = s.nis ? ` (${s.nis})` : '';
      return `<option value="${s.id}">${escapeHtml(s.nama_siswa)} - ${escapeHtml(s.kelas || '-')}${escapeHtml(nisTag)}</option>`;
    }).join('');

  if (filterAktif && filtered.length === 1) {
    selectEl.value = String(filtered[0].id);
  } else if (nilaiLama && filtered.some((s) => String(s.id) === String(nilaiLama))) {
    selectEl.value = nilaiLama;
  }
}

// ============================================================
// UI TAMBAH AKUN PELATIH (OTOMATIS TANPA UBAH index.html)
// ============================================================
function buatSlugEmailPelatih(nama) {
  const slug = (nama || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return slug ? `${slug}@ekskul.andalus.sch.id` : '';
}

function pastikanUITambahPelatih() {
  // 1. Tombol "+ Tambah Akun Pelatih" di header kartu Monitoring & Manajemen Kata Sandi Pelatih
  const btnMuatAkun = $('btnMuatAkunPelatih');
  if (btnMuatAkun && !$('btnBukaTambahPelatih')) {
    const btnTambah = document.createElement('button');
    btnTambah.type = 'button';
    btnTambah.id = 'btnBukaTambahPelatih';
    btnTambah.className = 'btn btn-primary btn-sm';
    btnTambah.textContent = '+ Tambah Akun Pelatih';
    btnMuatAkun.insertAdjacentElement('beforebegin', btnTambah);
    btnTambah.addEventListener('click', () => bukaModalTambahPelatih());
  }

  // 2. Perbarui catatan di bawah form "Tugaskan Pelatih ke Ekskul" menjadi tombol pintas
  const formTugaskan = $('formTugaskanPelatih');
  if (formTugaskan && !$('btnQuickTambahPelatih')) {
    const note = formTugaskan.querySelector('.small-note');
    if (note) {
      note.innerHTML = 'Pelatih belum punya akun? <button type="button" id="btnQuickTambahPelatih" style="background:none; border:none; color:#2563eb; font-weight:700; cursor:pointer; padding:0; text-decoration:underline;">+ Buat Akun Pelatih Baru di sini</button>';
      $('btnQuickTambahPelatih')?.addEventListener('click', () => {
        const ekskulTerpilih = $('adminPilihEkskulPelatih')?.value || '';
        bukaModalTambahPelatih(ekskulTerpilih);
      });
    }
  }

  // 3. Modal Tambah Akun Pelatih
  if (!$('modalTambahPelatih')) {
    const modal = document.createElement('div');
    modal.id = 'modalTambahPelatih';
    modal.className = 'hidden';
    modal.style.cssText = 'position:fixed; inset:0; z-index:999; background:rgba(15,23,42,0.55); padding:16px; overflow:auto;';
    modal.innerHTML = `
      <div style="min-height:100%; display:flex; align-items:center; justify-content:center;">
        <div class="card" style="width:100%; max-width:470px; margin:0; padding:24px;">
          <div class="card-head" style="margin-bottom:14px;">
            <div>
              <h3 style="margin:0; color:#1e3a8a;">👤 Tambah Akun Pelatih Baru</h3>
              <p class="muted" style="margin:4px 0 0; font-size:0.86rem;">Akun langsung aktif untuk login di portal &amp; presensi rapat tanpa lewat SQL.</p>
            </div>
            <button type="button" id="btnTutupModalTambahPelatih" class="icon-btn" aria-label="Tutup">✕</button>
          </div>

          <form id="formTambahPelatihBaru">
            <div class="form-group">
              <label for="inBaruNamaPelatih">Nama Lengkap Pelatih *</label>
              <input type="text" id="inBaruNamaPelatih" placeholder="Contoh: Ustadz Ahmad Fauzi / Suandi" autocomplete="off" required />
            </div>

            <div class="form-group">
              <label for="inBaruSandiPelatih">Kata Sandi Awal (min. 6 karakter) *</label>
              <input type="text" id="inBaruSandiPelatih" value="12345678" minlength="6" required />
              <div class="muted" style="font-size:0.78rem; margin-top:4px;">Default standar <strong>12345678</strong> (pelatih akan diminta ganti mandiri saat masuk).</div>
            </div>

            <div class="form-group">
              <label for="inBaruEkskulPelatih">Langsung Tugaskan ke Ekskul (Opsional)</label>
              <select id="inBaruEkskulPelatih">
                <option value="">-- Nanti saja (buat akun dulu) --</option>
              </select>
            </div>

            <div class="form-group">
              <label for="inBaruEmailPelatih">Email Sistem (Otomatis dari Nama)</label>
              <input type="email" id="inBaruEmailPelatih" placeholder="Otomatis terisi..." />
              <div class="muted" style="font-size:0.76rem; margin-top:4px;">Pelatih tetap login cukup dengan memilih namanya tanpa mengetik email.</div>
            </div>

            <p id="errTambahPelatih" class="error-text hidden" style="margin-bottom:12px;"></p>

            <div class="inline-actions" style="justify-content:flex-end;">
              <button type="button" id="btnBatalTambahPelatih" class="btn btn-ghost">Batal</button>
              <button type="submit" id="btnSimpanTambahPelatih" class="btn btn-primary">✓ Buat Akun Pelatih</button>
            </div>
          </form>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    const tutup = () => $('modalTambahPelatih')?.classList.add('hidden');
    $('btnTutupModalTambahPelatih')?.addEventListener('click', tutup);
    $('btnBatalTambahPelatih')?.addEventListener('click', tutup);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) tutup();
    });

    // Auto-preview email berdasarkan nama selama Admin tidak mengetik email manual
    $('inBaruEmailPelatih')?.addEventListener('input', () => {
      $('inBaruEmailPelatih').dataset.manual = $('inBaruEmailPelatih').value.trim() ? '1' : '';
    });
    $('inBaruNamaPelatih')?.addEventListener('input', (e) => {
      const emailEl = $('inBaruEmailPelatih');
      if (emailEl && !emailEl.dataset.manual) {
        emailEl.value = buatSlugEmailPelatih(e.target.value);
      }
    });

    $('formTambahPelatihBaru')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = $('errTambahPelatih');
      const btn = $('btnSimpanTambahPelatih');
      errEl.classList.add('hidden');

      const nama = $('inBaruNamaPelatih').value.trim();
      const sandi = $('inBaruSandiPelatih').value.trim() || '12345678';
      const emailManual = $('inBaruEmailPelatih').dataset.manual ? $('inBaruEmailPelatih').value.trim() : null;
      const ekskulVal = $('inBaruEkskulPelatih').value;
      const ekskulId = ekskulVal ? Number(ekskulVal) : null;

      if (!nama) {
        errEl.textContent = 'Nama lengkap pelatih wajib diisi.';
        errEl.classList.remove('hidden');
        return;
      }
      if (sandi.length < 6) {
        errEl.textContent = 'Kata sandi awal minimal 6 karakter.';
        errEl.classList.remove('hidden');
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Membuat akun...';

      try {
        const { data: hasil, error } = await supabase.rpc('admin_tambah_akun_pelatih', {
          p_nama_lengkap: nama,
          p_sandi: sandi,
          p_email: emailManual || null,
          p_ekskul_id: ekskulId
        });
        if (error) throw error;

        tutup();
        const infoEkskul = ekskulId ? ' & langsung ditugaskan ke ekskul' : '';
        showToast(`Akun "${hasil?.nama_lengkap || nama}" berhasil dibuat${infoEkskul}! (Sandi: ${sandi})`);

        await Promise.all([
          muatJadwal(),
          muatMasterAdmin(),
          muatAkunPelatihAdmin()
        ]);
        ctx.onMasterChanged();
      } catch (err) {
        errEl.textContent = err.message || 'Gagal membuat akun pelatih.';
        errEl.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = '✓ Buat Akun Pelatih';
      }
    });
  }
}

function bukaModalTambahPelatih(defaultEkskulId = '') {
  pastikanUITambahPelatih();
  const modal = $('modalTambahPelatih');
  if (!modal) return;

  $('formTambahPelatihBaru')?.reset();
  if ($('inBaruSandiPelatih')) $('inBaruSandiPelatih').value = '12345678';
  if ($('inBaruEmailPelatih')) {
    $('inBaruEmailPelatih').value = '';
    $('inBaruEmailPelatih').dataset.manual = '';
  }
  $('errTambahPelatih')?.classList.add('hidden');

  const selEkskul = $('inBaruEkskulPelatih');
  if (selEkskul) {
    selEkskul.innerHTML = '<option value="">-- Nanti saja (buat akun dulu) --</option>' +
      cachedAdminEkskul.map((e) => `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}</option>`).join('');
    if (defaultEkskulId && cachedAdminEkskul.some((e) => String(e.id) === String(defaultEkskulId))) {
      selEkskul.value = String(defaultEkskulId);
    }
  }

  modal.classList.remove('hidden');
  setTimeout(() => $('inBaruNamaPelatih')?.focus(), 50);
}

function bukaModalEditJadwal(item) {
  if (!$('modalEditJadwal') || !item) return;
  $('editEkskulId').value = item.id;
  $('editNamaEkskul').value = item.nama_ekskul || '';
  $('editProgramEkskul').value = item.program_eskul || '';
  $('editHariEkskul').value = item.hari_latihan || '';
  $('editJamEkskul').value = item.jam_latihan || '';
  $('editLokasiEkskul').value = item.lokasi || '';
  $('editKelasEkskul').value = item.target_kelas || '';
  $('editPesantrenEkskul').value = item.pesantren || 'Putra';
  if ($('editJenjangEkskul')) $('editJenjangEkskul').value = item.jenjang || 'SMA';
  $('editSemesterEkskul').value = item.semester || 'Ganjil';
  $('editTahunEkskul').value = item.tahun_ajaran || '2026/2027';
  $('modalEditJadwal').classList.remove('hidden');
  setTimeout(() => $('editHariEkskul')?.focus(), 50);
}

function tutupModalEditJadwal() {
  $('modalEditJadwal')?.classList.add('hidden');
}

function bukaModalPindahEkskul(peserta, ekskulAsalId, namaEkskulAsal) {
  if (!$('modalPindahEkskul') || !peserta) return;
  const tujuanOpts = cachedAdminEkskul.filter((e) => Number(e.id) !== Number(ekskulAsalId));
  if (tujuanOpts.length === 0) {
    return showToast('Belum ada cabang ekskul lain sebagai tujuan pindah.');
  }

  $('pindahSiswaId').value = peserta.siswa_id;
  $('pindahEkskulAsalId').value = ekskulAsalId;
  $('pindahTahunAjaran').value = peserta.tahun_ajaran || '2026/2027';
  $('infoPindahPeserta').textContent = `${peserta.nama_siswa} (${peserta.kelas}) — dari ${namaEkskulAsal}`;
  $('pindahEkskulTujuan').innerHTML = '<option value="">-- Pilih Ekskul Tujuan --</option>' +
    tujuanOpts.map((e) => `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}</option>`).join('');

  $('modalPindahEkskul').classList.remove('hidden');
  setTimeout(() => $('pindahEkskulTujuan')?.focus(), 50);
}

function tutupModalPindahEkskul() {
  $('modalPindahEkskul')?.classList.add('hidden');
}

function bukaModalNaikKelas() {
  if (!$('modalNaikKelas')) return;
  const counts = new Map();
  for (const s of cachedAdminSiswa) {
    const k = (s.kelas || '').trim();
    if (!k) continue;
    counts.set(k, (counts.get(k) || 0) + 1);
  }

  const kelasList = Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0], 'id', { numeric: true }));

  if (kelasList.length === 0) {
    return showToast('Belum ada data kelas santri aktif.');
  }

  $('naikKelasAsal').innerHTML = '<option value="">-- Pilih Kelas Asal --</option>' +
    kelasList.map(([k, jml]) => `<option value="${escapeHtml(k)}">${escapeHtml(k)} (${jml} santri)</option>`).join('');
  $('naikKelasAksi').value = 'naik';
  $('naikKelasTujuan').value = '';
  $('naikKelasTujuan').required = true;
  $('wrapNaikKelasTujuan').classList.remove('hidden');
  $('infoLulusKelas').classList.add('hidden');
  $('modalNaikKelas').classList.remove('hidden');
}

function tutupModalNaikKelas() {
  $('modalNaikKelas')?.classList.add('hidden');
}

function renderAdminPilihPelatih(keyword = '') {
  const selectEl = $('adminPilihPelatih');
  const hintEl = $('hintAdminPelatih');
  if (!selectEl) return;

  const qRaw = (keyword || '').trim().toLowerCase();
  const nilaiLama = selectEl.value;
  let filtered = cachedAdminPelatih;
  let aktif = false;

  if (qRaw.length >= 3) {
    aktif = true;
    const qNorm = qRaw.replace(/['`]/g, '');
    const matched = [];

    for (const p of cachedAdminPelatih) {
      const nNorm = (p.nama_lengkap || '').toLowerCase().replace(/['`]/g, '');
      const words = nNorm.split(/[\s,.()]+/).filter(Boolean);
      const eNorm = (p.email || '').toLowerCase();

      if (nNorm.startsWith(qNorm)) {
        matched.push({ rank: 0, p });
      } else if (words.some((w) => w.startsWith(qNorm)) || eNorm.startsWith(qNorm)) {
        matched.push({ rank: 1, p });
      }
    }

    matched.sort((a, b) =>
      a.rank - b.rank || (a.p.nama_lengkap || '').localeCompare(b.p.nama_lengkap || '', 'id')
    );
    filtered = matched.map((m) => m.p);
  }

  if (hintEl) {
    if (qRaw.length > 0 && qRaw.length < 3) {
      hintEl.textContent = 'Ketik minimal 3 huruf depan untuk menyaring nama...';
      hintEl.style.color = '#64748b';
      hintEl.classList.remove('hidden');
    } else if (aktif && filtered.length === 0) {
      hintEl.textContent = `Tidak ada akun pelatih dengan awalan "${keyword.trim()}".`;
      hintEl.style.color = '#dc2626';
      hintEl.classList.remove('hidden');
    } else if (aktif && filtered.length === 1) {
      hintEl.textContent = '✓ 1 akun ditemukan & otomatis dipilih.';
      hintEl.style.color = '#059669';
      hintEl.classList.remove('hidden');
    } else if (aktif) {
      hintEl.textContent = `Ditemukan ${filtered.length} akun cocok — silakan pilih di bawah.`;
      hintEl.style.color = '#2563eb';
      hintEl.classList.remove('hidden');
    } else {
      hintEl.textContent = '';
      hintEl.classList.add('hidden');
    }
  }

  if (filtered.length === 0) {
    selectEl.innerHTML = '<option value="">-- Akun pelatih tidak ditemukan --</option>';
    return;
  }

  const labelAwal = aktif && filtered.length > 1
    ? `-- Pilih dari ${filtered.length} akun cocok --`
    : '-- Pilih Akun Pelatih --';

  selectEl.innerHTML = `<option value="">${escapeHtml(labelAwal)}</option>` +
    filtered
      .map((p) => `<option value="${p.id}">${escapeHtml(p.nama_lengkap)} (${escapeHtml(p.email)})</option>`)
      .join('');

  if (aktif && filtered.length === 1) {
    selectEl.value = filtered[0].id;
  } else if (nilaiLama && filtered.some((p) => p.id === nilaiLama)) {
    selectEl.value = nilaiLama;
  }
}

function renderTabelPesertaEkskul() {
  const tbody = $('tabelKelolaPesertaBody');
  const badge = $('badgeJumlahPesertaEkskul');
  if (!tbody) return;

  const q = ($('cariKelolaPeserta')?.value || '').trim().toLowerCase();
  const filtered = q
    ? cachedPesertaEkskul.filter((p) =>
        (p.nama_siswa || '').toLowerCase().includes(q) ||
        (p.kelas || '').toLowerCase().includes(q) ||
        (p.nis || '').toLowerCase().includes(q)
      )
    : cachedPesertaEkskul;

  if (badge) {
    badge.textContent = q
      ? `${filtered.length} / ${cachedPesertaEkskul.length} Santri`
      : `${cachedPesertaEkskul.length} Santri`;
  }

  if (!$('filterKelolaEkskul')?.value) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Pilih cabang ekskul untuk melihat daftar peserta.</td></tr>';
    return;
  }

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">${q ? 'Tidak ada peserta yang cocok dengan pencarian.' : 'Belum ada peserta aktif pada cabang ekskul ini.'}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map((p, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td><strong>${escapeHtml(p.nama_siswa)}</strong></td>
      <td>${escapeHtml(p.kelas || '-')}</td>
      <td>${escapeHtml(p.nis || '-')}</td>
      <td>${escapeHtml(p.tahun_ajaran || '-')}</td>
      <td>
        <div class="inline-actions" style="flex-wrap:nowrap;">
          <button type="button" class="btn btn-soft btn-sm btn-pindah-peserta" data-siswa-id="${p.siswa_id}">🔄 Pindah</button>
          <button type="button" class="btn btn-danger btn-sm btn-keluar-peserta" data-siswa-id="${p.siswa_id}" data-nama="${escapeHtml(p.nama_siswa)}">✕ Keluarkan</button>
        </div>
      </td>
    </tr>
  `).join('');
}

export async function muatPesertaEkskul() {
  if (ctx.profile?.role !== 'admin') return;
  const selectEl = $('filterKelolaEkskul');
  const tbody = $('tabelKelolaPesertaBody');
  if (!selectEl || !tbody) return;

  const ekskulId = Number(selectEl.value);
  if (!ekskulId) {
    cachedPesertaEkskul = [];
    renderTabelPesertaEkskul();
    return;
  }

  tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Memuat daftar peserta...</td></tr>';

  const { data, error } = await supabase
    .from('anggota_ekskul')
    .select('siswa_id, tahun_ajaran, siswa:siswa_id (id, nis, nama_siswa, kelas, aktif)')
    .eq('ekskul_id', ekskulId)
    .eq('aktif', true);

  if (error) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Gagal memuat: ${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  const mapUnik = new Map();
  for (const row of data || []) {
    if (!row.siswa || row.siswa.aktif === false) continue;
    if (!mapUnik.has(row.siswa.id)) {
      mapUnik.set(row.siswa.id, {
        siswa_id: row.siswa.id,
        nis: row.siswa.nis || '',
        nama_siswa: row.siswa.nama_siswa || '',
        kelas: row.siswa.kelas || '',
        tahun_ajaran: row.tahun_ajaran || '2026/2027'
      });
    }
  }

  cachedPesertaEkskul = Array.from(mapUnik.values()).sort((a, b) =>
    a.kelas.localeCompare(b.kelas, 'id', { numeric: true }) ||
    a.nama_siswa.localeCompare(b.nama_siswa, 'id')
  );

  renderTabelPesertaEkskul();
}

export async function muatJadwal() {
  const filterUnit = $('filterJadwalPesantren')?.value || '';
  const filterJenjang = $('filterJadwalJenjang')?.value || '';
  const tbody = $('tabelJadwalBody');
  tbody.innerHTML = '<tr><td colspan="9" class="empty-state">Memuat jadwal...</td></tr>';

  let query = supabase
    .from('ekskul')
    .select(`
      id, nama_ekskul, hari_latihan, jam_latihan, lokasi, pesantren, jenjang,
      program_eskul, target_kelas, semester, tahun_ajaran,
      ekskul_pelatih (pelatih_id, pelatih:pelatih_id (id, nama_lengkap))
    `)
    .eq('aktif', true)
    .order('nama_ekskul');

  if (filterUnit) query = query.eq('pesantren', filterUnit);
  if (filterJenjang) query = query.eq('jenjang', filterJenjang);

  const { data, error } = await query;
  if (error) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty-state">${escapeHtml(error.message)}</td></tr>`;
    return;
  }

  const isAdmin = ctx.profile.role === 'admin';
  cachedJadwal = (data || []).map((e) => {
    const daftarPelatih = (e.ekskul_pelatih || [])
      .map((x) => ({
        id: x.pelatih?.id || x.pelatih_id,
        nama: x.pelatih?.nama_lengkap
      }))
      .filter((x) => x.id && x.nama);

    return {
      ...e,
      daftar_pelatih: daftarPelatih,
      nama_pelatih_gabung: daftarPelatih.map((x) => x.nama).join(', ') || '-'
    };
  });

  if (cachedJadwal.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="empty-state">Belum ada jadwal ekstrakurikuler.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedJadwal.map((e, i) => {
    let kolomPelatihHtml = escapeHtml(e.nama_pelatih_gabung);

    if (isAdmin) {
      const chips = e.daftar_pelatih.map((p) => `
        <span style="display:inline-flex; align-items:center; gap:6px; background:#eff6ff; border:1px solid #bfdbfe; border-radius:999px; padding:3px 8px 3px 10px; font-size:0.84rem; margin:2px 4px 2px 0;">
          <span>${escapeHtml(p.nama)}</span>
          <button type="button"
            class="btn-lepas-pelatih"
            data-ekskul-id="${e.id}"
            data-pelatih-id="${escapeHtml(p.id)}"
            data-ekskul-nama="${escapeHtml(e.nama_ekskul)}"
            data-pelatih-nama="${escapeHtml(p.nama)}"
            title="Lepas ${escapeHtml(p.nama)} dari ${escapeHtml(e.nama_ekskul)}"
            style="border:none; background:#fee2e2; color:#dc2626; width:18px; height:18px; border-radius:50%; cursor:pointer; font-size:0.72rem; font-weight:700; line-height:1; display:inline-flex; align-items:center; justify-content:center; padding:0;">✕</button>
        </span>
      `).join('');

      kolomPelatihHtml = `
        <div style="display:flex; flex-wrap:wrap; align-items:center; gap:4px;">
          ${chips || '<span class="muted" style="font-size:0.84rem;">Belum ada pelatih</span>'}
          <button type="button"
            class="btn-pilih-tugaskan"
            data-ekskul-id="${e.id}"
            data-ekskul-nama="${escapeHtml(e.nama_ekskul)}"
            style="border:1px dashed #2563eb; background:#eff6ff; color:#1d4ed8; border-radius:999px; padding:2px 9px; font-size:0.78rem; font-weight:700; cursor:pointer;">+ Tugaskan</button>
        </div>
      `;
    }

    const badgeJenjangColor = e.jenjang === 'SMP'
      ? 'background:#e0f2fe; color:#075985; border:1px solid #bae6fd;'
      : 'background:#dcfce7; color:#166534; border:1px solid #bbf7d0;';

    return `
      <tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(e.hari_latihan || '-')}</td>
        <td>${escapeHtml(e.program_eskul || '-')}</td>
        <td>
          <strong>${escapeHtml(e.nama_ekskul)}</strong>
          <div class="muted" style="margin-top:2px; display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
            <span>${escapeHtml(e.pesantren || 'Putra')}</span>
            <span style="${badgeJenjangColor} border-radius:999px; padding:1px 7px; font-size:0.72rem; font-weight:700;">${escapeHtml(e.jenjang || 'SMA')}</span>
          </div>
        </td>
        <td>${escapeHtml(e.target_kelas || '-')}</td>
        <td>${kolomPelatihHtml}</td>
        <td>${escapeHtml(e.lokasi || '-')}</td>
        <td>${escapeHtml(e.jam_latihan || '-')}</td>
        ${isAdmin ? `
          <td>
            <div class="inline-actions" style="flex-wrap:nowrap;">
              <button type="button" class="btn btn-soft btn-sm btn-edit-ekskul" data-id="${e.id}">✏️ Edit</button>
              <button type="button" class="btn btn-danger btn-sm btn-hapus-ekskul" data-id="${e.id}">Hapus</button>
            </div>
          </td>
        ` : ''}
      </tr>
    `;
  }).join('');
}

export async function muatMasterAdmin() {
  if (ctx.profile.role !== 'admin') return;
  pastikanUITambahPelatih();
  pastikanUIFilterSiswaAnggota();

  const [{ data: ekskul }, { data: pelatih }, { data: siswa }] = await Promise.all([
    supabase.from('ekskul').select('id, nama_ekskul, jenjang').eq('aktif', true).order('nama_ekskul'),
    supabase.from('profiles').select('id, nama_lengkap, email').neq('role', 'nonaktif').order('nama_lengkap'),
    supabase.from('siswa').select('id, nis, nama_siswa, kelas').eq('aktif', true).order('nama_siswa')
  ]);

  cachedAdminEkskul = ekskul || [];
  cachedAdminPelatih = pelatih || [];
  cachedAdminSiswa = siswa || [];

  const optEkskul = cachedAdminEkskul.map((e) => `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}</option>`).join('');
  $('adminPilihEkskulPelatih').innerHTML = optEkskul || '<option value="">Belum ada ekskul</option>';
  $('adminPilihEkskulSiswa').innerHTML = optEkskul || '<option value="">Belum ada ekskul</option>';

  const filterEkskulDaftar = $('filterEkskulDaftar');
  if (filterEkskulDaftar) {
    const prevDaftar = filterEkskulDaftar.value;
    filterEkskulDaftar.innerHTML = `<option value="">Semua Ekskul</option>${optEkskul}`;
    if (prevDaftar && cachedAdminEkskul.some((e) => String(e.id) === String(prevDaftar))) {
      filterEkskulDaftar.value = prevDaftar;
    }
  }

  const filterKelola = $('filterKelolaEkskul');
  if (filterKelola) {
    const prevVal = filterKelola.value;
    filterKelola.innerHTML = optEkskul
      ? `<option value="">-- Pilih Cabang Ekskul --</option>${optEkskul}`
      : '<option value="">Belum ada ekskul aktif</option>';

    if (prevVal && cachedAdminEkskul.some((e) => String(e.id) === String(prevVal))) {
      filterKelola.value = prevVal;
    } else if (cachedAdminEkskul.length > 0) {
      filterKelola.value = String(cachedAdminEkskul[0].id);
    }
    await muatPesertaEkskul();
  }

  renderAdminPilihPelatih($('cariAdminPelatih')?.value || '');
  isiDropdownKelasAdminSiswa();
  renderAdminPilihSiswa();
}

export async function muatAkunPelatihAdmin() {
  if (ctx.profile?.role !== 'admin') return;
  pastikanUITambahPelatih();

  const tbody = $('tabelAkunPelatihBody');
  const logWrap = $('listLogGantiSandi');
  const badge = $('ringkasanGantiSandi');
  if (!tbody) return;

  tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Memuat daftar akun pelatih...</td></tr>';

  const [{ data: akunList, error: errAkun }, { data: logList, error: errLog }] = await Promise.all([
    supabase.rpc('admin_daftar_akun_pelatih'),
    supabase.from('log_ganti_sandi').select('*').order('created_at', { ascending: false }).limit(20)
  ]);

  if (errAkun) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-state">Gagal memuat: ${escapeHtml(errAkun.message)}</td></tr>`;
  } else if (!akunList || akunList.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Belum ada akun pelatih. Klik "+ Tambah Akun Pelatih" di atas.</td></tr>';
  } else {
    const sudah = akunList.filter((a) => a.sudah_ganti_sandi).length;
    const mintaReset = akunList.filter((a) => a.minta_reset_sandi).length;
    if (badge) {
      badge.textContent = mintaReset > 0
        ? `${sudah}/${akunList.length} Sudah Ganti • ${mintaReset} Minta Reset`
        : `${sudah}/${akunList.length} Sudah Ganti`;
    }

    const sorted = [...akunList].sort((a, b) => Number(Boolean(b.minta_reset_sandi)) - Number(Boolean(a.minta_reset_sandi)));

    tbody.innerHTML = sorted.map((a, idx) => {
      let statusHtml = a.sudah_ganti_sandi
        ? '<span class="badge badge-disetujui">Sudah Diganti</span>'
        : '<span class="badge badge-menunggu">Masih Standar</span>';

      if (a.minta_reset_sandi) {
        statusHtml += `<div style="margin-top:4px;"><span class="badge badge-ditolak">🔔 Minta Reset</span>${a.catatan_reset ? `<div class="muted" style="font-size:0.78rem; margin-top:2px;">"${escapeHtml(a.catatan_reset)}"</div>` : ''}</div>`;
      }

      const waktu = a.password_updated_at ? formatWaktuWIB(new Date(a.password_updated_at)) : 'Belum pernah';
      return `
        <tr>
          <td>${idx + 1}</td>
          <td><strong>${escapeHtml(a.nama_lengkap)}</strong></td>
          <td>${escapeHtml(a.daftar_ekskul || '-')}</td>
          <td>${statusHtml}</td>
          <td>${escapeHtml(waktu)}</td>
          <td>
            <div class="inline-actions" style="flex-wrap:nowrap;">
              <button type="button" class="btn btn-ghost btn-sm btn-edit-nama-pelatih" data-id="${escapeHtml(a.id)}" data-nama="${escapeHtml(a.nama_lengkap)}" title="Ubah nama pelatih">
                ✏️ Nama
              </button>
              <button type="button" class="btn ${a.minta_reset_sandi ? 'btn-primary' : 'btn-soft'} btn-sm btn-reset-sandi" data-id="${escapeHtml(a.id)}" data-nama="${escapeHtml(a.nama_lengkap)}">
                🔄 Reset Sandi
              </button>
              <button type="button" class="btn btn-danger btn-sm btn-hapus-pelatih" data-id="${escapeHtml(a.id)}" data-nama="${escapeHtml(a.nama_lengkap)}" title="Hapus akun pelatih">
                🗑️ Hapus
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  if (logWrap) {
    if (errLog || !logList || logList.length === 0) {
      logWrap.innerHTML = '<p class="empty-state">Belum ada riwayat perubahan kata sandi.</p>';
    } else {
      logWrap.innerHTML = logList.map((l) => {
        let keterangan = 'Diganti mandiri oleh Pelatih';
        let pillClass = 'badge-disetujui';
        let pillText = 'Ganti Mandiri';

        if (l.aksi === 'reset_admin') {
          keterangan = `Direset oleh Admin (${l.oleh_admin || 'Admin'})`;
          pillClass = 'badge-menunggu';
          pillText = 'Reset Admin';
        } else if (l.aksi === 'minta_reset') {
          keterangan = l.oleh_admin ? `Permintaan reset: "${l.oleh_admin}"` : 'Mengajukan permintaan reset sandi';
          pillClass = 'badge-ditolak';
          pillText = 'Minta Reset';
        }

        return `
          <div class="mini-item">
            <div>
              <strong>${escapeHtml(l.nama_pelatih)}</strong>
              <div class="muted">${escapeHtml(keterangan)} • ${escapeHtml(formatWaktuWIB(new Date(l.created_at)))}</div>
            </div>
            <span class="badge ${pillClass}">${pillText}</span>
          </div>
        `;
      }).join('');
    }
  }
}

function normTeks(str) {
  return (str || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function getFilteredPendaftaran() {
  const ekskulId = $('filterEkskulDaftar')?.value || '';
  const q = ($('cariPendaftar')?.value || '').trim().toLowerCase();

  return cachedPendaftaran.filter((p) => {
    if (ekskulId) {
      const ids = [p.ekskul_1_id, p.ekskul_2_id, p.ekskul_3_id].map((x) => String(x || ''));
      if (!ids.includes(String(ekskulId))) return false;
    }
    if (q) {
      const labelJenis = p.jenis_form === 'angket_minat' ? 'angket minat' : 'pendaftaran program';
      const gabung = [
        p.nama_lengkap, p.kelas, p.nis, p.nama_ortu, labelJenis,
        p.ekskul1?.nama_ekskul, p.ekskul2?.nama_ekskul, p.ekskul3?.nama_ekskul
      ].join(' ').toLowerCase();
      if (!gabung.includes(q)) return false;
    }
    return true;
  });
}

function kelompokkanPendaftarPerSantri(list) {
  const map = new Map();

  for (const p of list) {
    const key = `${normTeks(p.nama_lengkap)}__${normTeks(p.kelas)}`;
    if (!map.has(key)) {
      map.set(key, {
        key,
        nama_lengkap: (p.nama_lengkap || '').trim(),
        kelas: (p.kelas || '').trim(),
        nis: (p.nis || '').trim(),
        nama_ortu: (p.nama_ortu || '').trim(),
        latest_created_at: p.created_at,
        items: [],
        angketItems: [],
        pendaftaranItems: [],
        ekskulDaftar: [],
        ekskulAngket: [],
        ekskulGabung: []
      });
    }

    const g = map.get(key);
    g.items.push(p);
    if (!g.nis && p.nis) g.nis = p.nis.trim();
    if (!g.nama_ortu && p.nama_ortu) g.nama_ortu = p.nama_ortu.trim();
    if (p.created_at && (!g.latest_created_at || p.created_at > g.latest_created_at)) {
      g.latest_created_at = p.created_at;
    }

    const pilihan = [p.ekskul1?.nama_ekskul, p.ekskul2?.nama_ekskul, p.ekskul3?.nama_ekskul].filter(Boolean);
    if (p.jenis_form === 'angket_minat') {
      g.angketItems.push(p);
      for (const nm of pilihan) {
        if (!g.ekskulAngket.includes(nm)) g.ekskulAngket.push(nm);
      }
    } else {
      g.pendaftaranItems.push(p);
      for (const nm of pilihan) {
        if (!g.ekskulDaftar.includes(nm)) g.ekskulDaftar.push(nm);
      }
    }
  }

  return Array.from(map.values())
    .map((g) => {
      const gabung = [];
      for (const nm of [...g.ekskulDaftar, ...g.ekskulAngket]) {
        if (!gabung.includes(nm)) gabung.push(nm);
      }
      g.ekskulGabung = gabung;

      const hasAngket = g.angketItems.length > 0;
      const hasDaftar = g.pendaftaranItems.length > 0;
      g.hasAngket = hasAngket;
      g.hasDaftar = hasDaftar;

      if (hasDaftar && hasAngket) {
        g.keteranganText = 'Pendaftaran + Angket Minat';
      } else if (hasDaftar) {
        g.keteranganText = 'Pendaftaran Program';
      } else {
        g.keteranganText = 'Angket Minat';
      }

      const pendingItems = g.items.filter((x) => x.status === 'menunggu');
      const approvedItems = g.items.filter((x) => x.status === 'disetujui');
      g.pendingIds = pendingItems.map((x) => x.id);

      if (pendingItems.length > 0) {
        g.statusUtama = 'menunggu';
        g.statusCatatan = approvedItems.length > 0 ? 'sebagian disetujui' : '';
      } else if (approvedItems.length > 0) {
        g.statusUtama = 'disetujui';
        g.statusCatatan = '';
      } else {
        g.statusUtama = 'ditolak';
        g.statusCatatan = '';
      }

      const setDaftar = [...g.ekskulDaftar].sort().join('|');
      const setAngket = [...g.ekskulAngket].sort().join('|');
      g.pilihanBerbeda = hasDaftar && hasAngket && setDaftar !== setAngket;

      return g;
    })
    .sort((a, b) =>
      a.kelas.localeCompare(b.kelas, 'id', { numeric: true }) ||
      a.nama_lengkap.localeCompare(b.nama_lengkap, 'id')
    );
}

function updateTombolModeDaftar() {
  const btnList = $('btnModeListDaftar');
  const btnKartu = $('btnModeKartuDaftar');
  if (!btnList || !btnKartu) return;

  if (modeTampilDaftar === 'list') {
    btnList.className = 'btn btn-primary btn-sm';
    btnKartu.className = 'btn btn-soft btn-sm';
  } else {
    btnList.className = 'btn btn-soft btn-sm';
    btnKartu.className = 'btn btn-primary btn-sm';
  }
}

function renderPendaftaran() {
  const container = $('daftarPendaftaranList');
  const btnApproveAll = $('btnSetujuiSemuaDaftar');
  const badgeRingkasan = $('ringkasanPendaftar');
  const rekapWrap = $('rekapEkskulPendaftar');
  if (!container) return;

  const list = getFilteredPendaftaran();
  const grouped = kelompokkanPendaftarPerSantri(list);
  const jumlahMenunggu = list.filter((p) => p.status === 'menunggu').length;

  if (badgeRingkasan) {
    badgeRingkasan.textContent = grouped.length !== list.length
      ? `${grouped.length} Santri (${list.length} formulir)`
      : `${grouped.length} Santri`;
  }

  if (btnApproveAll) {
    if (jumlahMenunggu > 0) {
      btnApproveAll.textContent = `✓ Setujui Semua (${jumlahMenunggu})`;
      btnApproveAll.classList.remove('hidden');
    } else {
      btnApproveAll.classList.add('hidden');
    }
  }

  if (rekapWrap) {
    const hitungEkskul = new Map();
    for (const g of grouped) {
      for (const nama of g.ekskulGabung) {
        hitungEkskul.set(nama, (hitungEkskul.get(nama) || 0) + 1);
      }
    }
    const entries = Array.from(hitungEkskul.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'));
    rekapWrap.innerHTML = entries.length > 0
      ? entries.map(([nama, jml]) => `<span class="chip"><strong>${escapeHtml(nama)}</strong>: ${jml}</span>`).join('')
      : '';
  }

  if (list.length === 0) {
    container.innerHTML = '<p class="empty-state">Belum ada pendaftar yang cocok dengan filter ini.</p>';
    return;
  }

  if (modeTampilDaftar === 'list') {
    const rowsHtml = grouped.map((g, idx) => {
      const badgeKeterangan = [];
      if (g.hasDaftar) {
        const extra = g.pendaftaranItems.length > 1 ? ` (${g.pendaftaranItems.length}x)` : '';
        badgeKeterangan.push(
          `<span style="display:inline-block; background:#dcfce7; color:#166534; border:1px solid #bbf7d0; border-radius:999px; padding:2px 8px; font-size:0.75rem; font-weight:600; white-space:nowrap;">📋 Pendaftaran${extra}</span>`
        );
      }
      if (g.hasAngket) {
        const extra = g.angketItems.length > 1 ? ` (${g.angketItems.length}x)` : '';
        badgeKeterangan.push(
          `<span style="display:inline-block; background:#e0f2fe; color:#075985; border:1px solid #bae6fd; border-radius:999px; padding:2px 8px; font-size:0.75rem; font-weight:600; white-space:nowrap;">📝 Angket Minat${extra}</span>`
        );
      }

      let pilihanHtml = g.ekskulGabung.length > 0
        ? g.ekskulGabung.map((x) => escapeHtml(x)).join(', ')
        : '-';
      if (g.pilihanBerbeda) {
        pilihanHtml = `
          <div><strong>Daftar:</strong> ${g.ekskulDaftar.map((x) => escapeHtml(x)).join(', ') || '-'}</div>
          <div class="muted" style="font-size:0.78rem;"><strong>Angket:</strong> ${g.ekskulAngket.map((x) => escapeHtml(x)).join(', ') || '-'}</div>
        `;
      }

      const idDaftarCetak = g.pendaftaranItems[0]?.id;
      const idAngketCetak = g.angketItems[0]?.id;
      const pendingIdsStr = g.pendingIds.join(',');

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <strong>${escapeHtml(g.nama_lengkap)}</strong>
            ${g.nis ? `<div class="muted" style="font-size:0.78rem;">NIS: ${escapeHtml(g.nis)}</div>` : ''}
          </td>
          <td style="white-space:nowrap;">${escapeHtml(g.kelas || '-')}</td>
          <td>${pilihanHtml}</td>
          <td>
            <div style="display:flex; flex-wrap:wrap; gap:4px;">${badgeKeterangan.join('')}</div>
          </td>
          <td>
            <span class="badge badge-${escapeHtml(g.statusUtama)}">${escapeHtml(g.statusUtama)}</span>
            ${g.statusCatatan ? `<div class="muted" style="font-size:0.74rem; margin-top:2px;">(${escapeHtml(g.statusCatatan)})</div>` : ''}
          </td>
          <td style="white-space:nowrap;">${escapeHtml(formatTanggalSingkatID(g.latest_created_at))}</td>
          <td>
            <div class="inline-actions" style="flex-wrap:nowrap;">
              ${idDaftarCetak ? `<button type="button" class="btn btn-soft btn-sm btn-cetak-daftar" data-id="${idDaftarCetak}" title="Cetak Form Pendaftaran (03.03)">🖨️ 03.03</button>` : ''}
              ${idAngketCetak ? `<button type="button" class="btn btn-soft btn-sm btn-cetak-daftar" data-id="${idAngketCetak}" title="Cetak Angket Minat (03.01)">🖨️ 03.01</button>` : ''}
              ${g.pendingIds.length > 0 ? `
                <button type="button" class="btn btn-success btn-sm btn-approve-group" data-ids="${pendingIdsStr}" data-nama="${escapeHtml(g.nama_lengkap)}" title="Setujui & Daftarkan">✓</button>
                <button type="button" class="btn btn-danger btn-sm btn-reject-group" data-ids="${pendingIdsStr}" data-nama="${escapeHtml(g.nama_lengkap)}" title="Tolak">✕</button>
              ` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');

    container.innerHTML = `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th style="width:40px;">No</th>
              <th>Nama Santri</th>
              <th>Kelas</th>
              <th>Pilihan Ekskul</th>
              <th>Keterangan Input</th>
              <th>Status</th>
              <th>Tanggal</th>
              <th style="width:150px;">Aksi</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;
    return;
  }

  container.innerHTML = list.map((p) => {
    const labelForm = p.jenis_form === 'angket_minat' ? 'Angket Minat' : 'Pendaftaran Program';
    const pilihan = [p.ekskul1?.nama_ekskul, p.ekskul2?.nama_ekskul, p.ekskul3?.nama_ekskul].filter(Boolean);
    return `
      <div class="card mb-0" style="padding:16px;">
        <div class="jurnal-top">
          <div>
            <div class="jurnal-title">${escapeHtml(p.nama_lengkap)} <span class="muted">(${escapeHtml(p.kelas)}${p.nis ? ` • ${escapeHtml(p.nis)}` : ''})</span></div>
            <div class="muted">${labelForm} • TA ${escapeHtml(p.tahun_ajaran)} • Dikirim ${escapeHtml(formatTanggalSingkatID(p.created_at))}</div>
          </div>
          <span class="badge badge-${escapeHtml(p.status)}">${escapeHtml(p.status)}</span>
        </div>

        <p style="margin-top:8px;"><strong>Pilihan Ekskul:</strong> ${pilihan.map((x, idx) => `${idx + 1}. ${escapeHtml(x)}`).join(' &nbsp;|&nbsp; ') || '-'}</p>
        ${p.alasan ? `<p class="muted" style="margin-top:4px;"><strong>Alasan:</strong> ${escapeHtml(p.alasan)}</p>` : ''}
        <p class="muted" style="margin-top:4px;"><strong>Orang Tua/Wali:</strong> ${escapeHtml(p.nama_ortu || '-')}</p>

        <div class="jurnal-footer">
          <div class="inline-actions">
            ${p.ttd_ortu ? `<div class="ttd-preview-card"><img src="${p.ttd_ortu}" alt="TTD Ortu" /><span>TTD Ortu</span></div>` : ''}
            ${p.ttd_santri ? `<div class="ttd-preview-card"><img src="${p.ttd_santri}" alt="TTD Santri" /><span>TTD Santri</span></div>` : ''}
          </div>
          <div class="inline-actions">
            <button type="button" class="btn btn-soft btn-sm btn-cetak-daftar" data-id="${p.id}">🖨️ Cetak PDF</button>
            ${p.status === 'menunggu' ? `
              <button type="button" class="btn btn-success btn-sm btn-approve-daftar" data-id="${p.id}">✓ Setujui &amp; Daftarkan</button>
              <button type="button" class="btn btn-danger btn-sm btn-reject-daftar" data-id="${p.id}">Tolak</button>
            ` : ''}
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function eksporExcelPendaftar() {
  if (ctx.profile?.role !== 'admin') return;
  const list = getFilteredPendaftaran();
  if (list.length === 0) {
    return showToast('Tidak ada data pendaftar untuk diekspor.');
  }

  const grouped = kelompokkanPendaftarPerSantri(list);

  const rows = grouped.map((g, idx) => ({
    No: idx + 1,
    NIS: g.nis || '-',
    Nama_Santri: g.nama_lengkap || '-',
    Kelas: g.kelas || '-',
    Keterangan_Input: g.keteranganText,
    Pilihan_Pendaftaran: g.ekskulDaftar.join(', ') || '-',
    Pilihan_Angket_Minat: g.ekskulAngket.join(', ') || '-',
    Status: g.statusCatatan ? `${g.statusUtama} (${g.statusCatatan})` : g.statusUtama,
    Orang_Tua_Wali: g.nama_ortu || '-',
    Tanggal_Terakhir: formatTanggalSingkatID(g.latest_created_at)
  }));

  const hitungEkskul = new Map();
  for (const g of grouped) {
    for (const nama of g.ekskulGabung) {
      hitungEkskul.set(nama, (hitungEkskul.get(nama) || 0) + 1);
    }
  }
  const rekapRows = Array.from(hitungEkskul.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'id'))
    .map(([nama, jml], i) => ({ No: i + 1, Cabang_Ekskul: nama, Jumlah_Santri: jml }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Daftar_Pendaftar');
  if (rekapRows.length > 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rekapRows), 'Rekap_Per_Ekskul');
  }
  const statusTag = $('filterStatusDaftar')?.value || 'semua';
  XLSX.writeFile(wb, `Daftar_Pendaftar_Ekskul_${statusTag}.xlsx`);
  showToast(`File Excel berisi ${rows.length} santri unik berhasil diunduh.`);
}

export async function muatPendaftaran() {
  if (ctx.profile.role !== 'admin') return;
  const status = $('filterStatusDaftar').value;
  const container = $('daftarPendaftaranList');
  const btnApproveAll = $('btnSetujuiSemuaDaftar');
  container.innerHTML = '<p class="empty-state">Memuat data pendaftaran...</p>';

  let query = supabase
    .from('pendaftaran_ekskul')
    .select(`
      *,
      ekskul1:ekskul_1_id (id, nama_ekskul),
      ekskul2:ekskul_2_id (id, nama_ekskul),
      ekskul3:ekskul_3_id (id, nama_ekskul)
    `)
    .order('created_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) {
    container.innerHTML = `<p class="empty-state">${escapeHtml(error.message)}</p>`;
    btnApproveAll?.classList.add('hidden');
    return;
  }

  cachedPendaftaran = data || [];
  updateBadgePending();
  updateTombolModeDaftar();
  renderPendaftaran();
}

async function updateBadgePending() {
  const { count } = await supabase
    .from('pendaftaran_ekskul')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'menunggu');
  const badge = $('badgePendingDaftar');
  if (count && count > 0) {
    badge.textContent = count;
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

async function prosesSetujuiSatuPendaftaran(item) {
  let siswaId = null;
  const nisBersih = (item.nis || '').trim();
  const namaBersih = (item.nama_lengkap || '').trim();
  const kelasBersih = (item.kelas || '').trim();

  if (nisBersih) {
    const { data: exList } = await supabase
      .from('siswa')
      .select('id')
      .eq('nis', nisBersih)
      .order('aktif', { ascending: false })
      .order('id', { ascending: true })
      .limit(1);
    if (exList && exList.length > 0) siswaId = exList[0].id;
  }

  if (!siswaId) {
    const { data: ex2List } = await supabase
      .from('siswa')
      .select('id')
      .ilike('nama_siswa', namaBersih)
      .ilike('kelas', kelasBersih)
      .order('aktif', { ascending: false })
      .order('id', { ascending: true })
      .limit(1);
    if (ex2List && ex2List.length > 0) siswaId = ex2List[0].id;
  }

  if (!siswaId) {
    const { data: baru, error: errS } = await supabase
      .from('siswa')
      .insert([{ nis: nisBersih || null, nama_siswa: namaBersih, kelas: kelasBersih, aktif: true }])
      .select('id')
      .single();
    if (errS) throw errS;
    siswaId = baru.id;
  }

  const ekskulIds = [item.ekskul_1_id, item.ekskul_2_id, item.ekskul_3_id].filter(Boolean);
  for (const eid of ekskulIds) {
    const { error: errAnggota } = await supabase
      .from('anggota_ekskul')
      .upsert(
        [{ ekskul_id: eid, siswa_id: siswaId, tahun_ajaran: item.tahun_ajaran || '2026/2027', aktif: true }],
        { onConflict: 'ekskul_id,siswa_id,tahun_ajaran' }
      );
    if (errAnggota) throw errAnggota;
  }

  const { error: errUp } = await supabase
    .from('pendaftaran_ekskul')
    .update({ status: 'disetujui' })
    .eq('id', item.id);
  if (errUp) throw errUp;
}

async function setujuiPendaftaran(item) {
  try {
    await prosesSetujuiSatuPendaftaran(item);
    showToast(`${item.nama_lengkap} disetujui & otomatis masuk daftar peserta ekskul!`);
    await muatPendaftaran();
    await muatMasterAdmin();
    ctx.onMasterChanged();
  } catch (err) {
    alert('Gagal memproses persetujuan: ' + err.message);
  }
}

async function setujuiGrupPendaftaran(ids, namaSantri) {
  const targetItems = cachedPendaftaran.filter((p) => ids.includes(p.id) && p.status === 'menunggu');
  if (targetItems.length === 0) return;

  try {
    for (const item of targetItems) {
      await prosesSetujuiSatuPendaftaran(item);
    }
    const labelJml = targetItems.length > 1 ? ` (${targetItems.length} formulir)` : '';
    showToast(`${namaSantri}${labelJml} disetujui & masuk daftar peserta ekskul!`);
    await muatPendaftaran();
    await muatMasterAdmin();
    ctx.onMasterChanged();
  } catch (err) {
    alert('Gagal memproses persetujuan: ' + err.message);
  }
}

async function setujuiSemuaPendaftaran() {
  const pendingList = getFilteredPendaftaran().filter((p) => p.status === 'menunggu');
  if (pendingList.length === 0) {
    return showToast('Tidak ada pendaftar yang menunggu persetujuan pada filter ini.');
  }

  const konfirmasi = confirm(
    `Setujui sekaligus ${pendingList.length} formulir yang sedang menunggu?\n\nSemua santri akan otomatis masuk ke master data dan daftar presensi ekskul pilihannya.`
  );
  if (!konfirmasi) return;

  const btn = $('btnSetujuiSemuaDaftar');
  const btnMuat = $('btnMuatPendaftaran');
  if (btn) btn.disabled = true;
  if (btnMuat) btnMuat.disabled = true;

  let berhasil = 0;
  let gagal = 0;

  for (let i = 0; i < pendingList.length; i++) {
    if (btn) btn.textContent = `Memproses (${i + 1}/${pendingList.length})...`;
    try {
      await prosesSetujuiSatuPendaftaran(pendingList[i]);
      berhasil++;
    } catch (err) {
      console.error('Gagal menyetujui:', pendingList[i].nama_lengkap, err);
      gagal++;
    }
  }

  if (btn) btn.disabled = false;
  if (btnMuat) btnMuat.disabled = false;

  await muatPendaftaran();
  await muatMasterAdmin();
  ctx.onMasterChanged();

  if (gagal === 0) {
    showToast(`Berhasil! ${berhasil} formulir disetujui & masuk daftar presensi ekskul.`);
  } else {
    alert(`Selesai diproses:\n• Berhasil: ${berhasil} formulir\n• Gagal: ${gagal} formulir\n\nSilakan klik Muat Ulang untuk mengecek sisa data yang gagal.`);
  }
}

export function initJadwalModule(context) {
  ctx = context;

  if (ctx.profile?.role === 'admin') {
    pastikanUITambahPelatih();
    pastikanUIFilterSiswaAnggota();
  }

  $('cariAdminPelatih')?.addEventListener('input', (e) => {
    renderAdminPilihPelatih(e.target.value);
  });

  // Kelola Peserta & Pindah Ekskul (Khusus Admin)
  $('filterKelolaEkskul')?.addEventListener('change', muatPesertaEkskul);
  $('btnMuatPesertaEkskul')?.addEventListener('click', muatPesertaEkskul);
  $('cariKelolaPeserta')?.addEventListener('input', renderTabelPesertaEkskul);

  $('tabelKelolaPesertaBody')?.addEventListener('click', async (e) => {
    const selectEkskul = $('filterKelolaEkskul');
    const ekskulId = Number(selectEkskul?.value);
    const namaEkskul = selectEkskul?.options[selectEkskul.selectedIndex]?.text || 'ekskul ini';

    const btnPindah = e.target.closest('.btn-pindah-peserta');
    if (btnPindah) {
      const siswaId = Number(btnPindah.dataset.siswaId);
      const peserta = cachedPesertaEkskul.find((p) => Number(p.siswa_id) === siswaId);
      if (peserta) bukaModalPindahEkskul(peserta, ekskulId, namaEkskul);
      return;
    }

    const btnKeluar = e.target.closest('.btn-keluar-peserta');
    if (btnKeluar) {
      const siswaId = Number(btnKeluar.dataset.siswaId);
      const namaSantri = btnKeluar.dataset.nama || 'santri ini';
      if (!confirm(`Keluarkan ${namaSantri} dari daftar peserta ${namaEkskul}?`)) return;

      btnKeluar.disabled = true;
      btnKeluar.textContent = 'Memproses...';

      const { error } = await supabase.rpc('admin_keluarkan_peserta_ekskul', {
        p_ekskul_id: ekskulId,
        p_siswa_id: siswaId
      });

      if (error) {
        btnKeluar.disabled = false;
        btnKeluar.textContent = '✕ Keluarkan';
        return alert('Gagal mengeluarkan peserta: ' + error.message);
      }

      showToast(`${namaSantri} dikeluarkan dari ${namaEkskul}.`);
      await muatPesertaEkskul();
      ctx.onMasterChanged();
    }
  });

  // Modal Pindah Ekskul
  $('btnTutupModalPindah')?.addEventListener('click', tutupModalPindahEkskul);
  $('btnBatalPindahEkskul')?.addEventListener('click', tutupModalPindahEkskul);
  $('modalPindahEkskul')?.addEventListener('click', (e) => {
    if (e.target === $('modalPindahEkskul')) tutupModalPindahEkskul();
  });

  $('formPindahEkskul')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const siswaId = Number($('pindahSiswaId').value);
    const asalId = Number($('pindahEkskulAsalId').value);
    const tujuanId = Number($('pindahEkskulTujuan').value);
    const tahunAjaran = $('pindahTahunAjaran').value || '2026/2027';

    if (!tujuanId) return showToast('Pilih cabang ekskul tujuan terlebih dahulu.');

    const btn = $('btnSimpanPindahEkskul');
    btn.disabled = true;
    btn.textContent = 'Memindahkan...';

    try {
      const { error } = await supabase.rpc('admin_pindah_peserta_ekskul', {
        p_siswa_id: siswaId,
        p_ekskul_asal_id: asalId,
        p_ekskul_tujuan_id: tujuanId,
        p_tahun_ajaran: tahunAjaran
      });
      if (error) throw error;

      tutupModalPindahEkskul();
      showToast('Santri berhasil dipindahkan ke cabang ekskul tujuan!');
      await muatPesertaEkskul();
      ctx.onMasterChanged();
    } catch (err) {
      alert('Gagal memindahkan santri: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Pindahkan Sekarang';
    }
  });

  // Modal Naik / Lulus Kelas Massal
  $('btnBukaNaikKelas')?.addEventListener('click', bukaModalNaikKelas);
  $('btnTutupModalNaikKelas')?.addEventListener('click', tutupModalNaikKelas);
  $('btnBatalNaikKelas')?.addEventListener('click', tutupModalNaikKelas);
  $('modalNaikKelas')?.addEventListener('click', (e) => {
    if (e.target === $('modalNaikKelas')) tutupModalNaikKelas();
  });

  $('naikKelasAksi')?.addEventListener('change', (e) => {
    const isLulus = e.target.value === 'lulus';
    $('wrapNaikKelasTujuan').classList.toggle('hidden', isLulus);
    $('naikKelasTujuan').required = !isLulus;
    $('infoLulusKelas').classList.toggle('hidden', !isLulus);
  });

  $('formNaikKelas')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const kelasAsal = $('naikKelasAsal').value;
    const aksi = $('naikKelasAksi').value;
    const kelasTujuan = $('naikKelasTujuan').value.trim();

    if (!kelasAsal) return showToast('Pilih kelas asal terlebih dahulu.');
    if (aksi === 'naik' && !kelasTujuan) return showToast('Ketik nama kelas tujuan.');
    if (aksi === 'naik' && kelasTujuan.toLowerCase() === kelasAsal.toLowerCase()) {
      return showToast('Nama kelas tujuan harus berbeda dengan kelas asal.');
    }

    const pesanKonfirmasi = aksi === 'lulus'
      ? `Luluskan & nonaktifkan seluruh santri di kelas "${kelasAsal}"?\n\nSantri tidak akan muncul lagi di daftar presensi & formulir pendaftaran.`
      : `Pindahkan seluruh santri aktif dari kelas "${kelasAsal}" ke kelas "${kelasTujuan}"?`;
    if (!confirm(pesanKonfirmasi)) return;

    const btn = $('btnSimpanNaikKelas');
    btn.disabled = true;
    btn.textContent = 'Memproses...';

    try {
      const { data: jumlah, error } = await supabase.rpc('admin_ubah_kelas_massal', {
        p_kelas_asal: kelasAsal,
        p_aksi: aksi,
        p_kelas_tujuan: aksi === 'naik' ? kelasTujuan : null
      });
      if (error) throw error;

      tutupModalNaikKelas();
      const infoHasil = aksi === 'lulus'
        ? `${jumlah ?? 0} santri kelas ${kelasAsal} berhasil dinonaktifkan (lulus).`
        : `${jumlah ?? 0} santri berhasil dipindahkan dari ${kelasAsal} ke ${kelasTujuan}.`;
      showToast(infoHasil);
      await muatMasterAdmin();
      ctx.onMasterChanged();
    } catch (err) {
      alert('Gagal memproses perubahan kelas: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Proses Sekarang';
    }
  });

  $('filterJadwalPesantren')?.addEventListener('change', muatJadwal);
  $('filterJadwalJenjang')?.addEventListener('change', muatJadwal);
  $('btnCetakJadwal0302').addEventListener('click', () => {
    const first = cachedJadwal[0] || {};
    cetakForm0302(cachedJadwal, {
      pesantren: $('filterJadwalPesantren')?.value || first.pesantren || 'Putra / Putri',
      semester: first.semester || 'Ganjil',
      tahun: first.tahun_ajaran || '2026/2027'
    });
  });

  // Modal Edit Jadwal Ekstrakurikuler (Khusus Admin)
  $('btnTutupModalEditJadwal')?.addEventListener('click', tutupModalEditJadwal);
  $('btnBatalEditJadwal')?.addEventListener('click', tutupModalEditJadwal);
  $('modalEditJadwal')?.addEventListener('click', (e) => {
    if (e.target === $('modalEditJadwal')) tutupModalEditJadwal();
  });

  $('formEditJadwal')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = Number($('editEkskulId').value);
    if (!id) return;

    const btn = $('btnSimpanEditJadwal');
    btn.disabled = true;
    btn.textContent = 'Menyimpan...';

    try {
      const payload = {
        nama_ekskul: $('editNamaEkskul').value.trim(),
        program_eskul: $('editProgramEkskul').value.trim() || null,
        hari_latihan: $('editHariEkskul').value.trim() || null,
        jam_latihan: $('editJamEkskul').value.trim() || null,
        lokasi: $('editLokasiEkskul').value.trim() || null,
        target_kelas: $('editKelasEkskul').value.trim() || null,
        pesantren: $('editPesantrenEkskul').value,
        semester: $('editSemesterEkskul').value,
        tahun_ajaran: $('editTahunEkskul').value.trim() || '2026/2027'
      };
      if ($('editJenjangEkskul')) {
        payload.jenjang = $('editJenjangEkskul').value;
      }

      const { error } = await supabase
        .from('ekskul')
        .update(payload)
        .eq('id', id);

      if (error) throw error;

      tutupModalEditJadwal();
      showToast('Jadwal ekstrakurikuler berhasil diperbarui!');
      await muatJadwal();
      await muatMasterAdmin();
      ctx.onMasterChanged();
    } catch (err) {
      alert('Gagal menyimpan perubahan: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Perubahan';
    }
  });

  // Refresh, Edit Nama, Hapus & Reset Kata Sandi Pelatih (Khusus Admin)
  $('btnMuatAkunPelatih')?.addEventListener('click', muatAkunPelatihAdmin);
  $('tabelAkunPelatihBody')?.addEventListener('click', async (e) => {
    const btnEditNama = e.target.closest('.btn-edit-nama-pelatih');
    if (btnEditNama) {
      const namaLama = btnEditNama.dataset.nama || '';
      const namaBaru = prompt('Ubah nama lengkap pelatih:', namaLama);
      if (namaBaru === null) return;
      const bersih = namaBaru.trim();
      if (!bersih) return alert('Nama pelatih tidak boleh kosong.');
      if (bersih === namaLama) return;

      btnEditNama.disabled = true;
      btnEditNama.textContent = 'Menyimpan...';
      const { error } = await supabase.rpc('admin_edit_nama_pelatih', {
        p_pelatih_id: btnEditNama.dataset.id,
        p_nama_baru: bersih
      });
      btnEditNama.disabled = false;
      btnEditNama.textContent = '✏️ Nama';

      if (error) return alert('Gagal mengubah nama pelatih: ' + error.message);
      showToast(`Nama pelatih diperbarui menjadi "${bersih}".`);
      await Promise.all([muatAkunPelatihAdmin(), muatJadwal(), muatMasterAdmin()]);
      return;
    }

    const btnHapus = e.target.closest('.btn-hapus-pelatih');
    if (btnHapus) {
      const nama = btnHapus.dataset.nama || 'pelatih ini';
      const konfirmasi = confirm(
        `Hapus akun pelatih "${nama}"?\n\n` +
        `• Jika belum punya riwayat jurnal: akun dihapus permanen.\n` +
        `• Jika sudah pernah mengisi jurnal: akun dinonaktifkan (tidak bisa login & hilang dari daftar), tetapi riwayat jurnal/honor lama tetap aman.`
      );
      if (!konfirmasi) return;

      btnHapus.disabled = true;
      btnHapus.textContent = 'Menghapus...';

      const { data: hasil, error } = await supabase.rpc('admin_hapus_akun_pelatih', {
        p_pelatih_id: btnHapus.dataset.id
      });

      if (error) {
        btnHapus.disabled = false;
        btnHapus.textContent = '🗑️ Hapus';
        return alert('Gagal menghapus akun pelatih: ' + error.message);
      }

      showToast(hasil?.message || `Akun pelatih "${nama}" berhasil dihapus.`);
      await Promise.all([muatAkunPelatihAdmin(), muatJadwal(), muatMasterAdmin()]);
      ctx.onMasterChanged();
      return;
    }

    const btn = e.target.closest('.btn-reset-sandi');
    if (!btn) return;
    const nama = btn.dataset.nama;
    const sandiBaru = prompt(
      `Masukkan kata sandi baru untuk ${nama} (minimal 6 karakter).\nBiarkan 12345678 untuk reset ke sandi awal:`,
      '12345678'
    );
    if (sandiBaru === null) return;
    if (sandiBaru.trim().length < 6) {
      return alert('Kata sandi baru minimal 6 karakter.');
    }

    btn.disabled = true;
    btn.textContent = 'Mereset...';
    const { error } = await supabase.rpc('admin_reset_sandi_pelatih', {
      target_user_id: btn.dataset.id,
      sandi_baru: sandiBaru.trim()
    });
    btn.disabled = false;
    btn.textContent = '🔄 Reset Sandi';

    if (error) return alert('Gagal mereset sandi: ' + error.message);
    showToast(`Kata sandi ${nama} berhasil diatur ke "${sandiBaru.trim()}".`);
    await muatAkunPelatihAdmin();
  });

  $('tabelJadwalBody').addEventListener('click', async (e) => {
    const btnLepas = e.target.closest('.btn-lepas-pelatih');
    if (btnLepas) {
      const ekskulId = Number(btnLepas.dataset.ekskulId);
      const pelatihId = btnLepas.dataset.pelatihId;
      const namaEkskul = btnLepas.dataset.ekskulNama;
      const namaPelatih = btnLepas.dataset.pelatihNama;

      if (!confirm(`Lepas ${namaPelatih} dari cabang ${namaEkskul}?`)) return;

      btnLepas.disabled = true;
      const { data: deleted, error } = await supabase
        .from('ekskul_pelatih')
        .delete()
        .eq('ekskul_id', ekskulId)
        .eq('pelatih_id', pelatihId)
        .select('ekskul_id');

      if (error) {
        btnLepas.disabled = false;
        return alert('Gagal melepas pelatih: ' + error.message);
      }
      if (!deleted || deleted.length === 0) {
        btnLepas.disabled = false;
        return alert('Izin hapus pada tabel ekskul_pelatih belum aktif di Supabase. Jalankan izin DELETE admin terlebih dahulu.');
      }

      showToast(`${namaPelatih} dilepas dari ${namaEkskul}.`);
      await muatJadwal();
      await muatAkunPelatihAdmin();
      ctx.onMasterChanged();
      return;
    }

    const btnTugaskan = e.target.closest('.btn-pilih-tugaskan');
    if (btnTugaskan) {
      const ekskulId = btnTugaskan.dataset.ekskulId;
      const namaEkskul = btnTugaskan.dataset.ekskulNama;
      const selectEkskul = $('adminPilihEkskulPelatih');
      const formTugaskan = $('formTugaskanPelatih');
      const inputCari = $('cariAdminPelatih');

      if (selectEkskul) selectEkskul.value = ekskulId;
      if (inputCari) {
        inputCari.value = '';
        renderAdminPilihPelatih('');
      }
      formTugaskan?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => inputCari?.focus(), 350);
      showToast(`Pilih pelatih untuk cabang ${namaEkskul}.`);
      return;
    }

    const btnEdit = e.target.closest('.btn-edit-ekskul');
    if (btnEdit) {
      const item = cachedJadwal.find((x) => x.id === Number(btnEdit.dataset.id));
      if (item) bukaModalEditJadwal(item);
      return;
    }

    const btn = e.target.closest('.btn-hapus-ekskul');
    if (!btn) return;
    if (!confirm('Nonaktifkan cabang ekskul ini dari jadwal aktif?')) return;
    const { error } = await supabase.from('ekskul').update({ aktif: false }).eq('id', Number(btn.dataset.id));
    if (error) return alert(error.message);
    showToast('Ekskul dihapus dari jadwal aktif.');
    await muatJadwal();
    await muatMasterAdmin();
    ctx.onMasterChanged();
  });

  $('formTambahEkskul').addEventListener('submit', async (e) => {
    e.preventDefault();
    const jenjangVal = $('adminJenjangEkskul')?.value || 'SMA';
    let namaEkskul = $('adminNamaEkskul').value.trim();
    if (namaEkskul && !/\((smp|sma)\)\s*$/i.test(namaEkskul) && $('adminJenjangEkskul')) {
      namaEkskul = `${namaEkskul} (${jenjangVal})`;
    }

    const { error } = await supabase.from('ekskul').insert([{
      pesantren: $('adminPesantrenEkskul').value,
      jenjang: jenjangVal,
      program_eskul: $('adminProgramEkskul').value.trim() || null,
      nama_ekskul: namaEkskul,
      hari_latihan: $('adminHariEkskul').value.trim() || null,
      jam_latihan: $('adminJamEkskul').value.trim() || null,
      target_kelas: $('adminKelasEkskul').value.trim() || (jenjangVal === 'SMP' ? 'VII - IX' : 'X - XII'),
      lokasi: $('adminLokasiEkskul').value.trim() || null,
      semester: $('adminSemesterEkskul').value,
      tahun_ajaran: $('adminTahunEkskul').value.trim() || '2026/2027'
    }]);
    if (error) return alert(error.message);
    showToast(`Cabang ${namaEkskul} berhasil disimpan!`);
    e.target.reset();
    await muatJadwal();
    await muatMasterAdmin();
    ctx.onMasterChanged();
  });

  $('formTugaskanPelatih').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pelatihId = $('adminPilihPelatih').value;
    const ekskulId = Number($('adminPilihEkskulPelatih').value);
    if (!pelatihId) return showToast('Silakan pilih akun pelatih terlebih dahulu.');
    if (!ekskulId) return showToast('Silakan pilih cabang ekskul terlebih dahulu.');

    const { error } = await supabase.from('ekskul_pelatih').insert([{
      pelatih_id: pelatihId,
      ekskul_id: ekskulId
    }]);
    if (error) {
      if (error.code === '23505') {
        return showToast('Pelatih tersebut sudah ditugaskan pada cabang ekskul ini.');
      }
      return alert(error.message);
    }

    showToast('Pelatih berhasil ditugaskan!');
    if ($('cariAdminPelatih')) {
      $('cariAdminPelatih').value = '';
      renderAdminPilihPelatih('');
    }
    await muatJadwal();
    await muatAkunPelatihAdmin();
    ctx.onMasterChanged();
  });

  $('formTambahSiswa').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { error } = await supabase.from('siswa').insert([{
      nis: $('adminNisSiswa').value.trim() || null,
      nama_siswa: $('adminNamaSiswa').value.trim(),
      kelas: $('adminKelasSiswa').value.trim()
    }]);
    if (error) return alert(error.message);
    showToast('Data santri berhasil ditambahkan!');
    e.target.reset();
    await muatMasterAdmin();
    ctx.onMasterChanged();
  });

  $('formTambahAnggota').addEventListener('submit', async (e) => {
    e.preventDefault();
    const siswaId = Number($('adminPilihSiswa').value);
    const ekskulId = Number($('adminPilihEkskulSiswa').value);
    if (!siswaId) return showToast('Silakan pilih santri terlebih dahulu.');
    if (!ekskulId) return showToast('Silakan pilih cabang ekskul terlebih dahulu.');

    const { error } = await supabase
      .from('anggota_ekskul')
      .upsert(
        [{
          siswa_id: siswaId,
          ekskul_id: ekskulId,
          tahun_ajaran: '2026/2027',
          aktif: true
        }],
        { onConflict: 'ekskul_id,siswa_id,tahun_ajaran' }
      );
    if (error) return alert(error.message);

    showToast('Santri berhasil ditambahkan ke peserta ekskul!');
    if ($('cariAdminSiswa')) {
      $('cariAdminSiswa').value = '';
      renderAdminPilihSiswa();
    }
    await muatPesertaEkskul();
    ctx.onMasterChanged();
  });

  $('btnDownloadTemplateSiswa').addEventListener('click', () => {
    const contoh = [
      { NIS: '2026001', Nama: 'Ahmad Fauzan', Kelas: 'X-A', Ekskul: 'Voli (SMA)' },
      { NIS: '2026002', Nama: 'Muhammad Rizky', Kelas: '8-B', Ekskul: 'Futsal (SMP)' }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(contoh), 'Template_Santri');
    XLSX.writeFile(wb, 'Template_Import_Santri_Ekskul.xlsx');
  });

  $('btnProsesImportSiswa').addEventListener('click', async () => {
    const file = $('inputImportExcel').files[0];
    if (!file) return showToast('Pilih file Excel (.xlsx/.csv) terlebih dahulu.');

    const statusEl = $('importStatusText');
    statusEl.textContent = 'Membaca file Excel...';

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
      if (rows.length === 0) throw new Error('File Excel kosong.');

      const { data: ekskulAll } = await supabase.from('ekskul').select('id, nama_ekskul').eq('aktif', true);
      const mapEkskul = new Map((ekskulAll || []).map((e) => [e.nama_ekskul.toLowerCase().trim(), e.id]));

      let sukses = 0;
      for (const r of rows) {
        const nama = String(r.Nama || r.nama || r.nama_siswa || '').trim();
        const kelas = String(r.Kelas || r.kelas || '').trim();
        const nis = String(r.NIS || r.nis || '').trim() || null;
        const namaEkskul = String(r.Ekskul || r.ekskul || '').trim().toLowerCase();
        if (!nama || !kelas) continue;

        let siswaId = null;
        if (nis) {
          const { data: ex } = await supabase.from('siswa').select('id').eq('nis', nis).maybeSingle();
          if (ex) siswaId = ex.id;
        }
        if (!siswaId) {
          const { data: baru } = await supabase
            .from('siswa')
            .insert([{ nis, nama_siswa: nama, kelas }])
            .select('id')
            .maybeSingle();
          if (baru) siswaId = baru.id;
        }

        if (siswaId) {
          sukses++;
          let targetEkskulId = mapEkskul.get(namaEkskul);
          if (!targetEkskulId && namaEkskul) {
            const isSmp = /\bsmp\b/i.test(kelas) || /^(kelas\s+|kls\.?\s*)?(viii|vii|ix|7|8|9)($|[\s\-./a-z])/i.test(kelas);
            const suffix = isSmp ? ' (smp)' : ' (sma)';
            targetEkskulId = mapEkskul.get(namaEkskul + suffix);
          }
          if (targetEkskulId) {
            await supabase
              .from('anggota_ekskul')
              .upsert([{ ekskul_id: targetEkskulId, siswa_id: siswaId, tahun_ajaran: '2026/2027', aktif: true }],
                { onConflict: 'ekskul_id,siswa_id,tahun_ajaran' });
          }
        }
      }

      statusEl.textContent = `Selesai! ${sukses} data santri berhasil diproses.`;
      showToast(`Import selesai: ${sukses} santri masuk.`);
      $('inputImportExcel').value = '';
      await muatMasterAdmin();
      ctx.onMasterChanged();
    } catch (err) {
      statusEl.textContent = 'Error: ' + err.message;
    }
  });

  // Pendaftaran Santri (Khusus Admin): Mode List Ringkas (1 Nama / Santri), Filter & Ekspor Excel
  $('filterStatusDaftar').addEventListener('change', muatPendaftaran);
  $('filterEkskulDaftar')?.addEventListener('change', renderPendaftaran);
  $('cariPendaftar')?.addEventListener('input', renderPendaftaran);
  $('btnMuatPendaftaran').addEventListener('click', muatPendaftaran);
  $('btnSetujuiSemuaDaftar')?.addEventListener('click', setujuiSemuaPendaftaran);
  $('btnExportPendaftarExcel')?.addEventListener('click', eksporExcelPendaftar);

  $('btnModeListDaftar')?.addEventListener('click', () => {
    modeTampilDaftar = 'list';
    updateTombolModeDaftar();
    renderPendaftaran();
  });

  $('btnModeKartuDaftar')?.addEventListener('click', () => {
    modeTampilDaftar = 'kartu';
    updateTombolModeDaftar();
    renderPendaftaran();
  });

  $('daftarPendaftaranList').addEventListener('click', async (e) => {
    const btnCetak = e.target.closest('.btn-cetak-daftar');
    if (btnCetak) {
      const item = cachedPendaftaran.find((p) => p.id === Number(btnCetak.dataset.id));
      if (!item) return;
      if (item.jenis_form === 'angket_minat') cetakForm0301(item);
      else cetakForm0303(item);
      return;
    }

    const btnApproveGroup = e.target.closest('.btn-approve-group');
    if (btnApproveGroup) {
      const ids = (btnApproveGroup.dataset.ids || '').split(',').map(Number).filter(Boolean);
      const nama = btnApproveGroup.dataset.nama || 'Santri';
      await setujuiGrupPendaftaran(ids, nama);
      return;
    }

    const btnRejectGroup = e.target.closest('.btn-reject-group');
    if (btnRejectGroup) {
      const ids = (btnRejectGroup.dataset.ids || '').split(',').map(Number).filter(Boolean);
      const nama = btnRejectGroup.dataset.nama || 'santri ini';
      if (ids.length === 0) return;
      const msg = ids.length > 1
        ? `Tolak semua (${ids.length}) formulir menunggu milik ${nama}?`
        : `Tolak pendaftaran milik ${nama}?`;
      if (!confirm(msg)) return;

      const { error } = await supabase
        .from('pendaftaran_ekskul')
        .update({ status: 'ditolak' })
        .in('id', ids);
      if (error) return alert(error.message);
      showToast(`Pendaftaran ${nama} ditolak.`);
      await muatPendaftaran();
      return;
    }

    const btnApprove = e.target.closest('.btn-approve-daftar');
    if (btnApprove) {
      const item = cachedPendaftaran.find((p) => p.id === Number(btnApprove.dataset.id));
      if (item) await setujuiPendaftaran(item);
      return;
    }

    const btnReject = e.target.closest('.btn-reject-daftar');
    if (btnReject) {
      const { error } = await supabase
        .from('pendaftaran_ekskul')
        .update({ status: 'ditolak' })
        .eq('id', Number(btnReject.dataset.id));
      if (error) return alert(error.message);
      showToast('Pendaftaran ditolak.');
      await muatPendaftaran();
    }
  });
}
