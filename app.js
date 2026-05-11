'use strict';

// ── DOM refs ────────────────────────────────────────────────────────────────

const dropZone        = document.getElementById('drop-zone');
const fileInput       = document.getElementById('file-input');
const chooseBtn       = document.getElementById('choose-btn');
const errorMsg        = document.getElementById('error-msg');
const workspace       = document.getElementById('workspace');
const photoGrid       = document.getElementById('photo-grid');
const thicknessSlider = document.getElementById('thickness-slider');
const thicknessVal    = document.getElementById('thickness-val');
const colorPicker     = document.getElementById('color-picker');
const bottomSlider    = document.getElementById('bottom-slider');
const bottomVal       = document.getElementById('bottom-val');
const polaroidGroup   = document.getElementById('polaroid-group');
const downloadBtn     = document.getElementById('download-btn');
const addMoreBtn      = document.getElementById('add-more-btn');
const resetBtn        = document.getElementById('reset-btn');
const instagramBtn    = document.getElementById('instagram-btn');
const segBtns         = document.querySelectorAll('.seg-btn');
const ratioSelect     = document.getElementById('ratio-select');
const ratioHint       = document.getElementById('ratio-hint');

// ── State ────────────────────────────────────────────────────────────────────

// Each entry: { bitmap: ImageBitmap, fileName: string, thumbCanvas: HTMLCanvasElement }
const photos = [];

const opts = {
  style:            'uniform',
  thicknessPct:     0.06,
  color:            '#ffffff',
  bottomMultiplier: 3,
  targetRatio:      null,   // null = no padding; number = W/H target ratio
};

// ── File intake ──────────────────────────────────────────────────────────────

function isValidJpeg(file) {
  if (file.type === 'image/jpeg') return true;
  const ext = file.name.split('.').pop().toLowerCase();
  return ext === 'jpg' || ext === 'jpeg';
}

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.hidden = false;
}

function clearError() {
  errorMsg.hidden = true;
  errorMsg.textContent = '';
}

async function decodeBitmap(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    return await loadBitmapViaImg(file);
  }
}

function loadBitmapViaImg(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      createImageBitmap(img).then(resolve).catch(reject);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image load failed'));
    };
    img.src = url;
  });
}

async function loadFiles(fileList) {
  clearError();

  const files = Array.from(fileList);
  const valid   = files.filter(isValidJpeg);
  const invalid = files.filter(f => !isValidJpeg(f));

  if (invalid.length > 0) {
    showError(`Skipped ${invalid.length} non-JPEG file${invalid.length > 1 ? 's' : ''}.`);
  }
  if (valid.length === 0) return;

  // Decode all in parallel
  const results = await Promise.allSettled(valid.map(f => decodeBitmap(f).then(b => ({ bitmap: b, fileName: f.name }))));

  let loadErrors = 0;
  for (const result of results) {
    if (result.status === 'fulfilled') {
      const { bitmap, fileName } = result.value;
      const thumbCanvas = document.createElement('canvas');
      const photo = { bitmap, fileName, thumbCanvas };
      photos.push(photo);
      photoGrid.appendChild(buildCard(photo));
      renderThumb(photo);
    } else {
      loadErrors++;
    }
  }

  if (loadErrors > 0) {
    showError(`${loadErrors} image${loadErrors > 1 ? 's' : ''} could not be loaded.`);
  }

  updateDownloadBtn();
  updateRatioHint();

  if (photos.length > 0) {
    dropZone.hidden = true;
    workspace.hidden = false;
  }
}

// ── Card / grid ──────────────────────────────────────────────────────────────

function buildCard(photo) {
  const card = document.createElement('div');
  card.className = 'photo-card';

  const thumb = document.createElement('div');
  thumb.className = 'thumb-wrap';
  thumb.appendChild(photo.thumbCanvas);

  const name = document.createElement('p');
  name.className = 'card-name';
  name.textContent = photo.fileName;
  name.title = photo.fileName;

  const dlBtn = document.createElement('button');
  dlBtn.type = 'button';
  dlBtn.className = 'card-dl-btn';
  dlBtn.textContent = 'Download';
  dlBtn.addEventListener('click', () => downloadSingle(photo));

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'card-remove-btn';
  removeBtn.setAttribute('aria-label', `Remove ${photo.fileName}`);
  removeBtn.textContent = '×';
  removeBtn.addEventListener('click', () => removePhoto(photo, card));

  card.appendChild(thumb);
  card.appendChild(removeBtn);
  card.appendChild(name);
  card.appendChild(dlBtn);

  photo.card = card;
  return card;
}

function removePhoto(photo, card) {
  photo.bitmap.close();
  const idx = photos.indexOf(photo);
  if (idx !== -1) photos.splice(idx, 1);
  card.remove();
  updateDownloadBtn();

  if (photos.length === 0) resetUI();
}

// ── Rendering ────────────────────────────────────────────────────────────────

const THUMB_MAX = 280; // max px for thumbnail long edge (display canvas)

/**
 * Given a framed size (framedW × framedH), compute the final canvas size after
 * padding to opts.targetRatio (W/H). Returns { canvasW, canvasH, offsetX, offsetY }.
 * offsetX/Y is where the framed image should be drawn on the final canvas.
 *
 * opts.targetRatio can be:
 *   null        – no padding
 *   'auto'      – landscape → 1.91:1, portrait → 4:5
 *   number      – explicit W/H ratio
 */
function computeRatioPad(framedW, framedH) {
  let ratio = opts.targetRatio;

  if (ratio === 'auto') {
    // Landscape → 1.91:1 (Instagram's widest accepted ratio)
    // Portrait  → 4:5    (Instagram's tallest accepted ratio)
    ratio = framedW >= framedH ? 1.9108 : 0.8;
  }

  if (!ratio) {
    return { canvasW: framedW, canvasH: framedH, offsetX: 0, offsetY: 0 };
  }

  const currentRatio = framedW / framedH;
  let canvasW = framedW;
  let canvasH = framedH;

  if (currentRatio > ratio) {
    // Image is wider than target → pad top & bottom
    canvasH = Math.round(framedW / ratio);
  } else if (currentRatio < ratio) {
    // Image is taller than target → pad left & right
    canvasW = Math.round(framedH * ratio);
  }

  const offsetX = Math.round((canvasW - framedW) / 2);
  const offsetY = Math.round((canvasH - framedH) / 2);
  return { canvasW, canvasH, offsetX, offsetY };
}

function renderThumb(photo) {
  const { bitmap, thumbCanvas } = photo;
  const { width: imgW, height: imgH } = bitmap;

  const border = Math.round(Math.min(imgW, imgH) * opts.thicknessPct);
  const bottomBorder = opts.style === 'polaroid'
    ? Math.round(border * opts.bottomMultiplier)
    : border;

  const framedW = imgW + 2 * border;
  const framedH = imgH + border + bottomBorder;

  const { canvasW, canvasH, offsetX, offsetY } = computeRatioPad(framedW, framedH);
  const scale = Math.min(1, THUMB_MAX / Math.max(canvasW, canvasH));

  thumbCanvas.width  = Math.round(canvasW * scale);
  thumbCanvas.height = Math.round(canvasH * scale);

  const ctx = thumbCanvas.getContext('2d');
  ctx.fillStyle = opts.color;
  ctx.fillRect(0, 0, thumbCanvas.width, thumbCanvas.height);
  ctx.drawImage(
    bitmap,
    Math.round((offsetX + border) * scale),
    Math.round((offsetY + border) * scale),
    Math.round(imgW * scale),
    Math.round(imgH * scale),
  );
}

function renderAll() {
  for (const photo of photos) renderThumb(photo);
}

// ── Controls ─────────────────────────────────────────────────────────────────

segBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    segBtns.forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    opts.style = btn.dataset.style;
    polaroidGroup.hidden = opts.style !== 'polaroid';
    renderAll();
  });
});

thicknessSlider.addEventListener('input', () => {
  const pct = parseFloat(thicknessSlider.value);
  opts.thicknessPct = pct / 100;
  thicknessVal.textContent = `${pct}%`;
  renderAll();
});

colorPicker.addEventListener('input', () => {
  opts.color = colorPicker.value;
  renderAll();
});

bottomSlider.addEventListener('input', () => {
  const mult = parseFloat(bottomSlider.value);
  opts.bottomMultiplier = mult;
  bottomVal.textContent = `${mult}×`;
  renderAll();
});

ratioSelect.addEventListener('change', () => {
  const val = ratioSelect.value;
  opts.targetRatio = val === 'none' ? null : (val === 'auto' ? 'auto' : parseFloat(val));
  instagramBtn.classList.toggle('active', val === 'auto');
  updateRatioHint();
  renderAll();
});

instagramBtn.addEventListener('click', () => {
  ratioSelect.value = 'auto';
  opts.targetRatio = 'auto';
  instagramBtn.classList.add('active');
  updateRatioHint();
  renderAll();
});

function updateRatioHint() {
  if (!opts.targetRatio || photos.length === 0) {
    ratioHint.hidden = true;
    return;
  }

  if (opts.targetRatio === 'auto') {
    const landscapeCount = photos.filter(({ bitmap }) => bitmap.width >= bitmap.height).length;
    const portraitCount  = photos.length - landscapeCount;
    const parts = [];
    if (landscapeCount) parts.push(`${landscapeCount} landscape → 1.91:1`);
    if (portraitCount)  parts.push(`${portraitCount} portrait → 4:5`);
    ratioHint.textContent = parts.join(' · ');
    ratioHint.hidden = false;
    return;
  }

  const needs = photos.some(({ bitmap }) => {
    const border = Math.round(Math.min(bitmap.width, bitmap.height) * opts.thicknessPct);
    const bBot   = opts.style === 'polaroid' ? Math.round(border * opts.bottomMultiplier) : border;
    const fw = bitmap.width  + 2 * border;
    const fh = bitmap.height + border + bBot;
    return Math.abs(fw / fh - opts.targetRatio) > 0.01;
  });
  ratioHint.textContent = needs
    ? 'Extra padding will be added to fit the chosen ratio.'
    : 'All photos already fit this ratio.';
  ratioHint.hidden = false;
}

// ── Download ──────────────────────────────────────────────────────────────────

function renderFullRes(photo) {
  const { bitmap } = photo;
  const { width: imgW, height: imgH } = bitmap;
  const border = Math.round(Math.min(imgW, imgH) * opts.thicknessPct);
  const bottomBorder = opts.style === 'polaroid'
    ? Math.round(border * opts.bottomMultiplier)
    : border;

  const framedW = imgW + 2 * border;
  const framedH = imgH + border + bottomBorder;
  const { canvasW, canvasH, offsetX, offsetY } = computeRatioPad(framedW, framedH);

  const offscreen = document.createElement('canvas');
  offscreen.width  = canvasW;
  offscreen.height = canvasH;

  const ctx = offscreen.getContext('2d');
  ctx.fillStyle = opts.color;
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.drawImage(bitmap, offsetX + border, offsetY + border);
  return offscreen;
}

function triggerDownload(canvas, fileName) {
  return new Promise(resolve => {
    canvas.toBlob(blob => {
      if (!blob) { resolve(); return; }
      const stem = fileName.replace(/\.[^.]+$/, '');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${stem}-framed.jpg`;
      a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); resolve(); }, 500);
    }, 'image/jpeg', 0.95);
  });
}

function downloadSingle(photo) {
  const canvas = renderFullRes(photo);
  triggerDownload(canvas, photo.fileName);
}

// Download all sequentially with a small gap to avoid browser blocking
async function downloadAll() {
  downloadBtn.disabled = true;
  for (const photo of [...photos]) {
    const canvas = renderFullRes(photo);
    await triggerDownload(canvas, photo.fileName);
    // Small pause between files so browsers don't silently block them
    await new Promise(r => setTimeout(r, 250));
  }
  downloadBtn.disabled = false;
}

downloadBtn.addEventListener('click', downloadAll);

function updateDownloadBtn() {
  const n = photos.length;
  downloadBtn.textContent = n === 1 ? 'Download 1 photo' : `Download all (${n})`;
}

// ── Reset / add more ──────────────────────────────────────────────────────────

function resetUI() {
  for (const p of photos) p.bitmap.close();
  photos.length = 0;
  photoGrid.innerHTML = '';
  workspace.hidden = true;
  dropZone.hidden = false;
  fileInput.value = '';
  clearError();
  updateDownloadBtn();
}

resetBtn.addEventListener('click', resetUI);

addMoreBtn.addEventListener('click', () => {
  fileInput.click();
});

// ── Drag and drop ─────────────────────────────────────────────────────────────

window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop',     e => e.preventDefault());

dropZone.addEventListener('dragenter', e => {
  e.preventDefault();
  dropZone.classList.add('drag-over');
});

dropZone.addEventListener('dragleave', e => {
  if (!dropZone.contains(e.relatedTarget)) {
    dropZone.classList.remove('drag-over');
  }
});

dropZone.addEventListener('dragover', e => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});

dropZone.addEventListener('drop', e => {
  e.preventDefault();
  dropZone.classList.remove('drag-over');
  if (e.dataTransfer.files.length) loadFiles(e.dataTransfer.files);
});

// Also allow dropping onto the workspace grid when images are already loaded
workspace.addEventListener('dragover', e => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});

workspace.addEventListener('drop', e => {
  e.preventDefault();
  if (e.dataTransfer.files.length) loadFiles(e.dataTransfer.files);
});

dropZone.addEventListener('click', e => {
  if (e.target === chooseBtn) return;
  fileInput.click();
});

chooseBtn.addEventListener('click', e => {
  e.stopPropagation();
  fileInput.click();
});

fileInput.addEventListener('change', () => {
  if (fileInput.files.length) loadFiles(fileInput.files);
  fileInput.value = ''; // reset so the same files can be re-added if needed
});
