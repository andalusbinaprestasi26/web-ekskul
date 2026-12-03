import { supabase, $, showToast, escapeHtml, getTodayISO } from './config.js';
import { SignaturePad } from './config.js';
import { cetakForm0301, cetakForm0303 } from './cetak.js';

const padOrtu = new SignaturePad($('canvasTtdOrtu'), $('hintTtdOrtu'));
const padSantri = new SignaturePad($('canvasTtdSantri'), $('hintTtdSantri'));

let lastSubmittedRecord = null;
let ekskulMap = new Map();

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

// Toggle antara Form 03.03 (Pendaftaran) & Form 03.01 (Angket Minat)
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

$('publicDaftarForm').addEventListener('submit', async (e) => {
  e.preventDefault();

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
  padOrtu.clear();
  padSantri.clear();
  $('successCardWrap').classList.add('hidden');
  $('formCardWrap').classList.remove('hidden');
});

muatEkskulPublik();
