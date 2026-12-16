import * as THREE from 'three';

const FONT_STACK =
  '"IBM Plex Mono", "Segoe UI", "Nirmala UI", "Leelawadee UI", "Myanmar Text", "Ebrima", "Malgun Gothic", "Yu Gothic", "Microsoft YaHei", "Gadugi", "Sylfaen", "Arial Unicode MS", sans-serif';

/**
 * Renders all 117 "I love you" phrases onto a single high-resolution 4096x4096
 * CanvasTexture (4 columns x 30 rows = 120 slots) and returns exact UV rects
 * and aspect ratios so each instanced word quad renders sharply with zero stretch.
 */
export function createTextAtlas(languages, maxTexSize = 4096) {
  const size = Math.min(4096, maxTexSize || 4096);
  const cols = 4;
  const rows = 30;
  const cellW = Math.floor(size / cols);
  const cellH = Math.floor(size / rows);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { alpha: true });
  ctx.clearRect(0, 0, size, size);

  const uvMeta = [];
  const scaleFactor = size / 4096;
  const baseFontPx = Math.round(74 * scaleFactor);
  const padX = Math.round(24 * scaleFactor);
  const maxDrawW = cellW - padX * 2;

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';

  for (let i = 0; i < languages.length; i++) {
    const entry = languages[i];
    const col = i % cols;
    const row = Math.floor(i / cols);

    const x0 = col * cellW;
    const y0 = row * cellH;
    const cy = y0 + cellH * 0.52;

    let fontPx = baseFontPx;
    ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
    let measured = ctx.measureText(entry.phrase).width;

    if (measured > maxDrawW && measured > 0) {
      fontPx = Math.max(24, Math.floor(fontPx * (maxDrawW / measured)));
      ctx.font = `500 ${fontPx}px ${FONT_STACK}`;
      measured = ctx.measureText(entry.phrase).width;
    }

    const drawW = Math.max(12, Math.min(maxDrawW, measured));
    ctx.fillText(entry.phrase, x0 + padX, cy);

    // Slight horizontal padding around measured glyphs so mipmaps never bleed neighbors
    const uvPad = 6 * scaleFactor;
    const u0 = (x0 + padX - uvPad) / size;
    const uWidth = (drawW + uvPad * 2) / size;

    // CanvasTexture uses flipY = true, so canvas top (y=0) maps to v=1.0
    const vHeight = cellH / size;
    const v0 = 1.0 - (y0 + cellH) / size;

    const aspect = (drawW + uvPad * 2) / cellH;

    uvMeta.push({
      id: entry.id,
      u0,
      v0,
      uWidth,
      vHeight,
      aspect,
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.needsUpdate = true;

  return { texture, uvMeta, size };
}
