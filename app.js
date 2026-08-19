\
const editorCanvas = document.getElementById('editorCanvas');
const editorCtx = editorCanvas.getContext('2d');
const outputCanvas = document.getElementById('outputCanvas');
const outputCtx = outputCanvas.getContext('2d');

const dropZone = document.getElementById('dropZone');
const emptyState = document.getElementById('emptyState');
const previewEmpty = document.getElementById('previewEmpty');
const sourceStatus = document.getElementById('sourceStatus');
const statusEl = document.getElementById('status');

const fileInput = document.getElementById('fileInput');
const aspectSelect = document.getElementById('aspectSelect');
const customAspectRow = document.getElementById('customAspectRow');
const customWidth = document.getElementById('customWidth');
const customHeight = document.getElementById('customHeight');
const zoomRange = document.getElementById('zoomRange');
const tabletopScale = document.getElementById('tabletopScale');
const dpiInput = document.getElementById('dpiInput');
const heightUnit = document.getElementById('heightUnit');
const characterHeight = document.getElementById('characterHeight');
const outputInfo = document.getElementById('outputInfo');
const downloadBtn = document.getElementById('downloadBtn');

let sourceImage = null;
let baseScale = 1;
let zoom = 1;
let offsetX = 0;
let offsetY = 0;
let dragging = false;
let lastPointerX = 0;
let lastPointerY = 0;


function uint32ToBytes(value) {
  return new Uint8Array([
    (value >>> 24) & 0xff,
    (value >>> 16) & 0xff,
    (value >>> 8) & 0xff,
    value & 0xff
  ]);
}

function readUint32(bytes, offset) {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  ) >>> 0;
}

function concatUint8Arrays(...arrays) {
  const totalLength = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const arr of arrays) {
    result.set(arr, offset);
    offset += arr.length;
  }
  return result;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function createPngChunk(type, data) {
  const typeBytes = new TextEncoder().encode(type);
  const chunkBody = concatUint8Arrays(typeBytes, data);
  const chunkCrc = uint32ToBytes(crc32(chunkBody));
  return concatUint8Arrays(uint32ToBytes(data.length), chunkBody, chunkCrc);
}

async function setPngDpiMetadata(blob, dpi) {
  const pngBytes = new Uint8Array(await blob.arrayBuffer());
  const pngSignature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  for (let i = 0; i < pngSignature.length; i += 1) {
    if (pngBytes[i] !== pngSignature[i]) {
      throw new Error('The exported file is not a valid PNG.');
    }
  }

  const pixelsPerMeter = Math.max(1, Math.round(Number(dpi) * 39.37007874015748));
  const physData = new Uint8Array(9);
  physData.set(uint32ToBytes(pixelsPerMeter), 0);
  physData.set(uint32ToBytes(pixelsPerMeter), 4);
  physData[8] = 1; // unit specifier: meter
  const physChunk = createPngChunk('pHYs', physData);

  let offset = 8;
  let ihdrEnd = -1;

  while (offset < pngBytes.length) {
    const length = readUint32(pngBytes, offset);
    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7]
    );
    const chunkEnd = offset + 12 + length;

    if (type === 'IHDR') {
      ihdrEnd = chunkEnd;
    }

    if (type === 'pHYs') {
      return new Blob([
        pngBytes.slice(0, offset),
        physChunk,
        pngBytes.slice(chunkEnd)
      ], { type: 'image/png' });
    }

    if (type === 'IDAT') {
      const insertAt = ihdrEnd > -1 ? ihdrEnd : offset;
      return new Blob([
        pngBytes.slice(0, insertAt),
        physChunk,
        pngBytes.slice(insertAt)
      ], { type: 'image/png' });
    }

    if (type === 'IEND') {
      const insertAt = ihdrEnd > -1 ? ihdrEnd : offset;
      return new Blob([
        pngBytes.slice(0, insertAt),
        physChunk,
        pngBytes.slice(insertAt)
      ], { type: 'image/png' });
    }

    offset = chunkEnd;
  }

  throw new Error('Unable to write PNG metadata.');
}

function currentAspect() {
  if (aspectSelect.value === 'custom') {
    const w = Math.max(0.1, Number(customWidth.value) || 1);
    const h = Math.max(0.1, Number(customHeight.value) || 1);
    return w / h;
  }
  return Number(aspectSelect.value);
}

function sizeEditorCanvas() {
  const aspect = currentAspect();
  const maxW = Math.min(520, Math.max(280, dropZone.clientWidth - 44));
  const maxH = 500;
  let w = maxW;
  let h = w / aspect;
  if (h > maxH) { h = maxH; w = h * aspect; }

  editorCanvas.width = Math.round(w);
  editorCanvas.height = Math.round(h);
  editorCanvas.style.width = editorCanvas.width + 'px';
  editorCanvas.style.height = editorCanvas.height + 'px';

  if (sourceImage) fitImageToCanvas(true);
  drawEditor();
}

function fitImageToCanvas(resetPosition = true) {
  if (!sourceImage) return;
  baseScale = Math.max(
    editorCanvas.width / sourceImage.naturalWidth,
    editorCanvas.height / sourceImage.naturalHeight
  );
  zoom = 1;
  zoomRange.value = '1';
  if (resetPosition) { offsetX = 0; offsetY = 0; }
  clampOffsets();
}

function clampOffsets() {
  if (!sourceImage) return;
  const scale = baseScale * zoom;
  const drawW = sourceImage.naturalWidth * scale;
  const drawH = sourceImage.naturalHeight * scale;
  const maxX = Math.max(0, (drawW - editorCanvas.width) / 2);
  const maxY = Math.max(0, (drawH - editorCanvas.height) / 2);
  offsetX = Math.min(maxX, Math.max(-maxX, offsetX));
  offsetY = Math.min(maxY, Math.max(-maxY, offsetY));
}

function drawEditor() {
  editorCtx.clearRect(0, 0, editorCanvas.width, editorCanvas.height);
  editorCtx.fillStyle = '#ffffff';
  editorCtx.fillRect(0, 0, editorCanvas.width, editorCanvas.height);
  if (!sourceImage) return;

  const scale = baseScale * zoom;
  const drawW = sourceImage.naturalWidth * scale;
  const drawH = sourceImage.naturalHeight * scale;
  const x = (editorCanvas.width - drawW) / 2 + offsetX;
  const y = (editorCanvas.height - drawH) / 2 + offsetY;
  editorCtx.drawImage(sourceImage, x, y, drawW, drawH);

  editorCtx.save();
  editorCtx.strokeStyle = 'rgba(0,0,0,.35)';
  editorCtx.lineWidth = 2;
  editorCtx.strokeRect(1, 1, editorCanvas.width - 2, editorCanvas.height - 2);
  editorCtx.restore();
}

let renderQueued = false;
function scheduleStandeeRender() {
  if (!sourceImage || renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    renderStandee();
  });
}

function renderStandee() {
  if (!sourceImage) return;
  const front = document.createElement('canvas');
  const frontCtx = front.getContext('2d');
  renderCrop(front, frontCtx);

  outputCanvas.width = front.width;
  outputCanvas.height = front.height * 2;
  outputCtx.clearRect(0, 0, outputCanvas.width, outputCanvas.height);
  outputCtx.fillStyle = '#ffffff';
  outputCtx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);

  outputCtx.save();
  outputCtx.translate(0, front.height);
  outputCtx.scale(1, -1);
  outputCtx.drawImage(front, 0, 0);
  outputCtx.restore();

  outputCtx.drawImage(front, 0, front.height);

  outputCtx.save();
  outputCtx.strokeStyle = 'rgba(0,0,0,.35)';
  outputCtx.setLineDash([12, 10]);
  outputCtx.lineWidth = Math.max(1, Math.round(front.width / 900));
  outputCtx.beginPath();
  outputCtx.moveTo(0, front.height + 0.5);
  outputCtx.lineTo(outputCanvas.width, front.height + 0.5);
  outputCtx.stroke();
  outputCtx.restore();

  outputCanvas.style.display = 'block';
  previewEmpty.style.display = 'none';
  downloadBtn.disabled = false;
  statusEl.textContent = `Live preview: ${outputCanvas.width} × ${outputCanvas.height}px`;
}

function loadFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    statusEl.textContent = 'Please use an image file.';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => loadImageFromDataURL(reader.result);
  reader.readAsDataURL(file);
}

function loadImageFromDataURL(dataURL) {
  const img = new Image();
  img.onload = () => {
    sourceImage = img;
    editorCanvas.style.display = 'block';
    emptyState.style.display = 'none';
    sourceStatus.textContent = `${img.naturalWidth} × ${img.naturalHeight}px`;
    downloadBtn.disabled = false;
    statusEl.textContent = '';
    sizeEditorCanvas();
    scheduleStandeeRender();
  };
  img.onerror = () => { statusEl.textContent = 'That image could not be loaded.'; };
  img.src = dataURL;
}

function canvasPoint(event) {
  const rect = editorCanvas.getBoundingClientRect();
  const scaleX = editorCanvas.width / rect.width;
  const scaleY = editorCanvas.height / rect.height;
  return {
    x: (event.clientX - rect.left) * scaleX,
    y: (event.clientY - rect.top) * scaleY
  };
}

editorCanvas.addEventListener('pointerdown', (e) => {
  if (!sourceImage) return;
  dragging = true;
  editorCanvas.classList.add('dragging');
  editorCanvas.setPointerCapture(e.pointerId);
  const p = canvasPoint(e);
  lastPointerX = p.x;
  lastPointerY = p.y;
});

editorCanvas.addEventListener('pointermove', (e) => {
  if (!dragging || !sourceImage) return;
  const p = canvasPoint(e);
  offsetX += p.x - lastPointerX;
  offsetY += p.y - lastPointerY;
  lastPointerX = p.x;
  lastPointerY = p.y;
  clampOffsets();
  drawEditor();
  scheduleStandeeRender();
});

function stopDragging(e) {
  dragging = false;
  editorCanvas.classList.remove('dragging');
  if (e && editorCanvas.hasPointerCapture?.(e.pointerId)) {
    editorCanvas.releasePointerCapture(e.pointerId);
  }
}
editorCanvas.addEventListener('pointerup', stopDragging);
editorCanvas.addEventListener('pointercancel', stopDragging);

zoomRange.addEventListener('input', () => {
  if (!sourceImage) return;
  zoom = Number(zoomRange.value);
  clampOffsets();
  drawEditor();
  scheduleStandeeRender();
});

fileInput.addEventListener('change', () => {
  if (fileInput.files[0]) loadFile(fileInput.files[0]);
});

['dragenter', 'dragover'].forEach(type => {
  dropZone.addEventListener(type, e => {
    e.preventDefault();
    dropZone.classList.add('dragover');
  });
});
['dragleave', 'drop'].forEach(type => {
  dropZone.addEventListener(type, e => {
    e.preventDefault();
    dropZone.classList.remove('dragover');
  });
});
dropZone.addEventListener('drop', e => {
  const file = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
  if (file) loadFile(file);
});

document.addEventListener('paste', e => {
  const item = [...(e.clipboardData?.items || [])].find(i => i.type.startsWith('image/'));
  if (!item) return;
  const file = item.getAsFile();
  if (file) {
    loadFile(file);
    statusEl.textContent = 'Image pasted from clipboard.';
  }
});

aspectSelect.addEventListener('change', () => {
  customAspectRow.style.display = aspectSelect.value === 'custom' ? 'grid' : 'none';
  sizeEditorCanvas();
  updateOutputInfo();
  scheduleStandeeRender();
});

[customWidth, customHeight].forEach(input => {
  input.addEventListener('input', () => {
    if (aspectSelect.value === 'custom') {
      sizeEditorCanvas();
      updateOutputInfo();
      scheduleStandeeRender();
    }
  });
});

function characterHeightCm() {
  const value = Math.max(0.1, Number(characterHeight.value) || 0.1);
  return heightUnit.value === 'ft' ? value * 30.48 : value;
}

function calculatedOutputSize() {
  const referenceCharacterCm = 182.88;
  const scaleMm = Number(tabletopScale.value);
  const dpi = Math.max(72, Number(dpiInput.value) || 300);
  const characterCm = characterHeightCm();
  const printedHeightMm = scaleMm * (characterCm / referenceCharacterCm);
  const outH = Math.max(1, Math.round((printedHeightMm / 25.4) * dpi));
  const outW = Math.max(1, Math.round(outH * currentAspect()));
  return { outW, outH, printedHeightMm, dpi };
}

function updateOutputInfo() {
  const { outW, outH, printedHeightMm, dpi } = calculatedOutputSize();
  outputInfo.textContent = `${printedHeightMm.toFixed(1)} mm printed height • ${outW} × ${outH} px at ${dpi} DPI`;
}

function updatePhysicalSettings() {
  updateOutputInfo();
  scheduleStandeeRender();
}

[tabletopScale, heightUnit].forEach(input => {
  input.addEventListener('change', updatePhysicalSettings);
});
[dpiInput, characterHeight].forEach(input => {
  input.addEventListener('input', updatePhysicalSettings);
  input.addEventListener('change', updatePhysicalSettings);
});

function renderCrop(targetCanvas, targetCtx) {
  const { outW, outH } = calculatedOutputSize();
  targetCanvas.width = outW;
  targetCanvas.height = outH;
  const sx = outW / editorCanvas.width;
  const sy = outH / editorCanvas.height;
  targetCtx.save();
  targetCtx.scale(sx, sy);
  targetCtx.drawImage(editorCanvas, 0, 0);
  targetCtx.restore();
}

downloadBtn.addEventListener('click', () => {
  if (downloadBtn.disabled) return;
  const { dpi, outW, outH } = calculatedOutputSize();
  statusEl.textContent = `Preparing ${outW} × ${outH * 2}px PNG at ${dpi} DPI…`;

  try {
    outputCanvas.toBlob(async (blob) => {
      if (!blob) {
        statusEl.textContent = 'Could not create the PNG. Try changing a setting and downloading again.';
        return;
      }

      try {
        const pngWithMetadata = await setPngDpiMetadata(blob, dpi);
        const url = URL.createObjectURL(pngWithMetadata);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'ttrpg-standee.png';
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
        statusEl.textContent = `Download started. Exported ${outputCanvas.width} × ${outputCanvas.height}px PNG with ${dpi} DPI metadata.`;
      } catch (err) {
        console.error('PNG metadata export failed:', err);
        try {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = 'ttrpg-standee.png';
          link.style.display = 'none';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          statusEl.textContent = `Download started, but DPI metadata could not be written. Pixel size is still ${outputCanvas.width} × ${outputCanvas.height}px.`;
        } catch (fallbackDownloadErr) {
          try {
            const dataUrl = outputCanvas.toDataURL('image/png');
            const fallback = window.open(dataUrl, '_blank');
            statusEl.textContent = fallback
              ? 'The PNG opened in a new tab. Save the image from there.'
              : 'Your browser blocked the download. Allow pop-ups/downloads for this page and try again.';
          } catch (fallbackErr) {
            statusEl.textContent = 'Your browser blocked the PNG download.';
          }
        }
      }
    }, 'image/png');
  } catch (err) {
    statusEl.textContent = 'Unable to start the download in this browser.';
  }
});

window.addEventListener('resize', () => {
  clearTimeout(window.__standeeResizeTimer);
  window.__standeeResizeTimer = setTimeout(() => {
    sizeEditorCanvas();
    scheduleStandeeRender();
  }, 120);
});

sizeEditorCanvas();
updateOutputInfo();
