import { supabase, $, showToast, escapeHtml, getTodayISO, SignaturePad } from './config.js';
import { cetakForm0301, cetakForm0303 } from './cetak.js';

const padOrtu = new SignaturePad($('canvasTtdOrtu'), $('hintTtdOrtu'));
const padSantri = new SignaturePad($('canvasTtdSantri'), $('hintTtdSantri'));

let lastSubmittedRecord = null;
let ekskulMap = new Map();
let semuaSantri = [];
let santriMap = new Map();

// ============================================================
// MUAT DATA SANTRI (MENDUKUNG > 1.000 BARIS OTOMATIS)
// ============================================================
async function muatSantriPublik() {
  const selectKelas = $('pubPilihKelas');
  const hasil = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('siswa')
      .select('id, nis, nama_siswa, kelas')
      .eq('aktif', true)
      .order('kelas')
      .order('nama_siswa')
      .range(from, from + pageSize - 1);

    if (error) {
      selectKelas.innerHTML = '<option value="">Gagal memuat data (gunakan mode manual)</option>';
      setModeManual(true);
      return;
    }

    if (!data || data.length === 0) break;
    hasil.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }

  semuaSantri = hasil;
  santriMap = new Map(hasil.map((s) => [String(s.id), s]));

  if (semuaSantri.length === 0) {
    selectKelas.innerHTML = '<option value="">Belum ada data santri di database</option>';
    setModeManual(true);
    return;
  }

  // Ambil daftar kelas unik lalu urutkan natural (7A, 8B, 10A, dst.)
  const kelasUnik = Array.from(new Set(semuaSantri.map((s) => s.kelas).filter(Boolean)))
    .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));

  selectKelas.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
    kelasUnik.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('');
}

function setModeManual(aktif) {
  $('pubModeManual').checked = aktif;
  $('pubPilihKelas').disabled = aktif;
  $('pubPilihSantri').disabled = aktif || !$('pubPilihKelas').value;

  ['pubNama', 'pubKelas', 'pubNis'].forEach((id) => {
    const el = $(id);
    el.readOnly = !aktif;
    el.style.background = aktif ? '#fff' : '#f1f5f9';
  });

  if (aktif) {
    $('pubNama').placeholder = 'Ketik nama lengkap sesuai absen';
    $('pubKelas').placeholder = 'Contoh: X-A / VIII-B';
    $('pubNis').placeholder = 'Nomor Induk Santri';
  } else {
    $('pubNama').placeholder = 'Otomatis terisi saat memilih nama';
    $('pubKelas').placeholder = 'Otomatis terisi';
    $('pubNis').placeholder = 'Otomatis terisi jika ada di database';
  }
}

$('pubPilihKelas').addEventListener('change', (e) => {
  const kelas = e.target.value;
  const selectSantri = $('pubPilihSantri');

  $('pubNama').value = '';
  $('pubKelas').value = kelas;
  $('pubNis').value = '';

  if (!kelas) {
    selectSantri.disabled = true;
    selectSantri.innerHTML = '<option value="">-- Pilih kelas terlebih dahulu --</option>';
    return;
  }

  const daftarDiKelas = semuaSantri
    .filter((s) => s.kelas === kelas)
    .sort((a, b) => a.nama_siswa.localeCompare(b.nama_siswa, 'id'));

  selectSantri.disabled = false;
  selectSantri.innerHTML = '<option value="">-- Pilih Nama Santri --</option>' +
    daftarDiKelas.map((s) =>
      `<option value="${s.id}">${escapeHtml(s.nama_siswa)}${s.nis ? ` (${escapeHtml(s.nis)})` : ''}</option>`
    ).join('');
});

$('pubPilihSantri').addEventListener('change', (e) => {
  const santri = santriMap.get(e.target.value);
  if (!santri) {
    $('pubNama').value = '';
    $('pubNis').value = '';
    return;
  }
  $('pubNama').value = santri.nama_siswa || '';
  $('pubKelas').value = santri.kelas || '';
  $('pubNis').value = santri.nis || '';
});

$('pubModeManual').addEventListener('change', (e) => {
  const manual = e.target.checked;
  setModeManual(manual);
  if (manual) {
    $('pubPilihKelas').value = '';
    $('pubPilihSantri').innerHTML = '<option value="">-- Mode ketik manual aktif --</option>';
  } else {
    $('pubNama').value = '';
    $('pubKelas').value = '';
    $('pubNis').value = '';
    $('pubPilihSantri').innerHTML = '<option value="">-- Pilih kelas terlebih dahulu --</option>';
    $('pubPilihSantri').disabled = true;
  }
});

// ============================================================
// MUAT DAFTAR EKSKUL PUBLIK
// ============================================================
async function muatEkskulPublik() {
  const { data, error } = await supabase
    .from('ekskul')
    .select('id, nama_ekskul, hari_latihan, pesantren')
    .eq('aktif', true)
    .order('nama_ekskul');

  if (error || !data || data.length === 0) {
    $('pubEkskul1').innerHTML = '<option value="">Daftar ekskul belum tersedia</option>';
    return;
  }

  ekskulMap = new Map(data.map((e) => [e.id, e]));
  const opts = data.map((e) =>
    `<option value="${e.id}">${escapeHtml(e.nama_ekskul)}${e.hari_latihan ? ` (${escapeHtml(e.hari_latihan)})` : ''}</option>`
  ).join('');

  $('pubEkskul1').innerHTML = `<option value="">-- Pilih Ekstrakurikuler Utama --</option>${opts}`;
  $('pubEkskul2').innerHTML = `<option value="">-- Tidak memilih --</option>${opts}`;
  $('pubEkskul3').innerHTML = `<option value="">-- Tidak memilih --</option>${opts}`;
}

// ============================================================
// SWITCH JENIS FORM (03.03 PENDAFTARAN vs 03.01 ANGKET MINAT)
// ============================================================
document.querySelectorAll('.switch-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.switch-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    const jenis = btn.dataset.jenis;
    $('pubJenisForm').value = jenis;

    const isAngket = jenis === 'angket_minat';
    $('wrapEkskul3').classList.toggle('hidden', !isAngket);
    $('boxPernyataan').classList.toggle('hidden', !isAngket);
    $('wrapAlasan').classList.toggle('hidden', isAngket);
    $('pubAlasan').required = !isAngket;
    $('pubNis').required = isAngket;
    $('nisLabelHint').textContent = isAngket ? '*' : '(Opsional)';
  });
});

$('btnClearOrtu').addEventListener('click', () => padOrtu.clear());
$('btnClearSantri').addEventListener('click', () => padSantri.clear());

// ============================================================
// SUBMIT FORMULIR
// ============================================================
$('publicDaftarForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!$('pubNama').value.trim() || !$('pubKelas').value.trim()) {
    return showToast('Pilih Kelas dan Nama Santri terlebih dahulu.');
  }
  if (!padOrtu.hasSignature) return showToast('Mohon bubuhkan tanda tangan Orang Tua / Wali.');
  if (!padSantri.hasSignature) return showToast('Mohon bubuhkan tanda tangan Santri.');

  const btn = $('btnKirimDaftar');
  btn.disabled = true;
  btn.textContent = 'Mengirim formulir...';

  try {
    const jenis = $('pubJenisForm').value;
    const e1 = Number($('pubEkskul1').value) || null;
    const e2 = Number($('pubEkskul2').value) || null;
    const e3 = jenis === 'angket_minat' ? (Number($('pubEkskul3').value) || null) : null;

    const payload = {
      jenis_form: jenis,
      tahun_ajaran: $('pubTahun').value.trim(),
      nis: $('pubNis').value.trim() || null,
      nama_lengkap: $('pubNama').value.trim(),
      kelas: $('pubKelas').value.trim(),
      ekskul_1_id: e1,
      ekskul_2_id: e2,
      ekskul_3_id: e3,
      alasan: jenis === 'pendaftaran' ? $('pubAlasan').value.trim() : null,
      nama_ortu: $('pubNamaOrtu').value.trim(),
      ttd_ortu: padOrtu.toDataURL(),
      ttd_santri: padSantri.toDataURL(),
      status: 'menunggu'
    };

    const { error } = await supabase.from('pendaftaran_ekskul').insert([payload]);
    if (error) throw error;

    lastSubmittedRecord = {
      ...payload,
      created_at: getTodayISO(),
      ekskul1: e1 ? ekskulMap.get(e1) : null,
      ekskul2: e2 ? ekskulMap.get(e2) : null,
      ekskul3: e3 ? ekskulMap.get(e3) : null
    };

    $('formCardWrap').classList.add('hidden');
    $('successCardWrap').classList.remove('hidden');
    showToast('Formulir berhasil dikirim!');
  } catch (err) {
    alert('Gagal mengirim formulir: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Kirim Formulir Ekstrakurikuler';
  }
});

$('btnCetakBuktiDaftar').addEventListener('click', () => {
  if (!lastSubmittedRecord) return;
  if (lastSubmittedRecord.jenis_form === 'angket_minat') cetakForm0301(lastSubmittedRecord);
  else cetakForm0303(lastSubmittedRecord);
});

$('btnIsiLagi').addEventListener('click', () => {
  $('publicDaftarForm').reset();
  setModeManual(false);
  $('pubPilihSantri').innerHTML = '<option value="">-- Pilih kelas terlebih dahulu --</option>';
  $('pubPilihSantri').disabled = true;
  padOrtu.clear();
  padSantri.clear();
  $('successCardWrap').classList.add('hidden');
  $('formCardWrap').classList.remove('hidden');
});

setModeManual(false);
Promise.all([muatSantriPublik(), muatEkskulPublik()]);
