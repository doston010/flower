import * as THREE from 'three';

export const TOTAL_SENTENCES = 22186;
export const PHASE_BUD = 0;
export const PHASE_STEM = 1;
export const PHASE_BLOOM = 2;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Gently curved stem centerline at t in [0, 1] (top -> bottom).
 */
export function stemCenterAt(t) {
  const y = 0.08 - t * 4.1;
  const x = Math.sin(t * Math.PI * 1.12) * 0.19 - t * 0.06;
  const z = Math.cos(t * Math.PI * 0.85) * 0.06 - 0.06;
  return new THREE.Vector3(x, y, z);
}

/**
 * Orthonormal basis quaternion: +X along tangentU, +Y along tangentV, +Z along normal.
 */
function frameToQuat(tangentU, tangentV, outQuat) {
  const x = tangentU.clone().normalize();
  const z = new THREE.Vector3().crossVectors(x, tangentV).normalize();
  if (z.lengthSq() < 1e-6) {
    outQuat.identity();
    return;
  }
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  const m = new THREE.Matrix4().makeBasis(x, y, z);
  outQuat.setFromRotationMatrix(m);
}

/**
 * Parametric sculpted rose/peony petal surface in local petal coordinates:
 * u in [-1, 1] (width), v in [0, 1] (base -> tip).
 */
function evalPetalLocal(u, v, cfg) {
  const { width, height, cupDepth, flareAngle, curlOut, waveAmp, waveFreq, asymmetry } = cfg;

  const profile = Math.pow(Math.sin(Math.pow(v, 0.65) * Math.PI * 0.93), 0.66);
  const tipNotch =
    1.0 - 0.06 * Math.exp(-Math.pow((v - 0.96) * 8.0, 2.0)) * Math.exp(-u * u * 10.0);

  const halfW = width * (0.16 + 0.84 * profile);
  const localX = u * halfW * (1.0 + asymmetry * u * 0.1);

  const vCurve = Math.pow(v, 0.86);
  const lengthSpan = height * vCurve * tipNotch;

  const cup = cupDepth * (1.0 - u * u) * Math.sin(v * Math.PI * 0.88);
  const tipV = Math.max(0, v - 0.44) / 0.56;
  const edgeCurl = curlOut * Math.pow(tipV, 1.75) * (0.58 + 0.42 * (1.0 - u * u * 0.35));
  const ruffle =
    waveAmp *
    Math.pow(v, 1.25) *
    (Math.sin(u * waveFreq + cfg.phaseOffset) * 0.65 +
      Math.cos(u * waveFreq * 1.8 - cfg.phaseOffset) * 0.35);

  const sinF = Math.sin(flareAngle);
  const cosF = Math.cos(flareAngle);

  const radial = lengthSpan * sinF + edgeCurl * 0.44 - cup * 0.30 + ruffle * 0.36;
  const vertical = lengthSpan * cosF - edgeCurl * 0.94 + cup * 0.14 + ruffle * 0.46;

  const wrapBack = -u * u * width * 0.34 * Math.sin(v * Math.PI * 0.84);

  return { pos: new THREE.Vector3(localX, vertical, radial + wrapBack), halfW };
}

/**
 * Generates all 22,186 word transforms, colors, UVs, and phase timings.
 */
export function generateFlowerCoordinates(languages, uvMeta) {
  const rand = mulberry32(20261216);
  const langCount = languages.length;

  const positions = new Float32Array(TOTAL_SENTENCES * 3);
  const quats = new Float32Array(TOTAL_SENTENCES * 4);
  const colors = new Float32Array(TOTAL_SENTENCES * 3);
  const scales = new Float32Array(TOTAL_SENTENCES * 2);
  const uvRects = new Float32Array(TOTAL_SENTENCES * 4);
  const meta = new Float32Array(TOTAL_SENTENCES * 4);

  const langOrder = new Uint16Array(TOTAL_SENTENCES);
  const pool = new Uint16Array(langCount);
  for (let i = 0; i < langCount; i++) pool[i] = i;

  for (let offset = 0; offset < TOTAL_SENTENCES; offset += langCount) {
    for (let i = langCount - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = pool[i];
      pool[i] = pool[j];
      pool[j] = tmp;
    }
    const take = Math.min(langCount, TOTAL_SENTENCES - offset);
    for (let i = 0; i < take; i++) {
      langOrder[offset + i] = pool[i];
    }
  }

  let cursor = 0;
  const tmpQuat = new THREE.Quaternion();
  const rotY = new THREE.Quaternion();
  const tiltQ = new THREE.Quaternion();
  const tmpColor = new THREE.Color();

  function pushInstance(pos, quat, color, worldHeight, phaseId, delay, rimHighlight) {
    if (cursor >= TOTAL_SENTENCES) return;
    const idx = cursor++;
    const langId = langOrder[idx];
    const uv = uvMeta[langId];

    const i3 = idx * 3;
    const i4 = idx * 4;
    const i2 = idx * 2;

    positions[i3] = pos.x;
    positions[i3 + 1] = pos.y;
    positions[i3 + 2] = pos.z;

    quats[i4] = quat.x;
    quats[i4 + 1] = quat.y;
    quats[i4 + 2] = quat.z;
    quats[i4 + 3] = quat.w;

    colors[i3] = color.r;
    colors[i3 + 1] = color.g;
    colors[i3 + 2] = color.b;

    scales[i2] = worldHeight;
    scales[i2 + 1] = uv.aspect;

    uvRects[i4] = uv.u0;
    uvRects[i4 + 1] = uv.v0;
    uvRects[i4 + 2] = uv.uWidth;
    uvRects[i4 + 3] = uv.vHeight;

    meta[i4] = phaseId;
    meta[i4 + 1] = delay;
    meta[i4 + 2] = langId;
    meta[i4 + 3] = rimHighlight;
  }

  // ---------------------------------------------------------------------------
  // 1. BUD PHASE (2,286 words): Emerald center core (186) + 10 inner bud petals (2,100)
  // ---------------------------------------------------------------------------
  for (let i = 0; i < 186; i++) {
    const phi = i * 2.3999632;
    const r = 0.02 + 0.13 * Math.sqrt(i / 186);
    const y = 0.48 + (1.0 - r / 0.15) * 0.14 + (rand() - 0.5) * 0.05;
    const pos = new THREE.Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r);

    const tU = new THREE.Vector3(-Math.sin(phi), 0.15 * (rand() - 0.5), Math.cos(phi));
    const tV = new THREE.Vector3(Math.cos(phi) * 0.3, 1.0, Math.sin(phi) * 0.3);
    frameToQuat(tU, tV, tmpQuat);

    tmpColor.setHSL(0.41 + (rand() - 0.5) * 0.04, 0.78, 0.52 + (1.0 - r / 0.15) * 0.22);
    pushInstance(pos, tmpQuat, tmpColor, 0.042 + rand() * 0.012, PHASE_BUD, (i / 186) * 0.35, 0.9);
  }

  const goldenAngle = 2.399963229728653;
  const eps = 0.02;

  function populatePetal(cfg, count, phaseId, delayBase, delaySpan, palette) {
    const yaw = cfg.yaw;
    rotY.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const baseOffset = new THREE.Vector3(
      Math.sin(yaw) * cfg.baseRadius,
      cfg.baseY,
      Math.cos(yaw) * cfg.baseRadius
    );

    const rows = Math.max(12, Math.min(28, Math.round(cfg.height / (cfg.wordSize * 0.92))));
    let placed = 0;

    for (let rIdx = 0; rIdx < rows && placed < count; rIdx++) {
      const remainingRows = rows - rIdx;
      const remainingWords = count - placed;
      const rowT = (rIdx + 0.45) / rows;
      // Lighter density near narrow base (rowT near 0), smoothly fuller across wide upper bowl
      const weight = 0.35 + 0.95 * Math.pow(rowT, 0.85);
      const avgPerRow = remainingWords / remainingRows;
      const cols =
        rIdx === rows - 1
          ? Math.min(remainingWords, Math.max(4, Math.round(avgPerRow * 1.15)))
          : Math.max(2, Math.min(remainingWords, Math.round(avgPerRow * weight * 1.08)));

      const stagger = (rIdx % 2) * (0.65 / Math.max(2, cols));

      for (let cIdx = 0; cIdx < cols && placed < count; cIdx++) {
        const uRaw = cols === 1 ? 0 : (cIdx / (cols - 1)) * 2 - 1;
        // Keep interior words bounded inside [-0.88, 0.88] so outer silhouette stays smooth
        const u = THREE.MathUtils.clamp(
          uRaw * 0.88 + stagger * 0.45 + (rand() - 0.5) * (0.45 / Math.max(2, cols)),
          -0.9,
          0.9
        );
        const v = THREE.MathUtils.clamp(rowT + (rand() - 0.5) * (0.65 / rows), 0.03, 0.985);

        const ev = evalPetalLocal(u, v, cfg);
        const pu1 = evalPetalLocal(Math.min(1, u + eps), v, cfg).pos;
        const pu0 = evalPetalLocal(Math.max(-1, u - eps), v, cfg).pos;
        const pv1 = evalPetalLocal(u, Math.min(1, v + eps), cfg).pos;
        const pv0 = evalPetalLocal(u, Math.max(0, v - eps), cfg).pos;

        const tU = pu1.sub(pu0);
        const tV = pv1.sub(pv0);
        if (tV.y < 0) tV.negate();
        frameToQuat(tU, tV, tmpQuat);

        tiltQ.setFromAxisAngle(new THREE.Vector3(0, 0, 1), (rand() - 0.5) * 0.14);
        tmpQuat.multiply(tiltQ);

        const p = ev.pos.clone().applyQuaternion(rotY).add(baseOffset);
        tmpQuat.premultiply(rotY);

        // Subtle luminous rim along upper and side margins so individual petals read softly
        const topRim = Math.pow(THREE.MathUtils.clamp((v - 0.74) / 0.26, 0, 1), 1.35) * 0.68;
        const sideRim = Math.pow(THREE.MathUtils.clamp((Math.abs(u) - 0.74) / 0.26, 0, 1), 1.55) * 0.44;
        const rimGlow = Math.min(0.85, topRim + sideRim * 0.65);

        const baseColor = new THREE.Color().copy(palette.inner).lerp(palette.mid, Math.pow(v, 0.70));
        baseColor.lerp(palette.rim, rimGlow);

        // Deeper fold shadow near inner overlap base -> brighter arched petal face
        const creviceShade = 0.56 + 0.48 * Math.pow(v, 0.60);
        baseColor.multiplyScalar(creviceShade * (0.94 + rand() * 0.12));

        const langId = langOrder[cursor];
        const wordAspect = uvMeta[langId].aspect;
        const maxFitH = (ev.halfW * 0.56) / Math.max(1.5, wordAspect * 0.48);
        const edgeShrink = 1.0 - 0.24 * Math.pow(Math.abs(u), 2.2);
        const worldH = Math.min(
          cfg.wordSize * edgeShrink * (0.86 + 0.2 * v + (rand() - 0.5) * 0.08),
          Math.max(0.024, maxFitH)
        );
        const delay = THREE.MathUtils.clamp(delayBase + v * delaySpan + rand() * 0.05, 0, 1);

        pushInstance(p, tmpQuat, baseColor, worldH, phaseId, delay, THREE.MathUtils.clamp(rimGlow, 0, 1));
        placed++;
      }
    }
  }

  // 10 inner upright spiral bud petals — fuller puffed center dome, lightly thinned word overlap
  for (let i = 0; i < 10; i++) {
    const frac = i / 9;
    const cfg = {
      yaw: i * goldenAngle + 0.25,
      baseRadius: 0.1 + frac * 0.24,
      baseY: 0.30 - frac * 0.04,
      width: 0.48 + frac * 0.36,
      height: 1.14 + frac * 0.46,
      cupDepth: 0.34 + frac * 0.10,
      flareAngle: 0.14 + frac * 0.34,
      curlOut: 0.12 + frac * 0.24,
      waveAmp: 0.03 + frac * 0.025,
      waveFreq: 4.2,
      phaseOffset: i * 1.1,
      asymmetry: (rand() - 0.5) * 0.55,
      wordSize: 0.046 + frac * 0.006,
    };
    populatePetal(cfg, 180, PHASE_BUD, 0.15 + frac * 0.55, 0.28, {
      inner: new THREE.Color('#7c1e3e'),
      mid: new THREE.Color('#d46088'),
      rim: new THREE.Color('#f7bfd3'),
    });
  }

  // ---------------------------------------------------------------------------
  // 2. STEM PHASE: Stalk (1,200) + Calyx/Sepals (480) + 3 Leaves (1,520)
  // ---------------------------------------------------------------------------
  const stemCount = 1200;
  for (let i = 0; i < stemCount; i++) {
    const t = i / (stemCount - 1);
    const c = stemCenterAt(t);
    const cNext = stemCenterAt(Math.min(1, t + 0.01));
    const cPrev = stemCenterAt(Math.max(0, t - 0.01));
    const stemDir = cNext.sub(cPrev).normalize();

    const refUp = new THREE.Vector3(0, 0, 1);
    const binorm = new THREE.Vector3().crossVectors(stemDir, refUp).normalize();
    const norm = new THREE.Vector3().crossVectors(binorm, stemDir).normalize();

    const theta = i * 1.18 + rand() * 0.25;
    const radius = THREE.MathUtils.lerp(0.125, 0.088, t) * (0.94 + rand() * 0.12);
    const radialVec = new THREE.Vector3()
      .addScaledVector(norm, Math.cos(theta))
      .addScaledVector(binorm, Math.sin(theta));
    const pos = c.clone().addScaledVector(radialVec, radius);

    const circTangent = new THREE.Vector3().crossVectors(radialVec, stemDir).normalize();
    const tU = new THREE.Vector3().addScaledVector(circTangent, 0.52).addScaledVector(stemDir, -0.85).normalize();
    const tV = new THREE.Vector3().crossVectors(radialVec, tU).normalize();
    frameToQuat(tU, tV, tmpQuat);

    const litSide = Math.max(0, radialVec.x * 0.5 + radialVec.z * 0.6 + 0.38);
    tmpColor.setHSL(0.39 + (rand() - 0.5) * 0.03, 0.62, 0.2 + litSide * 0.24 + (1.0 - t) * 0.07);

    pushInstance(pos, tmpQuat, tmpColor, 0.035 + rand() * 0.007, PHASE_STEM, t * 0.55, litSide * 0.55);
  }

  for (let s = 0; s < 6; s++) {
    const yaw = (s / 6) * Math.PI * 2 + 0.25 + (rand() - 0.5) * 0.15;
    const rotS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    for (let i = 0; i < 80; i++) {
      const v = Math.pow(i / 79, 0.85);
      const u = (rand() - 0.5) * 1.75;
      const halfW = 0.24 * (1.0 - v * 0.85) * Math.sin(Math.max(0.08, v) * Math.PI * 0.8);
      const radial = 0.14 + v * 1.12;
      const dropY = 0.1 - Math.pow(v, 1.3) * 0.34 + Math.sin(v * Math.PI) * 0.08;

      const p = new THREE.Vector3(u * halfW, dropY, radial).applyQuaternion(rotS);
      const tU = new THREE.Vector3(1, 0, 0).applyQuaternion(rotS);
      const tV = new THREE.Vector3(0, -0.3 * v + 0.12, 1).normalize().applyQuaternion(rotS);
      frameToQuat(tU, tV, tmpQuat);

      const rim = Math.abs(u) * 0.6 + v * 0.4;
      tmpColor.setHSL(0.38 + (rand() - 0.5) * 0.03, 0.58, 0.24 + rim * 0.25);
      pushInstance(p, tmpQuat, tmpColor, 0.042 + rand() * 0.006, PHASE_STEM, 0.15 + v * 0.45, rim * 0.65);
    }
  }

  function populateLeaf(opts, count, delayOffset) {
    const anchor = stemCenterAt(opts.stemT);
    const leafRot = new THREE.Euler(opts.pitch, opts.yaw, opts.roll, 'YXZ');
    const qLeaf = new THREE.Quaternion().setFromEuler(leafRot);

    const evalLeaf = (lu, lv) => {
      const widthEnv =
        opts.shape === 'cupped'
          ? Math.sin(Math.pow(lv, 0.65) * Math.PI * 0.94)
          : Math.sin(Math.pow(lv, 0.55) * Math.PI * 0.96) * (1.0 - 0.22 * lv);
      const halfW = opts.width * widthEnv;
      const x = lu * halfW;
      const z = lv * opts.length;
      const fold = opts.foldDepth * Math.abs(lu) * (1.0 - lv * 0.35);
      const cup = opts.cupDepth * (1.0 - lu * lu) * Math.sin(lv * Math.PI);
      const arch = Math.sin(lv * Math.PI * 0.85) * opts.arch - Math.pow(lv, 1.8) * opts.droop;
      return { pos: new THREE.Vector3(x, arch + fold - cup, z), halfW };
    };

    const rows = Math.max(16, Math.round(opts.length / (opts.wordSize * 0.78)));
    let placed = 0;

    for (let r = 0; r < rows && placed < count; r++) {
      const v = (r + 0.4) / rows;
      const remR = rows - r;
      const remW = count - placed;
      const cols =
        r === rows - 1
          ? remW
          : Math.max(3, Math.min(remW, Math.round((remW / remR) * (0.65 + 0.65 * Math.sin(v * Math.PI)))));
      const stagger = (r % 2) * (0.5 / Math.max(2, cols));

      for (let c = 0; c < cols && placed < count; c++) {
        const uRaw = cols === 1 ? 0 : (c / (cols - 1)) * 2 - 1;
        const u = THREE.MathUtils.clamp(uRaw * 0.84 + stagger * 0.45 + (rand() - 0.5) * (0.35 / cols), -0.9, 0.9);

        const ev = evalLeaf(u, v);
        const tU = evalLeaf(Math.min(1, u + 0.03), v).pos.sub(evalLeaf(Math.max(-1, u - 0.03), v).pos).applyQuaternion(qLeaf);
        const tV = evalLeaf(u, Math.min(1, v + 0.03)).pos.sub(evalLeaf(u, Math.max(0, v - 0.03)).pos).applyQuaternion(qLeaf);

        const veinSign = u >= 0 ? 1 : -1;
        const diagU = tU.clone().normalize().multiplyScalar(0.8).addScaledVector(tV.clone().normalize(), 0.6 * veinSign);
        frameToQuat(diagU, tV, tmpQuat);

        const p = ev.pos.clone().applyQuaternion(qLeaf).add(anchor);
        const isEdge = Math.abs(u) > 0.78 || v > 0.88;
        const isVein = Math.abs(u) < 0.09 || Math.abs((Math.abs(u) * 3.5 - v * 4.0) % 1.0) < 0.14;
        const bright = (isEdge ? 0.3 : 0) + (isVein ? 0.15 : 0) + v * 0.12;
        tmpColor.setHSL(0.39 + (rand() - 0.5) * 0.03, 0.64, 0.22 + bright + rand() * 0.08);

        const langId = langOrder[cursor];
        const wordAspect = uvMeta[langId].aspect;
        const maxFitH = (ev.halfW * 0.58) / Math.max(1.5, wordAspect * 0.5);
        const worldH = Math.min(opts.wordSize * (0.86 + rand() * 0.14), Math.max(0.024, maxFitH));

        pushInstance(
          p,
          tmpQuat,
          tmpColor,
          worldH,
          PHASE_STEM,
          delayOffset + v * 0.35,
          isEdge ? 0.92 : isVein ? 0.62 : 0.25
        );
        placed++;
      }
    }
  }

  populateLeaf(
    {
      stemT: 0.24,
      yaw: Math.PI * 0.48,
      pitch: 0.22,
      roll: 0.12,
      width: 0.35,
      length: 1.46,
      foldDepth: 0.12,
      cupDepth: 0.04,
      arch: 0.24,
      droop: 0.82,
      shape: 'slender',
      wordSize: 0.043,
    },
    480,
    0.35
  );

  populateLeaf(
    {
      stemT: 0.45,
      yaw: -Math.PI * 0.16,
      pitch: 0.48,
      roll: -0.14,
      width: 0.66,
      length: 1.18,
      foldDepth: -0.09,
      cupDepth: 0.32,
      arch: 0.14,
      droop: 0.78,
      shape: 'cupped',
      wordSize: 0.046,
    },
    560,
    0.48
  );

  populateLeaf(
    {
      stemT: 0.71,
      yaw: -Math.PI * 0.62,
      pitch: 0.54,
      roll: 0.24,
      width: 0.56,
      length: 1.30,
      foldDepth: 0.22,
      cupDepth: 0.02,
      arch: 0.08,
      droop: 0.80,
      shape: 'folded',
      wordSize: 0.044,
    },
    480,
    0.6
  );

  // ---------------------------------------------------------------------------
  // 3. BLOOM PHASE: 38 sculpted rose petals — puffed center dome, subtle individual petal rims,
  //    and graceful downward-draping outer petals
  // ---------------------------------------------------------------------------
  const whorls = [
    { count: 7, wordsPerPetal: 360, rBase: 0.25, yBase: 0.26, w: 0.84, h: 1.66, cup: 0.42, flare: 0.44, curl: 0.42, wave: 0.044, size: 0.052, delay0: 0.00 },
    { count: 8, wordsPerPetal: 430, rBase: 0.35, yBase: 0.21, w: 1.06, h: 1.86, cup: 0.44, flare: 0.66, curl: 0.60, wave: 0.056, size: 0.055, delay0: 0.16 },
    { count: 8, wordsPerPetal: 480, rBase: 0.44, yBase: 0.14, w: 1.24, h: 1.98, cup: 0.38, flare: 0.86, curl: 0.78, wave: 0.068, size: 0.058, delay0: 0.34 },
    { count: 8, wordsPerPetal: 515, rBase: 0.50, yBase: 0.06, w: 1.38, h: 2.04, cup: 0.30, flare: 1.02, curl: 0.88, wave: 0.078, size: 0.061, delay0: 0.52 },
    { count: 7, wordsPerPetal: 465, rBase: 0.54, yBase: 0.00, w: 1.48, h: 2.10, cup: 0.22, flare: 1.20, curl: 1.04, wave: 0.084, size: 0.063, delay0: 0.68 },
  ];

  let petalIndex = 0;
  for (let wIdx = 0; wIdx < whorls.length; wIdx++) {
    const wh = whorls[wIdx];
    const whorlPalette = {
      inner: new THREE.Color(wIdx < 2 ? '#781f3f' : '#631934'),
      mid: new THREE.Color(wIdx < 2 ? '#de6a92' : wIdx < 4 ? '#cc5880' : '#b2476d'),
      rim: new THREE.Color(wIdx < 2 ? '#fbd0df' : '#f2b1c7'),
    };

    for (let pIdx = 0; pIdx < wh.count; pIdx++) {
      const frac = pIdx / wh.count;
      // Subtle organic phyllotaxis stagger + gentle per-petal height/flare offset for visible separation
      const yaw =
        (pIdx / wh.count) * Math.PI * 2 +
        wIdx * 0.48 +
        (pIdx % 2 === 0 ? 0.08 : -0.06) +
        (rand() - 0.5) * 0.16;
      const layerAlt = pIdx % 2 === 0 ? 1 : -1;

      const cfg = {
        yaw,
        baseRadius: wh.rBase + (rand() - 0.5) * 0.04,
        baseY: wh.yBase + layerAlt * 0.025 + (rand() - 0.5) * 0.025,
        width: wh.w * (0.91 + rand() * 0.16),
        height: wh.h * (0.92 + rand() * 0.15),
        cupDepth: wh.cup * (0.88 + rand() * 0.24),
        flareAngle: wh.flare + layerAlt * 0.065 + (rand() - 0.5) * 0.10,
        curlOut: wh.curl * (0.88 + rand() * 0.24),
        waveAmp: wh.wave * (0.82 + rand() * 0.36),
        waveFreq: 3.4 + (petalIndex % 3) * 0.7,
        phaseOffset: petalIndex * 1.37,
        asymmetry: (rand() - 0.5) * 0.72,
        wordSize: wh.size,
      };

      const wordsForThis =
        cursor + wh.wordsPerPetal > TOTAL_SENTENCES ? TOTAL_SENTENCES - cursor : wh.wordsPerPetal;
      populatePetal(cfg, wordsForThis, PHASE_BLOOM, wh.delay0 + frac * 0.12, 0.2, whorlPalette);
      petalIndex++;
    }
  }

  while (cursor < TOTAL_SENTENCES) {
    const phi = rand() * Math.PI * 2;
    const r = 0.25 + rand() * 1.35;
    const pos = new THREE.Vector3(Math.cos(phi) * r, 0.8 + rand() * 0.65, Math.sin(phi) * r);
    tmpQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), phi);
    tmpColor.set('#de6a92');
    pushInstance(pos, tmpQuat, tmpColor, 0.068, PHASE_BLOOM, 0.8, 0.5);
  }

  return {
    count: TOTAL_SENTENCES,
    positions,
    quats,
    colors,
    scales,
    uvRects,
    meta,
    langOrder,
  };
}

export function generateStarField(count = 220) {
  const rand = mulberry32(99117);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const r = 9.0 + rand() * 20.0;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi) - 1.0;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    sizes[i] = 1.2 + rand() * 2.4;
    phases[i] = rand() * Math.PI * 2;
  }

  return { positions, sizes, phases };
}
