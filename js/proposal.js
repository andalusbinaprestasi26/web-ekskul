import {
  supabase, $, showToast, escapeHtml, getTodayISO, getMonthRange,
  formatWaktuWIB, SignaturePad, buatFotoBerwatermark, uploadFotoKeDrive
} from './config.js';
import { cetakForm0304, cetakForm0306 } from './cetak.js';

let ctx = { user: null, profile: null, onDataChanged: () => {} };
let cachedRiwayat = [];
let cachedRekapPelatih = [];
let signaturePad = null;

let rawPhotoFile = null;
let watermarkedBase64 = null;
let photoCaptureTimeISO = null;
let gpsState = { ready: false, lat: null, lng: null, address: 'Lokasi belum terdeteksi' };

function setGpsUI(status, text) {
  const badge = $('gpsBadge');
  badge.className = `gps-banner gps-${status}`;
  $('gpsText').textContent = text;
}

export async function deteksiLokasiGPS() {
  if (!navigator.geolocation) {
    gpsState = { ready: false, lat: null, lng: null, address: 'Perangkat tidak mendukung GPS' };
    setGpsUI('error', gpsState.address);
    return;
  }
  setGpsUI('loading', 'Mencari titik koordinat GPS...');

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        let address = `Koordinat ${lat}, ${lng}`;
        try {
          const res = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=17&accept-language=id`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.display_name) {
              address = data.display_name.split(',').slice(0, 4).join(',').trim();
            }
          }
        } catch { /* fallback ke koordinat */ }

        gpsState = { ready: true, lat, lng, address };
        setGpsUI('ready', `${address} (${lat}, ${lng})`);
        if (rawPhotoFile) await renderWatermarkFoto(rawPhotoFile);
        resolve();
      },
      (err) => {
        const msg = err.code === 1
          ? 'Izin lokasi ditolak browser. Aktifkan izin lokasi lalu klik Perbarui GPS.'
          : 'Gagal mendapatkan sinyal GPS. Klik Perbarui GPS untuk mencoba lagi.';
        gpsState = { ready: false, lat: null, lng: null, address: 'Lokasi tidak terdeteksi' };
        setGpsUI('error', msg);
        resolve();
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
  });
}

async function renderWatermarkFoto(file) {
  try {
    $('fotoStatusText').textContent = 'Memproses kompresi & stempel GPS...';
    const sel = $('inputEkskul');
    const namaEkskul = sel.value ? sel.options[sel.selectedIndex].text : 'Ekstrakurikuler';
    const hasil = await buatFotoBerwatermark(file, {
      namaEkskul,
      namaPelatih: ctx.profile?.nama_lengkap || 'Pembina',
      captureTimeISO: photoCaptureTimeISO,
      gpsReady: gpsState.ready,
      address: gpsState.address,
      lat: gpsState.lat,
      lng: gpsState.lng
    });
    watermarkedBase64 = hasil.base64;
    $('fotoPreview').src = hasil.dataUrl;
    $('fotoPreviewWrap').classList.remove('hidden');
    $('fotoStatusText').textContent = `Siap diunggah: ${file.name}`;
  } catch (err) {
    showToast(err.message);
  }
}

function hitungLivePersentase() {
  const items = document.querySelectorAll('.presensi-item');
  const badge = $('livePersenBadge');
  if (items.length === 0) {
    badge.classList.add('hidden');
    return 0;
  }
  let hadir = 0;
  items.forEach((item) => {
    const id = item.dataset.siswaId;
    const checked = item.querySelector(`input[name="status_${id}"]:checked`);
    if (checked && checked.value === 'Hadir') hadir++;
  });
  const persen = Math.round((hadir / items.length) * 100);
  badge.textContent = `Hadir: ${hadir}/${items.length} (${persen}%)`;
  badge.classList.remove('hidden');
  return persen;
}

export async function muatDropdownEkskul() {
  let daftarEkskul = [];
  if (ctx.profile.role === 'admin') {
    const { data } = await supabase
      .from('ekskul')
      .select('id, nama_ekskul, pesantren, jenjang, jam_latihan, semester, tahun_ajaran')
      .eq('aktif', true)
      .order('nama_ekskul');
    daftarEkskul = data || [];
  } else {
    const { data } = await supabase
      .from('ekskul_pelatih')
      .select('ekskul:ekskul_id (id, nama_ekskul, pesantren, jenjang, jam_latihan, semester, tahun_ajaran)')
      .eq('pelatih_id', ctx.user.id);
    daftarEkskul = (data || []).map((r) => r.ekskul).filter(Boolean);
  }

  const opts = daftarEkskul
    .map((e) => `<option value="${e.id}" data-pesantren="${escapeHtml(e.pesantren || 'Putra')}" data-jenjang="${escapeHtml(e.jenjang || 'SMA')}" data-jam="${escapeHtml(e.jam_latihan || '')}" data-semester="${escapeHtml(e.semester || 'Ganjil')}" data-tahun="${escapeHtml(e.tahun_ajaran || '2026/2027')}">${escapeHtml(e.nama_ekskul)}</option>`)
    .join('');

  $('inputEkskul').innerHTML = `<option value="">-- Pilih Ekskul --</option>${opts}`;
  $('filterEkskul').innerHTML = `<option value="">Semua Ekskul</option>${opts}`;
}

export async function muatRiwayat() {
  const bulan = $('filterBulan').value;
  const ekskulId = $('filterEkskul').value;
  const statusFilter = $('filterStatusJurnal').value;
  const container = $('daftarRiwayatJurnal');
  container.innerHTML = '<div class="card"><p class="empty-state">Memuat riwayat kegiatan...</p></div>';

  let query = supabase
    .from('jurnal_kegiatan')
    .select(`
      id, pelatih_id, tanggal, jam_pelaksanaan, pertemuan_ke, pesantren, jenjang, semester, tahun_pelajaran,
      kompetensi_dasar, materi, kegiatan, catatan, foto_url, ttd_data,
      waktu_ambil, lokasi_teks, latitude, longitude, persentase_hadir, status_validasi,
      ekskul:ekskul_id (nama_ekskul),
      pelatih:pelatih_id (nama_lengkap),
      presensi_siswa (status, siswa:siswa_id (nama_siswa, kelas))
    `)
    .order('tanggal', { ascending: false })
    .order('created_at', { ascending: false });

  if (bulan) {
    const { start, end } = getMonthRange(bulan);
    query = query.gte('tanggal', start).lte('tanggal', end);
  }
  if (ekskulId) query = query.eq('ekskul_id', Number(ekskulId));
  if (statusFilter) query = query.eq('status_validasi', statusFilter);

  const { data, error } = await query;
  if (error) {
    container.innerHTML = `<div class="card"><p class="empty-state">Gagal memuat: ${escapeHtml(error.message)}</p></div>`;
    return;
  }

  cachedRiwayat = data || [];
  renderRiwayat(cachedRiwayat);
  if (ctx.profile.role === 'admin') renderRekapPelatih(cachedRiwayat);
}

function renderRiwayat(list) {
  const container = $('daftarRiwayatJurnal');
  if (list.length === 0) {
    container.innerHTML = '<div class="card"><p class="empty-state">Belum ada jurnal pada filter ini.</p></div>';
    return;
  }

  const isAdmin = ctx.profile.role === 'admin';
  container.innerHTML = list.map((j) => {
    const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
    (j.presensi_siswa || []).forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
    const total = c.Hadir + c.Sakit + c.Izin + c.Alpa;
    const persen = total > 0 ? Math.round((c.Hadir / total) * 100) : (j.persentase_hadir ?? 0);

    const waktuInfo = j.waktu_ambil ? formatWaktuWIB(new Date(j.waktu_ambil)) : j.tanggal;
    const mapChip = (j.latitude && j.longitude)
      ? `<a class="chip chip-map" href="https://www.google.com/maps?q=${j.latitude},${j.longitude}" target="_blank" rel="noopener">📍 ${escapeHtml(j.lokasi_teks || `${j.latitude}, ${j.longitude}`)}</a>`
      : (j.lokasi_teks ? `<span class="chip">📍 ${escapeHtml(j.lokasi_teks)}</span>` : '');

    const ttdHtml = (j.ttd_data && j.ttd_data.startsWith('data:image/'))
      ? `<div class="ttd-preview-card"><img src="${j.ttd_data}" alt="TTD Pembina" /><span>TTD Pembina</span></div>`
      : `<span class="muted">Tanpa TTD</span>`;

    const bolehHapus = isAdmin || (j.pelatih_id === ctx.user.id && j.status_validasi !== 'disetujui');

    const tombolAdmin = isAdmin ? `
      <button type="button" class="btn btn-soft btn-sm btn-cetak-0304" data-id="${j.id}">🖨️ Absensi 03.04</button>
      <button type="button" class="btn btn-success btn-sm btn-validasi" data-id="${j.id}" data-status="disetujui">Setujui</button>
      <button type="button" class="btn btn-danger btn-sm btn-validasi" data-id="${j.id}" data-status="ditolak">Tolak</button>
    ` : '';

    const tombolHapus = bolehHapus ? `
      <button type="button" class="btn btn-danger btn-sm btn-hapus-jurnal" data-id="${j.id}" data-ekskul="${escapeHtml(j.ekskul?.nama_ekskul || 'Jurnal')}">🗑️ Hapus</button>
    ` : '';

    return `
      <article class="jurnal-card">
        <a href="${escapeHtml(j.foto_url || '#')}" target="_blank" rel="noopener">
          <img class="jurnal-thumb" src="${escapeHtml(j.foto_url || '')}" alt="Dokumentasi latihan" loading="lazy" />
        </a>
        <div>
          <div class="jurnal-top">
            <div>
              <div class="jurnal-title">${escapeHtml(j.ekskul?.nama_ekskul || '-')} <span class="muted">• Pert. ke-${j.pertemuan_ke ?? 1}</span></div>
              <div class="muted">Pembina: <strong>${escapeHtml(j.pelatih?.nama_lengkap || '-')}</strong> • ${escapeHtml(j.pesantren || 'Putra')} (${escapeHtml(j.jenjang || 'SMA')})</div>
            </div>
            <span class="badge badge-${escapeHtml(j.status_validasi)}">${escapeHtml(j.status_validasi)}</span>
          </div>

          ${j.kompetensi_dasar ? `<p class="muted"><strong>KD:</strong> ${escapeHtml(j.kompetensi_dasar)}</p>` : ''}
          <p><strong>Materi:</strong> ${escapeHtml(j.materi)}</p>
          ${j.kegiatan ? `<p class="muted"><strong>Kegiatan:</strong> ${escapeHtml(j.kegiatan)}</p>` : ''}
          ${j.catatan ? `<p class="muted">Catatan: ${escapeHtml(j.catatan)}</p>` : ''}

          <div class="meta-chips">
            <span class="chip">🕒 ${escapeHtml(waktuInfo)}</span>
            ${mapChip}
            <span class="chip">👥 Hadir ${persen}% (H:${c.Hadir} S:${c.Sakit} I:${c.Izin} A:${c.Alpa})</span>
          </div>

          <div class="jurnal-footer">
            ${ttdHtml}
            <div class="inline-actions">
              ${tombolAdmin}
              ${tombolHapus}
            </div>
          </div>
        </div>
      </article>
    `;
  }).join('');
}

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
        'Ditolak': 0,
        'Total Sesi': 0
      });
    }
    const row = map.get(key);
    row['Total Sesi']++;
    if (j.status_validasi === 'disetujui') row['Disetujui']++;
    if (j.status_validasi === 'menunggu') row['Menunggu']++;
    if (j.status_validasi === 'ditolak') row['Ditolak']++;
  });

  cachedRekapPelatih = Array.from(map.values());
  const tbody = $('rekapPelatihBody');
  if (cachedRekapPelatih.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Tidak ada data pada filter ini.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedRekapPelatih.map((r) => `
    <tr>
      <td><strong>${escapeHtml(r['Nama Pelatih'])}</strong></td>
      <td>${escapeHtml(r['Ekstrakurikuler'])}</td>
      <td><strong style="color:#16a34a;">${r['Disetujui']}</strong></td>
      <td>${r['Menunggu']}</td>
      <td>${r['Ditolak']}</td>
      <td><strong>${r['Total Sesi']}</strong></td>
    </tr>
  `).join('');
}

export function initJurnalModule(context) {
  ctx = context;
  signaturePad = new SignaturePad($('ttdCanvas'), $('ttdHint'));

  const today = getTodayISO();
  $('inputTanggal').value = today;
  $('filterBulan').value = today.slice(0, 7);

  $('btnRefreshGps').addEventListener('click', deteksiLokasiGPS);
  $('btnClearTtd').addEventListener('click', () => signaturePad.clear());
  $('btnMuatRiwayat').addEventListener('click', muatRiwayat);

  // Proposal Honor Bulanan (khusus Admin, dimuat aman saat tombol diklik)
  $('btnBukaProposalHonor')?.addEventListener('click', async () => {
    try {
      const mod = await import('./proposal.js');
      mod.bukaModalProposalHonor({
        riwayat: cachedRiwayat,
        bulan: $('filterBulan').value,
        profile: ctx.profile
      });
    } catch (err) {
      alert('Gagal membuka modal proposal. Pastikan file js/proposal.js ada di dalam folder js/.\nDetail: ' + err.message);
    }
  });

  // Saat memilih ekskul: isi otomatis metadata + hitung Pertemuan ke-N + muat daftar siswa
  $('inputEkskul').addEventListener('change', async (e) => {
    const sel = e.target;
    const ekskulId = sel.value;
    const container = $('daftarPresensiSiswa');
    const info = $('jumlahSiswaInfo');
    const btnHadirSemua = $('btnHadirSemua');

    if (rawPhotoFile) await renderWatermarkFoto(rawPhotoFile);

    if (!ekskulId) {
      info.textContent = 'Pilih cabang ekskul untuk menampilkan daftar peserta';
      btnHadirSemua.classList.add('hidden');
      $('livePersenBadge').classList.add('hidden');
      container.innerHTML = '<p class="empty-state">Belum ada peserta yang dimuat.</p>';
      return;
    }

    const opt = sel.options[sel.selectedIndex];
    if (opt.dataset.pesantren) $('inputPesantren').value = opt.dataset.pesantren;
    if (opt.dataset.jenjang) $('inputJenjang').value = opt.dataset.jenjang;
    if (opt.dataset.jam) $('inputJam').value = opt.dataset.jam;
    if (opt.dataset.semester) $('inputSemester').value = opt.dataset.semester;
    if (opt.dataset.tahun) $('inputTahunPelajaran').value = opt.dataset.tahun;

    container.innerHTML = '<p class="empty-state">Memuat daftar peserta & nomor pertemuan...</p>';

    const [{ data: lastJurnal }, { data: anggota, error }] = await Promise.all([
      supabase.from('jurnal_kegiatan').select('pertemuan_ke').eq('ekskul_id', ekskulId).order('pertemuan_ke', { ascending: false }).limit(1),
      supabase.from('anggota_ekskul').select('siswa:siswa_id (id, nis, nama_siswa, kelas)').eq('ekskul_id', ekskulId).eq('aktif', true)
    ]);

    const nextPertemuan = (lastJurnal && lastJurnal[0]?.pertemuan_ke ? Number(lastJurnal[0].pertemuan_ke) : 0) + 1;
    $('inputPertemuanKe').value = nextPertemuan;

    if (error) {
      container.innerHTML = '<p class="empty-state">Gagal memuat daftar peserta.</p>';
      return;
    }

    const siswaList = (anggota || [])
      .map((row) => row.siswa)
      .filter(Boolean)
      .sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa));

    info.textContent = `${siswaList.length} santri terdaftar`;
    if (siswaList.length === 0) {
      btnHadirSemua.classList.add('hidden');
      $('livePersenBadge').classList.add('hidden');
      container.innerHTML = '<p class="empty-state">Belum ada peserta terdaftar di ekskul ini. Jurnal tetap bisa disimpan.</p>';
      return;
    }

    btnHadirSemua.classList.remove('hidden');
    container.innerHTML = siswaList.map((s) => `
      <div class="presensi-item" data-siswa-id="${s.id}">
        <div>
          <strong>${escapeHtml(s.nama_siswa)}</strong>
          <div class="muted">${escapeHtml(s.kelas)}${s.nis ? ` • ${escapeHtml(s.nis)}` : ''}</div>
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

    hitungLivePersentase();
  });

  $('daftarPresensiSiswa').addEventListener('change', hitungLivePersentase);

  $('btnHadirSemua').addEventListener('click', () => {
    document.querySelectorAll('#daftarPresensiSiswa input[value="Hadir"]').forEach((r) => { r.checked = true; });
    hitungLivePersentase();
    showToast('Seluruh peserta ditandai Hadir.');
  });

  async function handlePilihFoto(e) {
    const file = e.target.files[0];
    if (!file) return;
    rawPhotoFile = file;
    photoCaptureTimeISO = new Date().toISOString();
    await renderWatermarkFoto(file);
  }

  $('inputFoto').addEventListener('change', handlePilihFoto);
  $('inputFotoKamera').addEventListener('change', handlePilihFoto);

  $('jurnalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!watermarkedBase64) return showToast('Pilih foto dokumentasi terlebih dahulu.');
    if (!signaturePad.hasSignature) {
      showToast('Mohon bubuhkan tanda tangan pembina terlebih dahulu.');
      $('ttdCanvas').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    const btn = $('btnSimpanJurnal');
    btn.disabled = true;
    btn.textContent = 'Mengunggah foto berstempel ke Drive...';

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Sesi login habis, silakan masuk ulang.');

      const sel = $('inputEkskul');
      const ekskulId = Number(sel.value);
      const namaEkskul = sel.options[sel.selectedIndex].text;

      const hasilDrive = await uploadFotoKeDrive(watermarkedBase64, namaEkskul, session.access_token);
      btn.textContent = 'Menyimpan presensi & jurnal...';

      const persenHadir = hitungLivePersentase();
      const { data: jurnalBaru, error: errJurnal } = await supabase
        .from('jurnal_kegiatan')
        .insert([{
          ekskul_id: ekskulId,
          pelatih_id: ctx.user.id,
          tanggal: $('inputTanggal').value,
          jam_pelaksanaan: $('inputJam').value.trim(),
          pertemuan_ke: Number($('inputPertemuanKe').value) || 1,
          pesantren: $('inputPesantren').value,
          jenjang: $('inputJenjang').value,
          semester: $('inputSemester').value,
          tahun_pelajaran: $('inputTahunPelajaran').value.trim(),
          kompetensi_dasar: $('inputKD').value.trim() || null,
          materi: $('inputMateri').value.trim(),
          kegiatan: $('inputKegiatan').value.trim(),
          catatan: $('inputCatatan').value.trim() || null,
          foto_drive_id: hasilDrive.fileId,
          foto_url: hasilDrive.imageUrl,
          ttd_data: signaturePad.toDataURL(),
          waktu_ambil: photoCaptureTimeISO || new Date().toISOString(),
          lokasi_teks: gpsState.address,
          latitude: gpsState.lat,
          longitude: gpsState.lng,
          persentase_hadir: persenHadir,
          status_validasi: 'menunggu'
        }])
        .select('id')
        .single();

      if (errJurnal) throw errJurnal;

      const rowsPresensi = [];
      document.querySelectorAll('.presensi-item').forEach((item) => {
        const siswaId = Number(item.dataset.siswaId);
        const checked = item.querySelector(`input[name="status_${siswaId}"]:checked`);
        if (checked) {
          rowsPresensi.push({ jurnal_id: jurnalBaru.id, siswa_id: siswaId, status: checked.value });
        }
      });

      if (rowsPresensi.length > 0) {
        const { error: errP } = await supabase.from('presensi_siswa').insert(rowsPresensi);
        if (errP) throw errP;
      }

      showToast('Jurnal, presensi & TTD berhasil disimpan!');
      $('jurnalForm').reset();
      $('inputTanggal').value = getTodayISO();
      rawPhotoFile = null;
      watermarkedBase64 = null;
      photoCaptureTimeISO = null;
      $('fotoPreviewWrap').classList.add('hidden');
      $('fotoStatusText').textContent = 'Otomatis dikompres & diberi stempel lokasi + waktu WIB';
      $('btnHadirSemua').classList.add('hidden');
      $('livePersenBadge').classList.add('hidden');
      $('daftarPresensiSiswa').innerHTML = '<p class="empty-state">Pilih cabang ekskul untuk sesi berikutnya.</p>';
      signaturePad.clear();

      await muatRiwayat();
      ctx.onDataChanged();
    } catch (err) {
      alert('Gagal menyimpan: ' + err.message);
    } finally {
      btn.disabled = false;
      btn.textContent = 'Simpan Jurnal, Presensi & Tanda Tangan';
    }
  });

  // Delegasi tombol hapus, validasi & cetak 03.04 di daftar riwayat
  $('daftarRiwayatJurnal').addEventListener('click', async (e) => {
    const btnHapus = e.target.closest('.btn-hapus-jurnal');
    if (btnHapus) {
      const id = Number(btnHapus.dataset.id);
      const namaEkskul = btnHapus.dataset.ekskul || 'ini';
      if (!confirm(`Hapus permanen jurnal ${namaEkskul} beserta data presensi santrinya?`)) return;

      btnHapus.disabled = true;
      btnHapus.textContent = 'Menghapus...';

      const { error } = await supabase.rpc('hapus_jurnal_kegiatan', { p_jurnal_id: id });
      if (error) {
        btnHapus.disabled = false;
        btnHapus.textContent = '🗑️ Hapus';
        return alert('Gagal menghapus jurnal: ' + error.message);
      }

      showToast('Jurnal berhasil dihapus.');
      await muatRiwayat();
      ctx.onDataChanged?.();
      return;
    }

    const btnValid = e.target.closest('.btn-validasi');
    if (btnValid) {
      const { error } = await supabase
        .from('jurnal_kegiatan')
        .update({ status_validasi: btnValid.dataset.status })
        .eq('id', Number(btnValid.dataset.id));
      if (error) return alert(error.message);
      showToast(`Jurnal ditandai ${btnValid.dataset.status}.`);
      await muatRiwayat();
      ctx.onDataChanged();
      return;
    }

    const btnCetak04 = e.target.closest('.btn-cetak-0304');
    if (btnCetak04) {
      const target = cachedRiwayat.find((j) => j.id === Number(btnCetak04.dataset.id));
      if (target) cetakForm0304(target, target.presensi_siswa || []);
    }
  });

  // Cetak Form 03.06 (Jurnal Kegiatan)
  $('btnCetakJurnal0306').addEventListener('click', () => {
    const sel = $('filterEkskul');
    const namaEkskul = sel.value ? sel.options[sel.selectedIndex].text : 'Semua Cabang Ekskul';
    const sortedAsc = [...cachedRiwayat].sort((a, b) => a.tanggal.localeCompare(b.tanggal));
    cetakForm0306(sortedAsc, {
      namaEkskul,
      namaPembina: ctx.profile.role === 'pelatih' ? ctx.profile.nama_lengkap : null
    });
  });

  // Ekspor Excel
  $('btnExportExcel').addEventListener('click', () => {
    if (cachedRiwayat.length === 0) return showToast('Tidak ada data untuk diekspor.');
    const detailRows = cachedRiwayat.map((j) => {
      const c = { Hadir: 0, Sakit: 0, Izin: 0, Alpa: 0 };
      (j.presensi_siswa || []).forEach((p) => { if (c[p.status] !== undefined) c[p.status]++; });
      return {
        Tanggal: j.tanggal,
        Pertemuan_Ke: j.pertemuan_ke ?? 1,
        Ekstrakurikuler: j.ekskul?.nama_ekskul || '-',
        Pembina: j.pelatih?.nama_lengkap || '-',
        Kompetensi_Dasar: j.kompetensi_dasar || '',
        Materi: j.materi,
        Kegiatan: j.kegiatan || '',
        Hadir: c.Hadir,
        Sakit: c.Sakit,
        Izin: c.Izin,
        Alpa: c.Alpa,
        Persen_Hadir: `${j.persentase_hadir ?? 0}%`,
        Lokasi_GPS: j.lokasi_teks || '-',
        Status: j.status_validasi,
        Link_Foto: j.foto_url || ''
      };
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cachedRekapPelatih), 'Rekap Pelatih');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detailRows), 'Jurnal 03.06');
    XLSX.writeFile(wb, `Rekap_Ekskul_${$('filterBulan').value || 'semua'}.xlsx`);
  });
}
