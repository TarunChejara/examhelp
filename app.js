// ExamHelp — Pure client-side image formatter
// Handles: Optional Crop + Rotate, Presets with "i" info, Gear Quick Fixes,
// JPG (200 DPI + KB lock) / PNG / WEBP / PDF output, Preview modal, Smart renaming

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

let originalImage = null;   // Raw uploaded Image
let workingCanvas = null;   // Rotated source canvas
let croppedCanvas = null;   // Final canvas passed into preset formatter
let finalBlob = null;
let finalDataUrl = "";
let rotationDeg = 0;

// Crop box state (in cropCanvas display coordinates)
let lockPhotoRatio = false;
let cropRect = { x: 0, y: 0, w: 0, h: 0 };
let dragMode = null; // "move" | "nw" | "ne" | "sw" | "se"
let dragStart = { x: 0, y: 0 };
let rectStart = { x: 0, y: 0, w: 0, h: 0 };

// DOM Elements
const guideText = document.getElementById("guideText");

const fileInput = document.getElementById("fileInput");
const cropCard = document.getElementById("cropCard");
const cropCanvas = document.getElementById("cropCanvas");
const rotateBtn = document.getElementById("rotateBtn");
const ratioFreeBtn = document.getElementById("ratioFreeBtn");
const ratioPhotoBtn = document.getElementById("ratioPhotoBtn");
const skipCropBtn = document.getElementById("skipCropBtn");
const applyCropBtn = document.getElementById("applyCropBtn");

const presetCard = document.getElementById("presetCard");
const presetGrid = document.getElementById("presetGrid");
const recropBtn = document.getElementById("recropBtn");
const gearBtn = document.getElementById("gearBtn");
const previewBtn = document.getElementById("previewBtn");
const downloadBtn = document.getElementById("downloadBtn");
const statusLine = document.getElementById("statusLine");

const infoModal = document.getElementById("infoModal");
const infoTitle = document.getElementById("infoTitle");
const infoBody = document.getElementById("infoBody");

const gearModal = document.getElementById("gearModal");
const brightnessRange = document.getElementById("brightnessRange");
const contrastRange = document.getElementById("contrastRange");
const brightnessVal = document.getElementById("brightnessVal");
const contrastVal = document.getElementById("contrastVal");
const resetSettingsBtn = document.getElementById("resetSettingsBtn");

const previewModal = document.getElementById("previewModal");
const previewTitle = document.getElementById("previewTitle");
const previewImg = document.getElementById("previewImg");
const previewMeta = document.getElementById("previewMeta");
const modalDownloadBtn = document.getElementById("modalDownloadBtn");

function setGuide(text) {
  guideText.textContent = text;
}

// Modal helpers
function openModal(el) {
  el.classList.remove("hidden");
}
function closeModal(el) {
  el.classList.add("hidden");
}
document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.getAttribute("data-close");
    closeModal(document.getElementById(id));
  });
});

// Render Preset Cards (with hidden specs behind "i" button)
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
        <p><strong>Output Name:</strong> <code>${p.fileBase}.${activeFormat}</code></p>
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

// Build rotated workingCanvas from originalImage
function rebuildWorkingCanvas() {
  const w = originalImage.naturalWidth;
  const h = originalImage.naturalHeight;
  const rad = (rotationDeg * Math.PI) / 180;
