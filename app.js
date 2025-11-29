const imageInput = document.getElementById('imageInput');
const previewCanvas = document.getElementById('previewCanvas');
const previewWrapper = document.querySelector('.preview-wrapper');
const dimensionInfo = document.getElementById('dimensionInfo');
const formatInfo = document.getElementById('formatInfo');
const logoHandle = document.getElementById('logoHandle');
const logoSizeSlider = document.getElementById('logoSizeSlider');
const downloadBtn = document.getElementById('downloadBtn');
const resetBtn = document.getElementById('resetBtn');
const presetButtons = document.querySelectorAll('[data-preset]');
const presetBadge = document.getElementById('presetBadge');
const flowSteps = document.querySelectorAll('[data-flow-step]');
const photoOffsetXInput = document.getElementById('photoOffsetX');
const photoOffsetYInput = document.getElementById('photoOffsetY');
const photoZoomInput = document.getElementById('photoZoom');
const resetFrameBtn = document.getElementById('resetFrameBtn');

const canvasCtx = previewCanvas.getContext('2d');

const PRESETS = {
  feed: { width: 1080, height: 1350, label: 'Feed (4:5)' },
  story: { width: 1080, height: 1920, label: 'Story (9:16)' },
};

const FLOW_SEQUENCE = ['upload', 'preview', 'download'];

const logoAsset = new Image();
logoAsset.src = 'logo.png';
logoAsset.addEventListener('load', () => {
  if (state.userImage) {
    placeLogoHandle();
  }
});

const state = {
  userImage: null,
  originalSize: { width: 0, height: 0 },
  presetKey: 'feed',
  drawPlan: null,
  previewScale: 1,
  previewSize: { width: 0, height: 0 },
  imageOffset: { x: 0.5, y: 0.5 },
  imageZoom: 1,
  logoRelPos: { x: 0.72, y: 0.72 },
  logoSizeRatio: Number(logoSizeSlider.value) / 100,
  flowStage: 'upload',
};

let dragInfo = {
  active: false,
  pointerId: null,
  offsetX: 0,
  offsetY: 0,
};

let imageDrag = {
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  startOffset: { x: 0.5, y: 0.5 },
};

imageInput.addEventListener('change', handleFileSelection);
logoSizeSlider.addEventListener('input', handleLogoSizeChange);
downloadBtn.addEventListener('click', downloadComposedImage);
resetBtn.addEventListener('click', resetInterface);

logoHandle.addEventListener('pointerdown', startDragging);
window.addEventListener('pointermove', dragLogo);
window.addEventListener('pointerup', stopDragging);
window.addEventListener('pointercancel', stopDragging);

presetButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const presetKey = button.dataset.preset;
    if (!presetKey || !state.userImage) return;
    setPreset(presetKey, { resetOffset: true });
  });
});

previewCanvas.addEventListener('pointerdown', startImageDrag);
window.addEventListener('pointermove', dragImage);
window.addEventListener('pointerup', stopImageDrag);
window.addEventListener('pointercancel', stopImageDrag);

photoOffsetXInput.addEventListener('input', handleOffsetSlider);
photoOffsetYInput.addEventListener('input', handleOffsetSlider);
photoZoomInput.addEventListener('input', handleZoomSlider);
resetFrameBtn.addEventListener('click', () => {
  if (!state.userImage) return;
  resetFrameControls();
  drawPreview();
});

updatePresetButtons();
setFlowStage(state.flowStage);
syncImageControls();
toggleControls(false);

function handleLogoSizeChange() {
  state.logoSizeRatio = Number(logoSizeSlider.value) / 100;
  if (!state.userImage) {
    return;
  }
  keepLogoInsideBounds();
  placeLogoHandle();
}

function handleOffsetSlider() {
  if (!state.userImage) return;
  state.imageOffset.x = clamp(Number(photoOffsetXInput.value) / 100, 0, 1);
  state.imageOffset.y = clamp(Number(photoOffsetYInput.value) / 100, 0, 1);
  drawPreview();
}

function handleZoomSlider() {
  if (!state.userImage) return;
  state.imageZoom = clamp(Number(photoZoomInput.value) / 100, 1, 1.6);
  drawPreview();
}

async function handleFileSelection(event) {
  const [file] = event.target.files ?? [];
  if (!file) return;

  try {
    const image = await loadImageFromFile(file);
    state.userImage = image;
    state.originalSize = { width: image.width, height: image.height };
    state.logoRelPos = { x: 0.72, y: 0.72 };
    resetFrameControls();
    const detectedPreset = detectPreset(image);
    setPreset(detectedPreset, { resetOffset: false, silent: true });
    updateMetaInfo();
    drawPreview();
    toggleControls(true);
    setFlowStage('preview');
  } catch (error) {
    console.error(error);
    alert('Não foi possível ler a imagem selecionada.');
  }
}

function detectPreset(image) {
  const ratio = image.width / image.height;
  return ratio < 0.8 ? 'story' : 'feed';
}

function getActivePreset() {
  return PRESETS[state.presetKey] ?? PRESETS.feed;
}

function setPreset(key, { resetOffset = false, silent = false } = {}) {
  if (!PRESETS[key]) {
    return;
  }
  state.presetKey = key;
  if (resetOffset) {
    resetFrameControls();
  } else {
    syncImageControls();
  }
  updatePresetButtons();
  if (!silent && state.userImage) {
    updateMetaInfo();
    drawPreview();
  }
}

function updatePresetButtons() {
  presetButtons.forEach((button) => {
    const isActive = button.dataset.preset === state.presetKey;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', String(isActive));
  });
}

function setFlowStage(stage) {
  if (!FLOW_SEQUENCE.includes(stage)) {
    return;
  }
  state.flowStage = stage;
  const stageIndex = FLOW_SEQUENCE.indexOf(stage);
  flowSteps.forEach((step) => {
    const stepKey = step.dataset.flowStep;
    const stepIndex = FLOW_SEQUENCE.indexOf(stepKey);
    const isDone = stepIndex >= 0 && stepIndex < stageIndex;
    const isActive = stepIndex === stageIndex;
    step.classList.toggle('is-done', isDone);
    step.classList.toggle('is-active', isActive);
  });
}

function updateMetaInfo() {
  if (!state.userImage) {
    dimensionInfo.textContent = '—';
    formatInfo.textContent = '—';
    if (presetBadge) {
      presetBadge.textContent = 'Formato pendente';
    }
    syncImageControls();
    return;
  }
  const preset = getActivePreset();
  dimensionInfo.textContent = `Original: ${state.originalSize.width} × ${state.originalSize.height}px | Saída: ${preset.width} × ${preset.height}px`;
  formatInfo.textContent = preset.label;
  if (presetBadge) {
    presetBadge.textContent = `${preset.label} · ${preset.width} × ${preset.height}px`;
  }
}

function resetImageOffset() {
  state.imageOffset = { x: 0.5, y: 0.5 };
}

function resetFrameControls() {
  resetImageOffset();
  state.imageZoom = 1;
  syncImageControls();
}

function syncOffsetInputs() {
  if (photoOffsetXInput) {
    photoOffsetXInput.value = Math.round((state.imageOffset.x ?? 0.5) * 100);
  }
  if (photoOffsetYInput) {
    photoOffsetYInput.value = Math.round((state.imageOffset.y ?? 0.5) * 100);
  }
}

function syncZoomInput() {
  if (photoZoomInput) {
    photoZoomInput.value = Math.round((state.imageZoom ?? 1) * 100);
  }
}

function syncImageControls() {
  syncOffsetInputs();
  syncZoomInput();
}

function createDrawPlan(image, preset, offset = { x: 0.5, y: 0.5 }) {
  if (!image || !preset.width || !preset.height) {
    return null;
  }
  const targetWidth = preset.width;
  const targetHeight = preset.height;
  const zoomFactor = clamp(state.imageZoom ?? 1, 1, 1.6);
  const scale = Math.max(targetWidth / image.width, targetHeight / image.height) * zoomFactor;
  const drawWidth = image.width * scale;
  const drawHeight = image.height * scale;
  const extraWidth = Math.max(drawWidth - targetWidth, 0);
  const extraHeight = Math.max(drawHeight - targetHeight, 0);
  const normalizedX = clamp(offset.x ?? 0.5, 0, 1);
  const normalizedY = clamp(offset.y ?? 0.5, 0, 1);
  const offsetX = -extraWidth * normalizedX;
  const offsetY = -extraHeight * normalizedY;

  return {
    scale,
    drawWidth,
    drawHeight,
    extraWidth,
    extraHeight,
    offsetX,
    offsetY,
  };
}

function drawPreview() {
  if (!state.userImage) {
    canvasCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
    logoHandle.style.display = 'none';
    previewWrapper.style.removeProperty('--preview-ratio');
    state.previewSize = { width: 0, height: 0 };
    return;
  }

  const preset = getActivePreset();
  previewWrapper.style.setProperty('--preview-ratio', `${preset.width} / ${preset.height}`);
  const plan = createDrawPlan(state.userImage, preset, state.imageOffset);
  if (!plan) return;
  state.drawPlan = plan;

  const wrapperRect = previewWrapper.getBoundingClientRect();
  const fallbackWidth = previewWrapper.parentElement ? previewWrapper.parentElement.clientWidth : 360;
  const ratio = preset.height / preset.width;
  const baseWidth = wrapperRect.width || fallbackWidth || 360;
  const displayWidth = Math.max(220, Math.min(720, Math.round(baseWidth)));
  const displayHeight = Math.round(displayWidth * ratio);

  previewCanvas.width = displayWidth;
  previewCanvas.height = displayHeight;
  previewCanvas.style.width = `${displayWidth}px`;
  previewCanvas.style.height = `${displayHeight}px`;

  canvasCtx.clearRect(0, 0, displayWidth, displayHeight);
  const scale = displayWidth / preset.width;
  if (plan) {
    canvasCtx.drawImage(
      state.userImage,
      plan.offsetX * scale,
      plan.offsetY * scale,
      plan.drawWidth * scale,
      plan.drawHeight * scale,
    );
  }

  state.previewScale = scale;
  state.previewSize = { width: displayWidth, height: displayHeight };

  keepLogoInsideBounds();
  placeLogoHandle();
}

function placeLogoHandle() {
  if (!state.userImage || !logoAsset.complete) {
    logoHandle.style.display = 'none';
    return;
  }

  const { width: logoWidth, height: logoHeight } = getLogoPreviewSize();
  const maxLeft = Math.max(0, state.previewSize.width - logoWidth);
  const maxTop = Math.max(0, state.previewSize.height - logoHeight);

  const leftPx = clamp(state.logoRelPos.x * state.previewSize.width, 0, maxLeft);
  const topPx = clamp(state.logoRelPos.y * state.previewSize.height, 0, maxTop);
  state.logoRelPos.x = state.previewSize.width ? leftPx / state.previewSize.width : 0;
  state.logoRelPos.y = state.previewSize.height ? topPx / state.previewSize.height : 0;

  logoHandle.style.width = `${logoWidth}px`;
  logoHandle.style.height = `${logoHeight}px`;
  logoHandle.style.left = `${leftPx}px`;
  logoHandle.style.top = `${topPx}px`;
  logoHandle.style.display = 'block';
  logoHandle.disabled = false;
}

function keepLogoInsideBounds() {
  const { width: logoWidth, height: logoHeight } = getLogoPreviewSize();
  if (!state.previewSize.width || !state.previewSize.height) return;

  const maxRelX = state.previewSize.width <= 0 ? 0 : (Math.max(state.previewSize.width - logoWidth, 0)) / state.previewSize.width;
  const maxRelY = state.previewSize.height <= 0 ? 0 : (Math.max(state.previewSize.height - logoHeight, 0)) / state.previewSize.height;

  state.logoRelPos.x = clamp(state.logoRelPos.x, 0, isFinite(maxRelX) ? maxRelX : 0);
  state.logoRelPos.y = clamp(state.logoRelPos.y, 0, isFinite(maxRelY) ? maxRelY : 0);
}

function getLogoPreviewSize() {
  if (!logoAsset.naturalWidth || !logoAsset.naturalHeight || !state.previewSize.width) {
    return { width: 80, height: 80 };
  }
  const reference = Math.min(state.previewSize.width, state.previewSize.height || state.previewSize.width);
  const width = reference * state.logoSizeRatio;
  const aspect = logoAsset.naturalHeight / logoAsset.naturalWidth;
  return {
    width,
    height: width * aspect,
  };
}

function startDragging(event) {
  if (!state.userImage) return;
  dragInfo = {
    active: true,
    pointerId: event.pointerId,
    offsetX: event.offsetX,
    offsetY: event.offsetY,
  };
  logoHandle.setPointerCapture(event.pointerId);
}

function dragLogo(event) {
  if (!dragInfo.active || dragInfo.pointerId !== event.pointerId) return;
  const wrapperRect = previewWrapper.getBoundingClientRect();
  const newLeft = event.clientX - wrapperRect.left - dragInfo.offsetX;
  const newTop = event.clientY - wrapperRect.top - dragInfo.offsetY;
  updateLogoPosition(newLeft, newTop);
}

function stopDragging(event) {
  if (!dragInfo.active || dragInfo.pointerId !== event.pointerId) return;
  dragInfo.active = false;
  logoHandle.releasePointerCapture(event.pointerId);
}

function updateLogoPosition(leftPx, topPx) {
  const { width: logoWidth, height: logoHeight } = getLogoPreviewSize();
  const maxLeft = Math.max(0, state.previewSize.width - logoWidth);
  const maxTop = Math.max(0, state.previewSize.height - logoHeight);

  const clampedLeft = clamp(leftPx, 0, maxLeft);
  const clampedTop = clamp(topPx, 0, maxTop);

  logoHandle.style.left = `${clampedLeft}px`;
  logoHandle.style.top = `${clampedTop}px`;

  if (state.previewSize.width) {
    state.logoRelPos.x = clampedLeft / state.previewSize.width;
  }
  if (state.previewSize.height) {
    state.logoRelPos.y = clampedTop / state.previewSize.height;
  }
}

function startImageDrag(event) {
  if (!state.userImage || (event.button !== undefined && event.button !== 0)) {
    return;
  }
  imageDrag = {
    active: true,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    startOffset: { ...state.imageOffset },
  };
  previewCanvas.setPointerCapture(event.pointerId);
  event.preventDefault();
}

function dragImage(event) {
  if (!imageDrag.active || imageDrag.pointerId !== event.pointerId) {
    return;
  }
  event.preventDefault();
  if (!state.userImage) {
    return stopImageDrag(event);
  }
  const preset = getActivePreset();
  const plan = state.drawPlan ?? createDrawPlan(state.userImage, preset, state.imageOffset);
  if (!plan) return;
  const displayScale = state.previewSize.width ? state.previewSize.width / preset.width : 1;
  const availableX = plan.extraWidth * displayScale;
  const availableY = plan.extraHeight * displayScale;
  let changed = false;

  if (availableX > 0) {
    const deltaRelX = (event.clientX - imageDrag.startX) / (availableX || 1);
    const nextX = clamp(imageDrag.startOffset.x - deltaRelX, 0, 1);
    if (nextX !== state.imageOffset.x) {
      state.imageOffset.x = nextX;
      changed = true;
    }
  }

  if (availableY > 0) {
    const deltaRelY = (event.clientY - imageDrag.startY) / (availableY || 1);
    const nextY = clamp(imageDrag.startOffset.y - deltaRelY, 0, 1);
    if (nextY !== state.imageOffset.y) {
      state.imageOffset.y = nextY;
      changed = true;
    }
  }

  if (changed) {
    syncOffsetInputs();
    drawPreview();
  }
}

function stopImageDrag(event) {
  if (!imageDrag.active || imageDrag.pointerId !== event.pointerId) {
    return;
  }
  imageDrag.active = false;
  imageDrag.pointerId = null;
  previewCanvas.releasePointerCapture(event.pointerId);
}

async function downloadComposedImage() {
  if (!state.userImage || !logoAsset.complete) return;

  const preset = getActivePreset();
  const plan = createDrawPlan(state.userImage, preset, state.imageOffset);
  if (!plan) return;
  state.drawPlan = plan;

  const output = document.createElement('canvas');
  output.width = preset.width;
  output.height = preset.height;
  const ctx = output.getContext('2d');
  ctx.clearRect(0, 0, output.width, output.height);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, output.width, output.height);

  if (plan) {
    ctx.drawImage(state.userImage, plan.offsetX, plan.offsetY, plan.drawWidth, plan.drawHeight);
  }

  const base = Math.min(output.width, output.height);
  const logoWidth = base * state.logoSizeRatio;
  const logoHeight = logoWidth * (logoAsset.naturalHeight / logoAsset.naturalWidth);
  const drawX = clamp(state.logoRelPos.x * output.width, 0, Math.max(0, output.width - logoWidth));
  const drawY = clamp(state.logoRelPos.y * output.height, 0, Math.max(0, output.height - logoHeight));

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(logoAsset, drawX, drawY, logoWidth, logoHeight);

  const link = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  link.download = `imagem-com-logo-${stamp}.png`;
  link.href = output.toDataURL('image/png', 1);
  link.click();
  setFlowStage('download');
}

function resetInterface() {
  state.userImage = null;
  state.originalSize = { width: 0, height: 0 };
  setPreset('feed', { resetOffset: true, silent: true });
  state.drawPlan = null;
  state.previewSize = { width: 0, height: 0 };
  state.logoRelPos = { x: 0.72, y: 0.72 };
  previewCanvas.width = 10;
  previewCanvas.height = 10;
  previewCanvas.style.width = '';
  previewCanvas.style.height = '';
  previewWrapper.style.removeProperty('--preview-ratio');
  canvasCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  imageInput.value = '';
  logoHandle.style.display = 'none';
  toggleControls(false);
  updateMetaInfo();
  setFlowStage('upload');
}

function toggleControls(enabled) {
  downloadBtn.disabled = !enabled;
  resetBtn.disabled = !enabled;
  logoHandle.disabled = !enabled;
  presetButtons.forEach((button) => {
    button.disabled = !enabled;
  });
  [photoOffsetXInput, photoOffsetYInput, photoZoomInput, logoSizeSlider].forEach((input) => {
    if (input) {
      input.disabled = !enabled;
    }
  });
  if (resetFrameBtn) {
    resetFrameBtn.disabled = !enabled;
  }
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Erro ao carregar a imagem.'));
      image.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Erro ao ler o arquivo.'));
    reader.readAsDataURL(file);
  });
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

window.addEventListener('resize', () => {
  if (!state.userImage) return;
  drawPreview();
});

