export const wordVertexShader = /* glsl */ `
  attribute vec3 aInstancePos;
  attribute vec4 aInstanceQuat;
  attribute vec3 aInstanceColor;
  attribute vec2 aInstanceScale;
  attribute vec4 aInstanceUvRect;
  attribute vec4 aInstanceMeta;
  attribute float aInstanceIndex;

  uniform float uTime;
  uniform float uBudProgress;
  uniform float uStemProgress;
  uniform float uBloomProgress;
  uniform float uSelectedLang;
  uniform float uFocusedWordIndex;
  uniform float uHoveredIndex;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vReveal;
  varying float vHighlight;

  vec3 rotateQuat(vec3 v, vec4 q) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }

  void main() {
    float phaseId = aInstanceMeta.x;
    float delay = aInstanceMeta.y;
    float langId = aInstanceMeta.z;
    float rimHint = aInstanceMeta.w;

    float phaseProg = uBloomProgress;
    if (phaseId < 0.5) {
      phaseProg = uBudProgress;
    } else if (phaseId < 1.5) {
      phaseProg = uStemProgress;
    }

    float start = delay * 0.72;
    float reveal = smoothstep(start, start + 0.28, phaseProg);
    vReveal = reveal;

    if (reveal <= 0.001) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vUv = vec2(0.0);
      vColor = vec3(0.0);
      vHighlight = 0.0;
      return;
    }

    float wordH = aInstanceScale.x * reveal;
    float wordW = wordH * aInstanceScale.y;

    // Pause gentle breeze sway when zoomed onto a specific language so reading stays steady
    float swayScale = (uFocusedWordIndex >= -0.5) ? 0.0 : 1.0;
    float swayFactor = clamp((aInstancePos.y + 5.2) / 7.5, 0.0, 1.0) * swayScale;
    float swayX = sin(uTime * 0.9 + aInstancePos.y * 0.7 + aInstancePos.z * 0.5) * 0.02 * swayFactor;
    float swayZ = cos(uTime * 0.75 + aInstancePos.x * 0.8) * 0.016 * swayFactor;

    vec3 localPos = vec3(position.x * wordW, position.y * wordH, 0.0);
    vec3 worldOffset = rotateQuat(localPos, aInstanceQuat);
    vec3 worldPos = aInstancePos + worldOffset + vec3(swayX, 0.0, swayZ);

    vec3 worldNormal = normalize(rotateQuat(vec3(0.0, 0.0, 1.0), aInstanceQuat));
    float isFocusedWord = (uFocusedWordIndex >= -0.5 && abs(aInstanceIndex - uFocusedWordIndex) < 0.5) ? 1.0 : 0.0;
    vec4 mvPos = modelViewMatrix * vec4(worldPos, 1.0);
    if (isFocusedWord > 0.5) {
      // Lift focused word slightly toward the camera so neighbor words never clip across its letters
      mvPos.z += 0.055;
    }
    vec3 viewDir = normalize(-mvPos.xyz);
    vec3 viewNormal = normalize(normalMatrix * worldNormal);

    vec3 lightDir = normalize(vec3(0.28, 0.88, 0.42));
    float ndotl = abs(dot(worldNormal, lightDir));
    float fresnel = pow(1.0 - abs(dot(viewNormal, viewDir)), 1.75);

    vec3 col = aInstanceColor * (0.78 + 0.44 * ndotl);
    col += aInstanceColor * (0.28 * rimHint + 0.22 * fresnel);

    float isSelectedLang = (uSelectedLang >= -0.5 && abs(langId - uSelectedLang) < 0.5) ? 1.0 : 0.0;
    float isHovered = (uHoveredIndex >= -0.5 && abs(aInstanceIndex - uHoveredIndex) < 0.5) ? 1.0 : 0.0;

    // Keep the whole flower softly visible in place while highlighting the selected language!
    if (uSelectedLang >= -0.5) {
      if (isFocusedWord > 0.5) {
        col = vec3(1.0, 0.98, 0.99) * 1.38;
      } else if (isSelectedLang > 0.5) {
        col = mix(col, vec3(1.0, 0.93, 0.96), 0.75) * 1.2;
      } else {
        col *= 0.36;
      }
    } else if (isHovered > 0.5) {
      col = vec3(1.0, 0.98, 0.94) * 1.35;
    }

    vHighlight = max(isSelectedLang, max(isFocusedWord, isHovered));
    vColor = col;
    vUv = vec2(
      aInstanceUvRect.x + uv.x * aInstanceUvRect.z,
      aInstanceUvRect.y + uv.y * aInstanceUvRect.w
    );

    gl_Position = projectionMatrix * mvPos;
  }
`;

export const wordFragmentShader = /* glsl */ `
  uniform sampler2D uAtlas;
  uniform float uZoomSharpness;

  varying vec2 vUv;
  varying vec3 vColor;
  varying float vReveal;
  varying float vHighlight;

  void main() {
    float mask = texture2D(uAtlas, vUv).a;
    float cutoff = mix(0.11, 0.22, uZoomSharpness);
    if (mask * vReveal < cutoff) {
      discard;
    }

    float edge = smoothstep(cutoff * 0.85, mix(0.55, 0.62, uZoomSharpness), mask);
    vec3 finalCol = vColor * (0.9 + 0.24 * edge);
    gl_FragColor = vec4(finalCol, clamp(edge * vReveal * 1.05, 0.0, 1.0));
  }
`;

export const starVertexShader = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;

  uniform float uTime;
  uniform float uPixelRatio;

  varying float vAlpha;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float twinkle = 0.45 + 0.55 * sin(uTime * 1.2 + aPhase);
    vAlpha = twinkle * 0.72;
    gl_PointSize = aSize * uPixelRatio * (18.0 / max(1.0, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

export const starFragmentShader = /* glsl */ `
  varying float vAlpha;

  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    float d = length(c);
    if (d > 0.5) discard;
    float glow = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(vec3(0.86, 0.88, 0.94), glow * vAlpha);
  }
`;
