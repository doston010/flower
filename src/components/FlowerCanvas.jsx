import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createTextAtlas } from '../three/textAtlas';
import {
  generateFlowerCoordinates,
  generateStarField,
  TOTAL_SENTENCES,
} from '../three/petalCoordinates';
import {
  wordVertexShader,
  wordFragmentShader,
  starVertexShader,
  starFragmentShader,
} from '../three/wordShaders';

const ELEVATION_30_RAD = Math.PI / 6;

export function getPhaseCamera(phase, aspect = 1.6) {
  const safeAspect = Math.max(0.42, aspect || 1.6);
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(21)); // fov = 42deg -> half = 21deg

  if (phase === 'bud') {
    const scale = safeAspect < 0.95 ? Math.min(1.55, 0.98 / safeAspect) : 1.0;
    const target = new THREE.Vector3(0, 0.72, 0);
    const offset = new THREE.Vector3(0.15, 2.13, 2.35).multiplyScalar(scale);
    return { pos: target.clone().add(offset), target };
  }
  if (phase === 'stem') {
    const scale = safeAspect < 0.85 ? Math.min(1.45, 0.88 / safeAspect) : 1.0;
    const target = new THREE.Vector3(0.05, -1.65, 0);
    const offset = new THREE.Vector3(1.1, 0.4, 4.7).multiplyScalar(scale);
    return { pos: target.clone().add(offset), target };
  }
  if (phase === 'bloom') {
    const scale = safeAspect < 1.0 ? Math.min(1.65, 1.02 / safeAspect) : 1.0;
    const target = new THREE.Vector3(0, 0.85, 0);
    const offset = new THREE.Vector3(0.12, 2.10, 4.35).multiplyScalar(scale);
    return { pos: target.clone().add(offset), target };
  }

  // Default / full overview ('quote' & initial entry): 30° downward look, responsive for mobile screens
  const target = new THREE.Vector3(0, -1.05, 0);
  const minHorizontalDist = 2.95 / (tanHalfFov * safeAspect);
  const dist = THREE.MathUtils.clamp(Math.max(11.2, minHorizontalDist), 11.2, 18.8);
  const pos = new THREE.Vector3(
    0,
    target.y + dist * Math.sin(ELEVATION_30_RAD),
    target.z + dist * Math.cos(ELEVATION_30_RAD)
  );
  return { pos, target };
}

export default function FlowerCanvas({
  languages,
  phaseProgress,
  selectedLangId,
  focusTrigger,
  autoRotate,
  onHoverWord,
  onSelectWord,
}) {
  const containerRef = useRef(null);
  const stateRef = useRef({
    phaseProgress,
    selectedLangId,
    focusedWordIndex: -1,
    autoRotate,
    onHoverWord,
    onSelectWord,
  });

  stateRef.current.phaseProgress = phaseProgress;
  stateRef.current.selectedLangId = selectedLangId;
  stateRef.current.autoRotate = autoRotate;
  stateRef.current.onHoverWord = onHoverWord;
  stateRef.current.onSelectWord = onSelectWord;

  if (selectedLangId === null || selectedLangId === undefined) {
    stateRef.current.focusedWordIndex = -1;
  }

  const cameraAnimRef = useRef(null);
  const flowerDataRef = useRef(null);
  const controlsRef = useRef(null);
  const cameraRef = useRef(null);
  const wordMatRef = useRef(null);
  const starPointsRef = useRef(null);

  // Smooth camera transition for phase presets or perpendicular top-down word focus
  useEffect(() => {
    if (!focusTrigger || !cameraRef.current || !controlsRef.current) return;

    if (focusTrigger.type === 'phase') {
      stateRef.current.focusedWordIndex = -1;
      if (wordMatRef.current) wordMatRef.current.uniforms.uFocusedWordIndex.value = -1;

      const preset = getPhaseCamera(focusTrigger.phase, cameraRef.current.aspect);
      cameraAnimRef.current = {
        startPos: cameraRef.current.position.clone(),
        endPos: preset.pos.clone(),
        startTarget: controlsRef.current.target.clone(),
        endTarget: preset.target.clone(),
        startUp: cameraRef.current.up.clone(),
        endUp: new THREE.Vector3(0, 1, 0),
        t: 0,
        duration: 1.0,
      };
    } else if (focusTrigger.type === 'language' && flowerDataRef.current) {
      const data = flowerDataRef.current;
      const langId = focusTrigger.langId;

      let bestIdx = -1;
      // Pick an upright petal instance whose front (+Z) face points upward/outward
      let bestScore = -Infinity;
      const q = new THREE.Quaternion();
      const localZ = new THREE.Vector3();
      const localY = new THREE.Vector3();

      for (let i = Math.floor(TOTAL_SENTENCES * 0.45); i < TOTAL_SENTENCES; i++) {
        if (data.langOrder[i] !== langId) continue;
        const py = data.positions[i * 3 + 1];
        if (py < 0.4) continue;

        q.set(
          data.quats[i * 4],
          data.quats[i * 4 + 1],
          data.quats[i * 4 + 2],
          data.quats[i * 4 + 3]
        );
        localZ.set(0, 0, 1).applyQuaternion(q);
        localY.set(0, 1, 0).applyQuaternion(q);

        if (localZ.y < 0.25) continue;
        const score = localZ.y * 2.5 + localY.y * 1.2 + py * 0.35;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        stateRef.current.focusedWordIndex = bestIdx;
        if (wordMatRef.current) {
          wordMatRef.current.uniforms.uFocusedWordIndex.value = bestIdx;
          wordMatRef.current.uniforms.uHoveredIndex.value = -1;
        }

        const px = data.positions[bestIdx * 3];
        const py = data.positions[bestIdx * 3 + 1];
        const pz = data.positions[bestIdx * 3 + 2];
        const targetPt = new THREE.Vector3(px, py, pz);

        const qFocus = new THREE.Quaternion(
          data.quats[bestIdx * 4],
          data.quats[bestIdx * 4 + 1],
          data.quats[bestIdx * 4 + 2],
          data.quats[bestIdx * 4 + 3]
        );

        const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(qFocus).normalize();
        const wordUp = new THREE.Vector3(0, 1, 0).applyQuaternion(qFocus).normalize();

        const wordH = data.scales[bestIdx * 2];
        const aspect = data.scales[bestIdx * 2 + 1];
        const wordW = wordH * aspect;
        // Zoom close enough to read effortlessly while keeping the petal & flower visible in context
        const dist = THREE.MathUtils.clamp(Math.max(wordW * 1.5, 0.62), 0.62, 1.05);

        const camGoal = targetPt.clone().addScaledVector(normal, dist);

        cameraAnimRef.current = {
          startPos: cameraRef.current.position.clone(),
          endPos: camGoal,
          startTarget: controlsRef.current.target.clone(),
          endTarget: targetPt,
          startUp: cameraRef.current.up.clone(),
          endUp: wordUp,
          t: 0,
          duration: 1.05,
        };
      }
    }
  }, [focusTrigger]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#030305');

    const initialCam = getPhaseCamera('quote', width / height);
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.02, 80);
    camera.position.copy(initialCam.pos);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(initialCam.target);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.rotateSpeed = 0.78;
    controls.zoomSpeed = 1.18;
    controls.panSpeed = 0.75;
    controls.minDistance = 0.18;
    controls.maxDistance = 26.0;
    controls.update();
    controlsRef.current = controls;

    const cancelCameraAnim = () => {
      cameraAnimRef.current = null;
    };
    controls.addEventListener('start', cancelCameraAnim);

    const maxTex = renderer.capabilities.maxTextureSize || 4096;
    const { texture: atlasTex, uvMeta } = createTextAtlas(languages, maxTex);
    atlasTex.anisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());

    const data = generateFlowerCoordinates(languages, uvMeta);
    flowerDataRef.current = data;

    const baseQuad = new THREE.PlaneGeometry(1, 1);
    const instGeom = new THREE.InstancedBufferGeometry();
    instGeom.index = baseQuad.index;
    instGeom.attributes.position = baseQuad.attributes.position;
    instGeom.attributes.uv = baseQuad.attributes.uv;
    instGeom.instanceCount = data.count;

    const idxArr = new Float32Array(data.count);
    for (let i = 0; i < data.count; i++) idxArr[i] = i;

    instGeom.setAttribute('aInstancePos', new THREE.InstancedBufferAttribute(data.positions, 3));
    instGeom.setAttribute('aInstanceQuat', new THREE.InstancedBufferAttribute(data.quats, 4));
    instGeom.setAttribute('aInstanceColor', new THREE.InstancedBufferAttribute(data.colors, 3));
    instGeom.setAttribute('aInstanceScale', new THREE.InstancedBufferAttribute(data.scales, 2));
    instGeom.setAttribute('aInstanceUvRect', new THREE.InstancedBufferAttribute(data.uvRects, 4));
    instGeom.setAttribute('aInstanceMeta', new THREE.InstancedBufferAttribute(data.meta, 4));
    instGeom.setAttribute('aInstanceIndex', new THREE.InstancedBufferAttribute(idxArr, 1));
    instGeom.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -1.0, 0), 8);

    const wordMat = new THREE.ShaderMaterial({
      vertexShader: wordVertexShader,
      fragmentShader: wordFragmentShader,
      uniforms: {
        uAtlas: { value: atlasTex },
        uTime: { value: 0 },
        uBudProgress: { value: 1 },
        uStemProgress: { value: 1 },
        uBloomProgress: { value: 1 },
        uSelectedLang: { value: -1 },
        uFocusedWordIndex: { value: -1 },
        uHoveredIndex: { value: -1 },
        uZoomSharpness: { value: 0 },
      },
      side: THREE.DoubleSide,
      transparent: false,
      depthTest: true,
      depthWrite: true,
      alphaToCoverage: true,
    });
    wordMatRef.current = wordMat;

    const flowerMesh = new THREE.Mesh(instGeom, wordMat);
    flowerMesh.frustumCulled = false;
    scene.add(flowerMesh);

    const stars = generateStarField(220);
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(stars.positions, 3));
    starGeom.setAttribute('aSize', new THREE.BufferAttribute(stars.sizes, 1));
    starGeom.setAttribute('aPhase', new THREE.BufferAttribute(stars.phases, 1));

    const starMat = new THREE.ShaderMaterial({
      vertexShader: starVertexShader,
      fragmentShader: starFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const starPoints = new THREE.Points(starGeom, starMat);
    starPointsRef.current = starPoints;
    scene.add(starPoints);

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const tmpPos = new THREE.Vector3();
    const closestPt = new THREE.Vector3();
    let lastPickTime = 0;

    function pickNearestWord(clientX, clientY) {
      if (stateRef.current.focusedWordIndex >= 0) return -1;

      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointer, camera);
      const ray = raycaster.ray;
      const distToTarget = camera.position.distanceTo(controls.target);
      const maxPerpDist = THREE.MathUtils.clamp(distToTarget * 0.028, 0.025, 0.16);
      const maxPerpSq = maxPerpDist * maxPerpDist;

      const prog = stateRef.current.phaseProgress;
      let bestIdx = -1;
      let bestScore = Infinity;

      for (let i = 0; i < data.count; i++) {
        const phaseId = data.meta[i * 4];
        const pVal = phaseId < 0.5 ? prog.bud : phaseId < 1.5 ? prog.stem : prog.bloom;
        if (pVal < data.meta[i * 4 + 1] * 0.72 + 0.06) continue;

        const i3 = i * 3;
        tmpPos.set(data.positions[i3], data.positions[i3 + 1], data.positions[i3 + 2]);
        const along = tmpPos.clone().sub(ray.origin).dot(ray.direction);
        if (along <= 0.05) continue;

        ray.closestPointToPoint(tmpPos, closestPt);
        const dSq = closestPt.distanceToSquared(tmpPos);
        if (dSq < maxPerpSq) {
          const score = dSq * 14.0 + along * 0.0025;
          if (score < bestScore) {
            bestScore = score;
            bestIdx = i;
          }
        }
      }
      return bestIdx;
    }

    const handlePointerMove = (e) => {
      if (e.buttons !== 0) {
        renderer.domElement.style.cursor = 'grabbing';
        wordMat.uniforms.uHoveredIndex.value = -1;
        if (stateRef.current.onHoverWord) stateRef.current.onHoverWord(null);
        return;
      }

      const now = performance.now();
      if (now - lastPickTime < 35) return;
      lastPickTime = now;

      const idx = pickNearestWord(e.clientX, e.clientY);
      wordMat.uniforms.uHoveredIndex.value = idx;
      renderer.domElement.style.cursor = 'grab';

      if (stateRef.current.onHoverWord) {
        if (idx >= 0) {
          const langId = data.langOrder[idx];
          stateRef.current.onHoverWord({
            index: idx,
            lang: languages[langId],
            x: e.clientX,
            y: e.clientY,
          });
        } else {
          stateRef.current.onHoverWord(null);
        }
      }
    };

    const handlePointerDown = () => {
      renderer.domElement.style.cursor = 'grabbing';
    };

    const handlePointerUp = () => {
      renderer.domElement.style.cursor = 'grab';
    };

    const handlePointerLeave = () => {
      wordMat.uniforms.uHoveredIndex.value = -1;
      if (stateRef.current.onHoverWord) stateRef.current.onHoverWord(null);
    };

    renderer.domElement.style.cursor = 'grab';
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      const { phaseProgress: pp, selectedLangId: selLang, focusedWordIndex: focIdx, autoRotate: ar } =
        stateRef.current;

      wordMat.uniforms.uTime.value = elapsed;
      wordMat.uniforms.uBudProgress.value = pp.bud;
      wordMat.uniforms.uStemProgress.value = pp.stem;
      wordMat.uniforms.uBloomProgress.value = pp.bloom;
      wordMat.uniforms.uSelectedLang.value = selLang !== null && selLang !== undefined ? selLang : -1;
      wordMat.uniforms.uFocusedWordIndex.value = focIdx;

      const camDist = camera.position.distanceTo(controls.target);
      wordMat.uniforms.uZoomSharpness.value = THREE.MathUtils.clamp(1.0 - (camDist - 0.8) / 5.5, 0, 1);

      starMat.uniforms.uTime.value = elapsed;

      if (cameraAnimRef.current) {
        const anim = cameraAnimRef.current;
        anim.t = Math.min(1, anim.t + dt / anim.duration);
        const ease = 1 - Math.pow(1 - anim.t, 3);
        camera.position.lerpVectors(anim.startPos, anim.endPos, ease);
        controls.target.lerpVectors(anim.startTarget, anim.endTarget, ease);
        if (anim.endUp) {
          camera.up.lerpVectors(anim.startUp, anim.endUp, ease).normalize();
        }
        if (anim.t >= 1) cameraAnimRef.current = null;
      }

      controls.autoRotate = Boolean(ar) && !cameraAnimRef.current && focIdx < 0;
      controls.autoRotateSpeed = 0.55;
      controls.update();

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', cancelCameraAnim);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      controls.dispose();
      baseQuad.dispose();
      instGeom.dispose();
      wordMat.dispose();
      atlasTex.dispose();
      starGeom.dispose();
      starMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [languages]);

  return <div ref={containerRef} className="flower-canvas-container" />;
}
