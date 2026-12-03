import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://whjmtfkuykwordririfj.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_KRPqaEZFqFfMA1T2809cNQ_Cxo0gwva';
export const GAS_UPLOAD_URL = 'https://script.google.com/macros/s/AKfycbzpjbGk6zg3ALTGKKRlvJFzAJhpvWJa_PZDDNw1hMPsvz31OTgOtYNK_nSQWhHCQmU/exec';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const $ = (id) => document.getElementById(id);

export function showToast(message) {
  const toast = $('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => toast.classList.add('hidden'), 3400);
}

export function escapeHtml(str = '') {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now - offset).toISOString().slice(0, 10);
}

export function getMonthRange(ym) {
  const [year, month] = ym.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: `${ym}-01`,
    end: `${ym}-${String(lastDay).padStart(2, '0')}`
  };
}

export function formatTanggalID(isoDate) {
  if (!isoDate) return '-';
  const d = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  }).format(d);
}

export function formatTanggalSingkatID(isoDate) {
  if (!isoDate) return '-';
  const d = new Date(isoDate.length === 10 ? `${isoDate}T00:00:00` : isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(d);
}

export function formatWaktuWIB(dateObj = new Date()) {
  const tanggal = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta'
  }).format(dateObj);

  const jam = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta'
  }).format(dateObj).replaceAll('.', ':');

  return `${tanggal} • ${jam} WIB`;
}

// ============================================================
// KELAS KANVAS TANDA TANGAN REUSABLE (TOUCH & MOUSE)
// ============================================================
export class SignaturePad {
  constructor(canvasEl, hintEl = null) {
    this.canvas = canvasEl;
    this.hintEl = hintEl;
    this.ctx = canvasEl.getContext('2d');
    this.isDrawing = false;
    this.hasSignature = false;

    this.ctx.lineWidth = 3;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';
    this.ctx.strokeStyle = '#0f172a';

    this._bindEvents();
  }

  _getPos(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * this.canvas.height
    };
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      this.isDrawing = true;
      this.hasSignature = true;
      if (this.hintEl) this.hintEl.classList.add('hidden');
      const pos = this._getPos(e);
      this.ctx.beginPath();
      this.ctx.moveTo(pos.x, pos.y);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDrawing) return;
      e.preventDefault();
      const pos = this._getPos(e);
      this.ctx.lineTo(pos.x, pos.y);
      this.ctx.stroke();
    });

    const stop = () => { this.isDrawing = false; };
    this.canvas.addEventListener('pointerup', stop);
    this.canvas.addEventListener('pointercancel', stop);
    this.canvas.addEventListener('pointerleave', stop);
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasSignature = false;
    if (this.hintEl) this.hintEl.classList.remove('hidden');
  }

  toDataURL() {
    return this.canvas.toDataURL('image/png');
  }
}

// ============================================================
// KOMPRESI & WATERMARK FOTO (GPS + WAKTU WIB)
// ============================================================
function wrapCanvasText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

export function buatFotoBerwatermark(file, meta = {}, maxWidth = 1280, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);

        if (meta.skipWatermark) {
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          return resolve({ dataUrl, base64: dataUrl.split(',')[1] });
        }

        const judul = `${(meta.namaEkskul || 'Ekstrakurikuler').toUpperCase()}  •  Pembina: ${meta.namaPelatih || '-'}`;
        const waktuTeks = formatWaktuWIB(new Date(meta.captureTimeISO || Date.now()));
        const lokasiBaris = meta.gpsReady
          ? `${meta.address} (${meta.lat}, ${meta.lng})`
          : 'Lokasi GPS tidak terdeteksi';

        const baseFont = Math.max(14, Math.round(w * 0.021));
        const padX = Math.round(w * 0.028);
        const padY = Math.round(baseFont * 0.85);
        const lineGap = Math.round(baseFont * 1.45);
        const maxTextWidth = w - padX * 2;

        ctx.font = `500 ${Math.round(baseFont * 0.92)}px "Plus Jakarta Sans", Arial, sans-serif`;
        const alamatLines = wrapCanvasText(ctx, `Lokasi: ${lokasiBaris}`, maxTextWidth);

        const totalLines = 2 + alamatLines.length;
        const boxHeight = padY * 2 + totalLines * lineGap;
        const boxY = h - boxHeight;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.fillRect(0, boxY, w, boxHeight);
        ctx.fillStyle = '#14b8a6';
        ctx.fillRect(0, boxY, w, Math.max(3, Math.round(w * 0.004)));

        ctx.textBaseline = 'top';
        let cursorY = boxY + padY;

        ctx.fillStyle = '#5eead4';
        ctx.font = `700 ${Math.round(baseFont * 1.05)}px "Plus Jakarta Sans", Arial, sans-serif`;
        ctx.fillText(judul, padX, cursorY);
        cursorY += lineGap;

        ctx.fillStyle = '#ffffff';
        ctx.font = `600 ${baseFont}px "Plus Jakarta Sans", Arial, sans-serif`;
        ctx.fillText(`Waktu: ${waktuTeks}`, padX, cursorY);
        cursorY += lineGap;

        ctx.fillStyle = '#e2e8f0';
        ctx.font = `500 ${Math.round(baseFont * 0.92)}px "Plus Jakarta Sans", Arial, sans-serif`;
        for (const line of alamatLines) {
          ctx.fillText(line, padX, cursorY);
          cursorY += lineGap;
        }

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve({ dataUrl, base64: dataUrl.split(',')[1] });
      };
      img.onerror = () => reject(new Error('File gambar tidak valid.'));
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
  });
}

export async function uploadFotoKeDrive(base64Data, namaFolder, accessToken) {
  const safeName = (namaFolder || 'Dokumentasi').replace(/\s+/g, '_');
  const fileName = `${getTodayISO()}_${safeName}_${Date.now()}.jpg`;

  const response = await fetch(GAS_UPLOAD_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      accessToken,
      namaEkskul: namaFolder || 'Lainnya',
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
