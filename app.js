// ExamHelp — Pure client-side image formatter
// Everything (Settings, Optional Crop, Info, Preview) stays cleanly inside modals.

const PRESETS = [
  {
    id: "sign",
    name: "Signature",
    fileBase: "signature",
    width: 140,
    height: 60,
    minBytes: 11000,
    maxBytes: 19000,
    targetBytes: 14500,
    brightness: 150,
    contrast: 200
  },
  {
    id: "thumb",
    name: "Left Thumb",
    fileBase: "thumb_impression",
    width: 240,
    height: 240,
    minBytes: 22000,
    maxBytes: 48000,
    targetBytes: 32000,
    brightness: 135,
    contrast: 160
  },
  {
    id: "declaration",
    name: "Declaration",
    fileBase: "declaration",
    width: 800,
    height: 400,
    minBytes: 52000,
    maxBytes: 96000,
    targetBytes: 70000,
    brightness: 145,
    contrast: 190
  },
  {
    id: "photo",
    name: "Passport Photo",
    fileBase: "passport_photo",
    width: 200,
    height: 230,
    minBytes: 22000,
    maxBytes: 48000,
    targetBytes: 32000,
    brightness: 100,
    contrast: 105
  }
];

let activePreset = PRESETS[0];
let activeFormat = "jpg";
let activeFix = "auto";

let originalImage = null;
let workingCanvas = null;
let croppedCanvas = null;
let finalBlob = null;
let finalDataUrl = "";
let rotationDeg = 0;

// Crop box state
let lockPhotoRatio = false;
let cropRect = { x: 0, y: 0, w: 0, h: 0 };
let dragMode = null;
let dragStart = { x: 0, y: 0 };
let rectStart = { x: 0, y: 0, w: 0, h: 0 };

// DOM Elements
const fileInput = document.getElementById("fileInput");
const uploadZone = document.getElementById("uploadZone");
const fileBar = document.getElementById("fileBar");
const fileNameLabel = document.getElementById("fileNameLabel");
const openCropBtn = document.getElementById("openCropBtn");
const changeFileBtn = document.getElementById("changeFileBtn");

const mainCard = document.getElementById("mainCard");
const readyBadge = document.getElementById("readyBadge");
const presetGrid = document.getElementById("presetGrid");
const statusLine = document.getElementById("statusLine");
const previewBtn = document.getElementById("previewBtn");
const downloadBtn = document.getElementById("downloadBtn");

const gearBtn = document.getElementById("gearBtn");
const gearModal = document.getElementById("gearModal");
const brightnessRange = document.getElementById("brightnessRange");
const contrastRange = document.getElementById("contrastRange");
const brightnessVal = document.getElementById("brightnessVal");
const contrastVal = document.getElementById("contrastVal");
const resetSettingsBtn = document.getElementById("resetSettingsBtn");

const cropModal = document.getElementById("cropModal");
const cropCanvas = document.getElementById("cropCanvas");
const ratioFreeBtn = document.getElementById("ratioFreeBtn");
const ratioPhotoBtn = document.getElementById("ratioPhotoBtn");
const rotateBtn = document.getElementById("rotateBtn");
const applyCropBtn = document.getElementById("applyCropBtn");

const infoModal = document.getElementById("infoModal");
const infoTitle = document.getElementById("infoTitle");
const infoBody = document.getElementById("infoBody");

const previewModal = document.getElementById("previewModal");
const previewTitle = document.getElementById("previewTitle");
const previewImg = document.getElementById("previewImg");
const previewMeta = document.getElementById("previewMeta");
const modalDownloadBtn = document.getElementById("modalDownloadBtn");

function openModal(el) {
  el.classList.remove("hidden");
}
function closeModal(el) {
  el.classList.add("hidden");
}
document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    closeModal(document.getElementById(btn.getAttribute("data-close")));
  });
});

// Preset Cards
function renderPresets() {
  presetGrid.innerHTML = "";
  PRESETS.forEach((p) => {
    const card = document.createElement("div");
    card.className = "preset-card" + (p.id === activePreset.id ? " active" : "");

    const name = document.createElement("span");
    name.className = "preset-name";
    name.textContent = p.name;

    const infoBtn = document.createElement("button");
    infoBtn.type = "button";
    infoBtn.className = "info-btn";
    infoBtn.textContent = "i";
    infoBtn.setAttribute("aria-label", `${p.name} specs`);
    infoBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const minKB = Math.floor(p.minBytes / 1024);
      const maxKB = Math.ceil(p.maxBytes / 1024);
      infoTitle.textContent = p.name;
      infoBody.innerHTML = `
        <p><strong>Dimensions:</strong> ${p.width} × ${p.height} px</p>
        <p><strong>Target Size (JPG):</strong> ${minKB}–${maxKB} KB</p>
        <p><strong>File Name:</strong> <code>${p.fileBase}.${activeFormat}</code></p>
      `;
      openModal(infoModal);
    });

    card.appendChild(name);
    card.appendChild(infoBtn);
    card.addEventListener("click", () => {
      activePreset = p;
      if (activeFix === "auto") applyPresetDefaults();
      renderPresets();
      if (croppedCanvas) processOutput();
    });
    presetGrid.appendChild(card);
  });
}

function applyPresetDefaults() {
  brightnessRange.value = activePreset.brightness;
  contrastRange.value = activePreset.contrast;
  brightnessVal.textContent = `${activePreset.brightness}%`;
  contrastVal.textContent = `${activePreset.contrast}%`;
}

// File Upload — goes straight to Document Type (Crop is quiet & optional via ✂ Crop button)
fileInput.addEventListener("change", (e) => {
  const file = e.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      originalImage = img;
      rotationDeg = 0;
      rebuildWorkingCanvas();
      croppedCanvas = workingCanvas;
      cropRect = { x: 0, y: 0, w: 0, h: 0 };

      fileNameLabel.textContent = file.name;
      uploadZone.classList.add("hidden");
      fileBar.classList.remove("hidden");
      mainCard.classList.remove("hidden");

      processOutput();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
});

changeFileBtn.addEventListener("click", () => {
  fileInput.value = "";
  fileInput.click();
});

// Crop Modal Logic
function rebuildWorkingCanvas() {
  const w = originalImage.naturalWidth;
  const h = originalImage.naturalHeight;
  const rad = (rotationDeg * Math.PI) / 180;
  const swapped = rotationDeg % 180 !== 0;

  const c = document.createElement("canvas");
  c.width = swapped ? h : w;
  c.height = swapped ? w : h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rad);
  ctx.drawImage(originalImage, -w / 2, -h / 2);
  workingCanvas = c;
}

function resetCropRect() {
  const dw = cropCanvas.width;
  const dh = cropCanvas.height;
  let w = dw * 0.84;
  let h = dh * 0.84;
  if (lockPhotoRatio) {
    const targetRatio = 200 / 230;
    if (w / h > targetRatio) w = h * targetRatio;
    else h = w / targetRatio;
  }
  cropRect = { x: (dw - w) / 2, y: (dh - h) / 2, w, h };
}

function drawCropUI() {
  if (!workingCanvas) return;
  const maxW = Math.min(window.innerWidth - 64, 440);
  const scale = Math.min(1, maxW / workingCanvas.width);
  const dw = Math.round(workingCanvas.width * scale);
  const dh = Math.round(workingCanvas.height * scale);

  cropCanvas.width = dw;
  cropCanvas.height = dh;

  if (cropRect.w === 0 || cropRect.h === 0) resetCropRect();

  const ctx = cropCanvas.getContext("2d");
  ctx.drawImage(workingCanvas, 0, 0, dw, dh);

  ctx.fillStyle = "rgba(0, 0, 0, 0.58)";
  ctx.fillRect(0, 0, dw, cropRect.y);
  ctx.fillRect(0, cropRect.y + cropRect.h, dw, dh - (cropRect.y + cropRect.h));
  ctx.fillRect(0, cropRect.y, cropRect.x, cropRect.h);
  ctx.fillRect(cropRect.x + cropRect.w, cropRect.y, dw - (cropRect.x + cropRect.w), cropRect.h);

  ctx.strokeStyle = "#22c55e";
  ctx.lineWidth = 2.5;
  ctx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);

  const corners = [
    [cropRect.x, cropRect.y],
    [cropRect.x + cropRect.w, cropRect.y],
    [cropRect.x, cropRect.y + cropRect.h],
    [cropRect.x + cropRect.w, cropRect.y + cropRect.h]
  ];
  ctx.fillStyle = "#4ade80";
  corners.forEach(([cx, cy]) => {
    ctx.beginPath();
    ctx.arc(cx, cy, 8, 0, Math.PI * 2);
    ctx.fill();
  });
}

openCropBtn.addEventListener("click", () => {
  if (!workingCanvas) return;
  openModal(cropModal);
  requestAnimationFrame(drawCropUI);
});

rotateBtn.addEventListener("click", () => {
  if (!originalImage) return;
  rotationDeg = (rotationDeg + 90) % 360;
  rebuildWorkingCanvas();
  cropRect = { x: 0, y: 0, w: 0, h: 0 };
  drawCropUI();
});

ratioFreeBtn.addEventListener("click", () => {
  lockPhotoRatio = false;
  ratioFreeBtn.classList.add("active");
  ratioPhotoBtn.classList.remove("active");
  resetCropRect();
  drawCropUI();
});

ratioPhotoBtn.addEventListener("click", () => {
  lockPhotoRatio = true;
  ratioPhotoBtn.classList.add("active");
  ratioFreeBtn.classList.remove("active");
  resetCropRect();
  drawCropUI();
});

applyCropBtn.addEventListener("click", () => {
  if (!workingCanvas) return;
  const sx = workingCanvas.width / cropCanvas.width;
  const sy = workingCanvas.height / cropCanvas.height;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(cropRect.w * sx));
  c.height = Math.max(1, Math.round(cropRect.h * sy));
  c.getContext("2d").drawImage(
    workingCanvas,
    cropRect.x * sx,
    cropRect.y * sy,
    cropRect.w * sx,
    cropRect.h * sy,
    0,
    0,
    c.width,
    c.height
  );
  croppedCanvas = c;
  closeModal(cropModal);
  processOutput();
});

function getPointerPos(e) {
  const rect = cropCanvas.getBoundingClientRect();
  const cx = e.touches ? e.touches[0].clientX : e.clientX;
  const cy = e.touches ? e.touches[0].clientY : e.clientY;
  return {
    x: (cx - rect.left) * (cropCanvas.width / rect.width),
    y: (cy - rect.top) * (cropCanvas.height / rect.height)
  };
}

function hitTest(px, py) {
  const r = 22;
  const { x, y, w, h } = cropRect;
  if (Math.hypot(px - x, py - y) <= r) return "nw";
  if (Math.hypot(px - (x + w), py - y) <= r) return "ne";
  if (Math.hypot(px - x, py - (y + h)) <= r) return "sw";
  if (Math.hypot(px - (x + w), py - (y + h)) <= r) return "se";
  if (px >= x && px <= x + w && py >= y && py <= y + h) return "move";
  return null;
}

function onPointerDown(e) {
  const pos = getPointerPos(e);
  dragMode = hitTest(pos.x, pos.y);
  if (!dragMode) return;
  e.preventDefault();
  dragStart = pos;
  rectStart = { ...cropRect };
}

function onPointerMove(e) {
  if (!dragMode) return;
  e.preventDefault();
  const pos = getPointerPos(e);
  const dx = pos.x - dragStart.x;
  const dy = pos.y - dragStart.y;
  const minSize = 36;
  const cw = cropCanvas.width;
  const ch = cropCanvas.height;

  let { x, y, w, h } = rectStart;
  if (dragMode === "move") {
    x = Math.max(0, Math.min(cw - w, x + dx));
    y = Math.max(0, Math.min(ch - h, y + dy));
  } else {
    if (dragMode.includes("e")) w = Math.max(minSize, Math.min(cw - x, w + dx));
    if (dragMode.includes("s")) h = Math.max(minSize, Math.min(ch - y, h + dy));
    if (dragMode.includes("w")) {
      const nx = Math.max(0, Math.min(x + w - minSize, x + dx));
      w += x - nx;
      x = nx;
    }
    if (dragMode.includes("n")) {
      const ny = Math.max(0, Math.min(y + h - minSize, y + dy));
      h += y - ny;
      y = ny;
    }
    if (lockPhotoRatio) {
      const ratio = 200 / 230;
      if (w / h > ratio) w = h * ratio;
      else h = w / ratio;
    }
  }
  cropRect = { x, y, w, h };
  drawCropUI();
}

function onPointerUp() {
  dragMode = null;
}

cropCanvas.addEventListener("mousedown", onPointerDown);
window.addEventListener("mousemove", onPointerMove);
window.addEventListener("mouseup", onPointerUp);
cropCanvas.addEventListener("touchstart", onPointerDown, { passive: false });
window.addEventListener("touchmove", onPointerMove, { passive: false });
window.addEventListener("touchend", onPointerUp);

// Gear Settings Modal
gearBtn.addEventListener("click", () => openModal(gearModal));

document.querySelectorAll("#fixGrid .chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeFix = btn.dataset.fix;
    document.querySelectorAll("#fixGrid .chip-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");

    if (activeFix === "auto") applyPresetDefaults();
    else if (activeFix === "dark") { brightnessRange.value = 165; contrastRange.value = 210; }
    else if (activeFix === "light") { brightnessRange.value = 85; contrastRange.value = 175; }
    else if (activeFix === "white") { brightnessRange.value = 140; contrastRange.value = 240; }

    brightnessVal.textContent = `${brightnessRange.value}%`;
    contrastVal.textContent = `${contrastRange.value}%`;
    if (croppedCanvas) processOutput();
  });
});

brightnessRange.addEventListener("input", () => {
  brightnessVal.textContent = `${brightnessRange.value}%`;
  if (croppedCanvas) processOutput();
});
contrastRange.addEventListener("input", () => {
  contrastVal.textContent = `${contrastRange.value}%`;
  if (croppedCanvas) processOutput();
});

document.querySelectorAll("#formatGrid .chip-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    activeFormat = btn.dataset.format;
    document.querySelectorAll("#formatGrid .chip-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    if (croppedCanvas) processOutput();
  });
});

resetSettingsBtn.addEventListener("click", () => {
  activeFix = "auto";
  activeFormat = "jpg";
  document.querySelectorAll("#fixGrid .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.fix === "auto"));
  document.querySelectorAll("#formatGrid .chip-btn").forEach((b) => b.classList.toggle("active", b.dataset.format === "jpg"));
  applyPresetDefaults();
  if (croppedCanvas) processOutput();
});

// Processing Helpers
function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

async function finalizeJpeg(blob, minBytes, targetBytes) {
  let buf = new Uint8Array(await blob.arrayBuffer());
  if (buf.length > 18 && buf[2] === 0xff && buf[3] === 0xe0) {
    buf[13] = 1;
    buf[14] = 0x00; buf[15] = 0xc8; // 200 DPI X
    buf[16] = 0x00; buf[17] = 0xc8; // 200 DPI Y
  }
  if (buf.length < minBytes && buf.length >= 4) {
    const padLen = targetBytes - buf.length - 4;
    if (padLen > 0) {
      const segLen = padLen + 2;
      const com = new Uint8Array(4 + padLen);
      com[0] = 0xff;
      com[1] = 0xfe;
      com[2] = (segLen >> 8) & 0xff;
      com[3] = segLen & 0xff;
      com.fill(0x20, 4);
      const out = new Uint8Array(buf.length + com.length);
      out.set(buf.subarray(0, buf.length - 2), 0);
      out.set(com, buf.length - 2);
      out.set(buf.subarray(buf.length - 2), buf.length - 2 + com.length);
      buf = out;
    }
  }
  return new Blob([buf], { type: "image/jpeg" });
}

async function buildSingleImagePdf(jpegBlob, imgW, imgH) {
  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  const enc = new TextEncoder();
  const parts = [];
  const offsets = [0];
  let len = 0;
  function pushStr(s) { const b = enc.encode(s); parts.push(b); len += b.length; }
  function pushBytes(b) { parts.push(b); len += b.length; }

  pushStr("%PDF-1.4\n");
  offsets.push(len); pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");
  offsets.push(len); pushStr("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");
  offsets.push(len); pushStr(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${imgW} ${imgH}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
  offsets.push(len); pushStr(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`);
  pushBytes(jpegBytes);
  pushStr("\nendstream\nendobj\n");
  const content = `q\n${imgW} 0 0 ${imgH} 0 0 cm\n/Im0 Do\nQ\n`;
  offsets.push(len); pushStr(`5 0 obj\n<< /Length ${content.length} >>\nstream\n${content}endstream\nendobj\n`);
  const xrefPos = len;
  pushStr(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < offsets.length; i++) pushStr(String(offsets[i]).padStart(10, "0") + " 00000 n \n");
  pushStr(`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}

async function processOutput() {
  if (!croppedCanvas) return;
  const { width, height, minBytes, maxBytes, targetBytes } = activePreset;
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const ctx = out.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const b = Number(brightnessRange.value);
  const c = Number(contrastRange.value);
  ctx.filter = activeFix === "white"
    ? `grayscale(100%) brightness(${b}%) contrast(${c}%)`
    : `brightness(${b}%) contrast(${c}%)`;
  ctx.drawImage(croppedCanvas, 0, 0, width, height);
  ctx.filter = "none";

  if (activeFix === "white") {
    const imgData = ctx.getImageData(0, 0, width, height);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const val = lum > 175 ? 255 : Math.max(0, lum - 30);
      d[i] = d[i + 1] = d[i + 2] = val;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  finalDataUrl = out.toDataURL("image/jpeg", 0.92);

  if (activeFormat === "png") {
    finalBlob = await canvasToBlob(out, "image/png");
  } else if (activeFormat === "webp") {
    finalBlob = await canvasToBlob(out, "image/webp", 0.9);
  } else {
    let jpgBlob = null;
    for (let q = 0.95; q >= 0.2; q -= 0.05) {
      jpgBlob = await canvasToBlob(out, "image/jpeg", Number(q.toFixed(2)));
      if (jpgBlob && jpgBlob.size <= maxBytes) break;
    }
    jpgBlob = await finalizeJpeg(jpgBlob, minBytes, targetBytes);
    finalBlob = activeFormat === "pdf"
      ? await buildSingleImagePdf(jpgBlob, width, height)
      : jpgBlob;
  }

  const sizeKB = (finalBlob.size / 1024).toFixed(1);
  const fileName = `${activePreset.fileBase}.${activeFormat}`;
  statusLine.textContent = `${fileName} • ${width}×${height} px • ${sizeKB} KB`;
  statusLine.className = "status-line ok";
  readyBadge.classList.remove("hidden");
  previewBtn.disabled = false;
  downloadBtn.disabled = false;
}

previewBtn.addEventListener("click", () => {
  if (!finalBlob) return;
  const sizeKB = (finalBlob.size / 1024).toFixed(1);
  const fileName = `${activePreset.fileBase}.${activeFormat}`;
  previewTitle.textContent = fileName;
  previewImg.src = finalDataUrl;
  previewMeta.textContent = `${activePreset.width}×${activePreset.height} px • ${sizeKB} KB` + (activeFormat === "pdf" ? " • PDF Ready" : "");
  openModal(previewModal);
});

function triggerDownload() {
  if (!finalBlob) return;
  const url = URL.createObjectURL(finalBlob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${activePreset.fileBase}.${activeFormat}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

downloadBtn.addEventListener("click", triggerDownload);
modalDownloadBtn.addEventListener("click", triggerDownload);

renderPresets();
applyPresetDefaults();
