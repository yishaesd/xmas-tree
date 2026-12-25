import { THEMES } from './themes.js';
import { createDefaultOrbCanvases, loadNaiwaPhotos } from './orbTextures.js';

const PARTICLE_COUNTS = {
  stars: 480,
  volumetricFoliage: 2600,
  foliageSparkle: 9500,
  garland: 1800,
  groundRing: 260,
  crownStar: 650,
  snow: 520,
  dynamic: 900,
  ornaments: 220,
};

const ORB_COUNT = 5;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(out, target, t) {
  out[0] += (target[0] - out[0]) * t;
  out[1] += (target[1] - out[1]) * t;
  out[2] += (target[2] - out[2]) * t;
}

function createPerspective(fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

function createViewMatrix(yaw, pitch, dist) {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);

  const tx = 0;
  const ty = 0.08;
  const tz = 0;

  const ex = dist * cp * sy;
  const ey = dist * sp + ty;
  const ez = dist * cp * cy;

  let fx = tx - ex;
  let fy = ty - ey;
  let fz = tz - ez;
  const fl = Math.hypot(fx, fy, fz) || 1;
  fx /= fl;
  fy /= fl;
  fz /= fl;

  let sx = -fz;
  const sy2 = 0;
  let sz = fx;
  const sl = Math.hypot(sx, sz) || 1;
  sx /= sl;
  sz /= sl;

  const ux = sy2 * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy2 * fx;

  return new Float32Array([
    sx, ux, -fx, 0,
    sy2, uy, -fy, 0,
    sz, uz, -fz, 0,
    -(sx * ex + sy2 * ey + sz * ez),
    -(ux * ex + uy * ey + uz * ez),
    (fx * ex + fy * ey + fz * ez),
    1,
  ]);
}

function multiplyMat4(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`Program link error: ${info}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return program;
}

const ORNAMENT_VS = `
  precision mediump float;
  attribute vec3 aPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aKind;
  uniform mat4 uViewProj;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  varying vec3 vColor;
  varying float vKind;

  void main() {
    vec4 clip = uViewProj * vec4(aPos, 1.0);
    gl_Position = clip;
    float perspectiveSize = aSize * uPixelRatio * (5.8 / max(1.2, clip.w));
    gl_PointSize = clamp(perspectiveSize, 2.0, uMaxPointSize);
    vColor = aColor;
    vKind = aKind;
  }
`;

const ORNAMENT_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vKind;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;

    float z = sqrt(max(0.0, 1.0 - r2));
    vec3 N = normalize(vec3(p.x, -p.y, z));
    vec3 L = normalize(vec3(-0.45, 0.65, 0.72));
    vec3 V = vec3(0.0, 0.0, 1.0);
    vec3 H = normalize(L + V);

    float diff = max(dot(N, L), 0.0);
    float spec = pow(max(dot(N, H), 0.0), vKind > 0.5 ? 24.0 : 48.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);

    vec3 ambient = vColor * 0.36;
    vec3 diffuse = vColor * diff * 0.85;
    vec3 specular = vec3(1.0, 0.96, 0.88) * spec * 0.9;
    vec3 rim = vec3(1.0, 0.88, 0.58) * fresnel * 0.4;

    float edgeAlpha = 1.0 - smoothstep(0.86, 1.0, sqrt(r2));
    gl_FragColor = vec4(ambient + diffuse + specular + rim, edgeAlpha);
  }
`;

const PARTICLE_VS = `
  precision mediump float;
  attribute vec3 aPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aKind; // 0: sparkle, 1: crown star, 2: snow/stars, 3: trail/fw, 4: soft volumetric
  uniform mat4 uViewProj;
  uniform float uPixelRatio;
  uniform float uMaxPointSize;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  void main() {
    vec4 clip = uViewProj * vec4(aPos, 1.0);
    gl_Position = clip;
    float pSize = aSize * uPixelRatio * (5.8 / max(1.1, clip.w));
    gl_PointSize = clamp(pSize, 1.4, uMaxPointSize);
    vColor = aColor;
    vAlpha = aAlpha;
    vKind = aKind;
  }
`;

const PARTICLE_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vKind;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    // 柔和体积光斑 (树身暖色背光 + 树顶大光晕)
    if (vKind > 3.5) {
      float soft = exp(-r * r * 2.6) * (1.0 - smoothstep(0.65, 1.0, r));
      gl_FragColor = vec4(vColor * soft * vAlpha, 1.0);
      return;
    }

    float hotCore = exp(-r * r * 8.5);
    float glow = exp(-r * r * 3.8) * 0.72 + pow(max(0.0, 1.0 - r), 2.4) * 0.34;

    // 树顶星星附加 4 向十字衍射星芒
    if (vKind > 0.5 && vKind < 1.5) {
      float crossFlare = exp(-abs(p.x) * 9.5) * exp(-abs(p.y) * 2.1)
                       + exp(-abs(p.y) * 9.5) * exp(-abs(p.x) * 2.1);
      glow += crossFlare * 0.52;
    }

    vec3 col = (vColor * glow + vec3(1.0, 0.98, 0.90) * hotCore * 0.45) * vAlpha;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const ORB_VS = `
  precision mediump float;
  attribute vec2 aCorner;
  uniform mat4 uViewProj;
  uniform vec3 uCenter;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uRadius;
  varying vec2 vUv;
  varying vec2 vLocal;

  void main() {
    vec3 worldPos = uCenter + (uRight * aCorner.x + uUp * aCorner.y) * uRadius;
    gl_Position = uViewProj * vec4(worldPos, 1.0);
    vLocal = aCorner;
    vUv = vec2(aCorner.x * 0.5 + 0.5, 0.5 - aCorner.y * 0.5);
  }
`;

const ORB_FS = `
  precision mediump float;
  uniform sampler2D uTex;
  uniform vec3 uRimColor;
  uniform float uHighlight;
  uniform float uOpacity;
  uniform float uInnerOpacity;
  varying vec2 vUv;
  varying vec2 vLocal;

  void main() {
    float r = length(vLocal);
    if (r > 1.0) discard;

    float innerEdge = 0.88;
    float normR = clamp(r / innerEdge, 0.0, 1.0);
    float bulge = 1.0 - 0.14 * (1.0 - normR * normR);
    vec2 sphereUv = vec2(0.5) + (vUv - vec2(0.5)) * bulge;
    vec4 texCol = texture2D(uTex, clamp(sphereUv, 0.02, 0.98));

    // 水晶球左上角精致弧形反光
    vec2 specPos = vLocal - vec2(-0.36, 0.38);
    float glassSpec = exp(-dot(specPos, specPos) * 26.0) * 0.42;
    float innerShade = 1.0 - smoothstep(0.45, innerEdge, r) * 0.25;
    vec3 insideCol = texCol.rgb * innerShade + vec3(1.0, 0.97, 0.90) * glassSpec;

    float insideMask = 1.0 - smoothstep(innerEdge - 0.025, innerEdge + 0.01, r);

    // 锐利闪耀的香槟金环边界 + 柔和外光晕
    float rimDist = abs(r - innerEdge);
    float rimCore = exp(-rimDist * rimDist * 1500.0);
    float outerBloom = exp(-max(0.0, r - innerEdge) * 18.0) * (1.0 - smoothstep(0.90, 1.0, r));
    vec3 rimGlow = mix(uRimColor, vec3(1.0, 0.98, 0.90), rimCore * 0.72)
                 * (rimCore * 1.45 + outerBloom * (0.52 + uHighlight * 0.45));

    float bodyAlpha = insideMask * uInnerOpacity;
    float rimAlpha = clamp(rimCore + outerBloom * 0.72, 0.0, 1.0);
    vec3 finalCol = insideCol * bodyAlpha + rimGlow;
    float alpha = clamp(bodyAlpha + rimAlpha, 0.0, 1.0) * uOpacity;
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

export class TreeEngine {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.fallback2d = null;
    this.running = false;
    this.rafId = null;
    this.time = 0;
    this.lastTime = performance.now();

    this.gestureState = 'fist';
    this.themeIndex = 0;
    this.focusedOrbIndex = 0;
    this.hasCustomPhotos = false;

    const t0 = THEMES[0];
    this.colors = {
      foliagePrimary: [...t0.foliagePrimary],
      foliageSecondary: [...t0.foliageSecondary],
      foliageTip: [...t0.foliageTip],
      garland: [...t0.garland],
      ornamentColors: t0.ornamentColors.map((c) => [...c]),
      starColor: [...t0.starColor],
      orbRimColor: [...t0.orbRimColor],
      snowColor: [...t0.snowColor],
      wandColor: [...t0.wandColor],
    };

    this.yaw = 0.0;
    this.targetYaw = 0.0;
    this.pitch = 0.06;
    this.targetPitch = 0.06;
    this.zoom = 1.0;
    this.targetZoom = 1.0;
    this.autoSpinSpeed = 0.24;

    this.handControl = {
      active: false,
      x: 0.5,
      y: 0.5,
      pinchRatio: 1.0,
      twoHandDistance: null,
      pointerX: 0.5,
      pointerY: 0.5,
    };

    this.dynamicWriteIdx = 0;
    this.snowSwirlBoost = 0;
    this.wandPhase = 0;

    this._initData();
    this._initWebGL();
    this.resize();
  }

  _initData() {
    // 1. 静态星空
    this.starData = [];
    for (let i = 0; i < PARTICLE_COUNTS.stars; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = 9.0 + Math.random() * 8.5;
      this.starData.push({
        x: r * Math.sin(phi) * Math.cos(theta),
        y: r * Math.cos(phi) * 0.72 + 0.3,
        z: r * Math.sin(phi) * Math.sin(theta),
        size: 1.8 + Math.random() * 2.8,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 2.2,
        warm: Math.random() < 0.7,
      });
    }

    // 2. 可变形主粒子系统
    this.morphParticles = [];
    this._buildVolumetricFoliage();
    this._buildSparkleFoliage();
    this._buildGarlandTargets();
    this._buildGroundRing();
    this._buildCrownStarTargets();

    // 3. 实体球饰 (Pass 1)
    this.ornaments = [];
    this._buildOrnamentTargets();

    // 4. 3D 雪花
    this.snowflakes = [];
    for (let i = 0; i < PARTICLE_COUNTS.snow; i++) {
      this.snowflakes.push({
        x: (Math.random() - 0.5) * 12,
        y: (Math.random() - 0.5) * 8.5,
        z: (Math.random() - 0.5) * 9.5,
        speed: 0.3 + Math.random() * 0.5,
        swayAmp: 0.14 + Math.random() * 0.32,
        phase: Math.random() * Math.PI * 2,
        size: 2.2 + Math.random() * 3.2,
      });
    }

    // 5. 动态魔法星轨与礼花池
    this.dynamicPool = [];
    for (let i = 0; i < PARTICLE_COUNTS.dynamic; i++) {
      this.dynamicPool.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        size: 4,
        color: [1, 0.88, 0.5],
        gravity: 0,
      });
    }

    // 6. 5 个精致小巧的悬浮金边玻璃记忆球 (参考图比例：左上 3 颗小簇 + 右侧 1 颗 + 远景 1 颗)
    this.orbs = [];
    const baseAngles = [-2.35, -2.55, -2.18, 0.32, 1.95];
    const baseHeights = [0.68, 0.44, 0.32, 0.14, 0.92];
    const baseRadii = [2.22, 2.38, 2.12, 2.24, 2.35];
    const baseScales = [0.135, 0.115, 0.105, 0.175, 0.115];

    for (let i = 0; i < ORB_COUNT; i++) {
      const a = baseAngles[i];
      const r = baseRadii[i];
      this.orbs.push({
        index: i,
        baseAngle: a,
        baseRadius: r,
        baseHeight: baseHeights[i],
        baseScale: baseScales[i],
        bobPhase: i * 1.15,
        x: Math.cos(a) * r,
        y: baseHeights[i],
        z: Math.sin(a) * r,
        scale: baseScales[i],
        opacity: 1.0,
        highlight: 0.0,
      });
    }
  }

  _sampleNebulaPoint(idx, total, scale = 1.0) {
    const arm = idx % 3;
    const frac = idx / total;
    const radius = (0.7 + Math.pow(frac, 0.62) * 4.5) * scale;
    const angle = arm * ((Math.PI * 2) / 3) + radius * 1.15 + (Math.random() - 0.5) * 0.75;
    const spreadY = (Math.random() - 0.5) * (1.85 - radius * 0.16);
    return [Math.cos(angle) * radius, spreadY, Math.sin(angle) * radius];
  }

  _initialBloomPos(tx, ty, tz) {
    // 初始接近圣诞树轮廓，仅略带柔美旋入偏移，开屏即饱满可辨
    const ang = 0.32;
    const ca = Math.cos(ang);
    const sa = Math.sin(ang);
    return [
      (tx * ca - tz * sa) * 1.08,
      ty * 1.04,
      (tx * sa + tz * ca) * 1.08,
    ];
  }

  _sampleTreeCone(h, radialMin, radialMax) {
    const y = lerp(-1.78, 1.72, h);
    const tierCount = 7.0;
    const tierPhase = (h * tierCount) % 1.0;
    const tierFlare = 0.78 + 0.30 * (1.0 - tierPhase);
    const theta = Math.random() * Math.PI * 2;
    const branchLobe = 0.90 + 0.13 * Math.cos(theta * 6.0 + h * 10.0);
    const maxR = (1.0 - h * 0.93) * 1.88 * tierFlare * branchLobe;
    const radialFrac = lerp(radialMin, radialMax, Math.random());
    const r = maxR * radialFrac;
    return [
      Math.cos(theta) * r,
      y + (Math.random() - 0.5) * 0.08 - (1.0 - h) * 0.05 * radialFrac,
      Math.sin(theta) * r,
    ];
  }

  _buildVolumetricFoliage() {
    const count = PARTICLE_COUNTS.volumetricFoliage;
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const h = 1.0 - Math.sqrt(1.0 - u * 0.985);
      const [tx, ty, tz] = this._sampleTreeCone(h, 0.1, 0.88);
      const [nx, ny, nz] = this._sampleNebulaPoint(i, count, 1.0);
      const [ix, iy, iz] = this._initialBloomPos(tx, ty, tz);

      this.morphParticles.push({
        group: 'volumetric',
        colorRole: Math.random() < 0.65 ? 0 : 1,
        kind: 4.0,
        x: ix,
        y: iy,
        z: iz,
        vx: 0,
        vy: 0,
        vz: 0,
        tree: [tx, ty, tz],
        nebula: [nx, ny, nz],
        focus: [tx * 1.05, ty * 1.04, tz * 1.05],
        size: 14.0 + Math.random() * 12.0,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.9 + Math.random() * 1.5,
        alphaBase: 0.085 + Math.random() * 0.045,
      });
    }
  }

  _buildSparkleFoliage() {
    const count = PARTICLE_COUNTS.foliageSparkle;
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const h = 1.0 - Math.sqrt(1.0 - u * 0.988);
      const isOuter = Math.random() < 0.82;
      const [tx, ty, tz] = this._sampleTreeCone(h, isOuter ? 0.62 : 0.15, 1.04);
      const [nx, ny, nz] = this._sampleNebulaPoint(i + 500, count, 1.08);
      const [ix, iy, iz] = this._initialBloomPos(tx, ty, tz);

      const isRing = i % 9 === 0;
      let fx, fy, fz;
      if (isRing) {
        const ra = (i / count) * Math.PI * 2 * 5.0;
        const rr = 2.35 + (Math.random() - 0.5) * 0.35;
        fx = Math.cos(ra) * rr;
        fy = -0.3 + Math.sin(ra * 2.0) * 0.16 + (Math.random() - 0.5) * 0.1;
        fz = Math.sin(ra) * rr;
      } else {
        fx = tx * 1.05;
        fy = ty * 1.04;
        fz = tz * 1.05;
      }

      const roll = Math.random();
      const colorRole = roll < 0.36 ? 2 : roll < 0.84 ? 1 : 0;

      this.morphParticles.push({
        group: 'foliage',
        colorRole,
        kind: 0.0,
        x: ix,
        y: iy,
        z: iz,
        vx: 0,
        vy: 0,
        vz: 0,
        tree: [tx, ty, tz],
        nebula: [nx, ny, nz],
        focus: [fx, fy, fz],
        size: colorRole === 2 ? 3.8 + Math.random() * 4.0 : 2.8 + Math.random() * 3.4,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 1.8 + Math.random() * 3.8,
        alphaBase: colorRole === 2 ? 0.82 : colorRole === 1 ? 0.68 : 0.45,
      });
    }
  }

  _buildGarlandTargets() {
    const count = PARTICLE_COUNTS.garland;
    for (let i = 0; i < count; i++) {
      const strand = i % 2;
      const t = (i / count) * 0.96 + 0.02;
      const y = lerp(-1.72, 1.66, t);
      const turns = 6.0;
      const theta = t * Math.PI * 2 * turns + strand * Math.PI + (Math.random() - 0.5) * 0.12;
      const r = (1.0 - t * 0.93) * 1.92 + 0.05 + (Math.random() - 0.5) * 0.05;

      const tx = Math.cos(theta) * r;
      const tz = Math.sin(theta) * r;
      const ty = y + Math.sin(theta * 2.0) * 0.03;

      const [nx, ny, nz] = this._sampleNebulaPoint(i + 2400, count, 1.12);
      const [ix, iy, iz] = this._initialBloomPos(tx, ty, tz);

      this.morphParticles.push({
        group: 'garland',
        colorRole: 3,
        kind: 0.0,
        x: ix,
        y: iy,
        z: iz,
        vx: 0,
        vy: 0,
        vz: 0,
        tree: [tx, ty, tz],
        nebula: [nx, ny, nz],
        focus: [tx * 1.06, ty * 1.04, tz * 1.06],
        size: 3.8 + Math.random() * 3.6,
        phase: t * 18.0 + strand * 1.5,
        twinkleSpeed: 3.2 + Math.random() * 2.5,
        alphaBase: 0.88,
        strandT: t,
      });
    }
  }

  _buildGroundRing() {
    const count = PARTICLE_COUNTS.groundRing;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.08;
      const r = 1.35 + Math.random() * 0.95;
      const tx = Math.cos(a) * r;
      const ty = -1.85 + (Math.random() - 0.5) * 0.06;
      const tz = Math.sin(a) * r;
      const [nx, ny, nz] = this._sampleNebulaPoint(i + 4100, count, 1.1);
      const [ix, iy, iz] = this._initialBloomPos(tx, ty, tz);

      this.morphParticles.push({
        group: 'ground',
        colorRole: 1,
        kind: 4.0,
        x: ix,
        y: iy,
        z: iz,
        vx: 0,
        vy: 0,
        vz: 0,
        tree: [tx, ty, tz],
        nebula: [nx, ny, nz],
        focus: [tx * 1.06, ty, tz * 1.06],
        size: 11.0 + Math.random() * 8.0,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 1.5,
        alphaBase: 0.14,
      });
    }
  }

  _buildCrownStarTargets() {
    const count = PARTICLE_COUNTS.crownStar;
    const centerY = 1.96;
    const outerR = 0.28;
    const innerR = 0.115;

    const pts = [];
    for (let k = 0; k < 10; k++) {
      const angle = Math.PI / 2 + (k * Math.PI) / 5;
      const rad = k % 2 === 0 ? outerR : innerR;
      pts.push([Math.cos(angle) * rad, Math.sin(angle) * rad]);
    }

    for (let i = 0; i < count; i++) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      let size = 4.2;
      let kind = 1.0;
      let alphaBase = 0.96;

      if (i < count * 0.54) {
        const seg = i % 10;
        const a = pts[seg];
        const b = pts[(seg + 1) % 10];
        const u = Math.random();
        sx = lerp(a[0], b[0], u) + (Math.random() - 0.5) * 0.015;
        sy = lerp(a[1], b[1], u) + (Math.random() - 0.5) * 0.015;
        sz = (Math.random() - 0.5) * 0.06;
        size = 4.6 + Math.random() * 3.4;
      } else if (i < count * 0.80) {
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * innerR * 1.15;
        sx = Math.cos(ang) * rad;
        sy = Math.sin(ang) * rad;
        sz = (Math.random() - 0.5) * 0.07;
        size = 5.4 + Math.random() * 4.2;
      } else {
        // 外围柔和金色辉光晕
        const ang = Math.random() * Math.PI * 2;
        const rad = Math.random() * outerR * 1.2;
        sx = Math.cos(ang) * rad;
        sy = Math.sin(ang) * rad;
        sz = (Math.random() - 0.5) * 0.14;
        size = 16.0 + Math.random() * 14.0;
        kind = 4.0;
        alphaBase = 0.16;
      }

      const tx = sx;
      const ty = centerY + sy;
      const tz = sz;

      const [nx, ny, nz] = this._sampleNebulaPoint(i + 5500, count, 0.9);
      const [ix, iy, iz] = this._initialBloomPos(tx, ty, tz);

      this.morphParticles.push({
        group: 'crownStar',
        colorRole: 4,
        kind,
        x: ix,
        y: iy,
        z: iz,
        vx: 0,
        vy: 0,
        vz: 0,
        tree: [tx, ty, tz],
        nebula: [nx, ny, nz],
        focus: [tx * 1.05, centerY + 0.06 + sy * 1.15, tz],
        size,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 2.8 + Math.random() * 3.0,
        alphaBase,
      });
    }
  }

  _buildOrnamentTargets() {
    const count = PARTICLE_COUNTS.ornaments;
    for (let i = 0; i < count; i++) {
      const isBaseCluster = i < 36;
      const h = isBaseCluster ? Math.random() * 0.22 : 0.08 + Math.random() * 0.84;
      const y = lerp(-1.74, 1.56, h);
      const theta = i * 2.399963 + Math.random() * 0.25;
      const tierPhase = (h * 7.0) % 1.0;
      const tierFlare = 0.82 + 0.25 * (1.0 - tierPhase);
      const r = (1.0 - h * 0.93) * 1.80 * tierFlare + (isBaseCluster ? 0.08 : 0.02);

      const tx = Math.cos(theta) * r;
      const tz = Math.sin(theta) * r;
      const ty = y;

      const [nx, ny, nz] = this._sampleNebulaPoint(i * 19, count, 1.15);
      const [ix, iy, iz] = this._initialBloomPos(tx, ty, tz);

      this.ornaments.push({
        x: ix,
        y: iy,
        z: iz,
        vx: 0,
        vy: 0,
        vz: 0,
        tree: [tx, ty, tz],
        nebula: [nx, ny, nz],
        focus: [tx * 1.06, ty * 1.04, tz * 1.06],
        colorIndex: i % 4,
        size: isBaseCluster ? 4.8 + Math.random() * 2.2 : 3.4 + Math.random() * 2.6,
        kind: isBaseCluster ? 1.0 : 0.0,
      });
    }
  }

  _initWebGL() {
    const gl = this.canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    });

    if (!gl) {
      this.fallback2d = this.canvas.getContext('2d');
      return;
    }

    this.gl = gl;
    const sizeRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    this.maxPointSize = sizeRange ? sizeRange[1] : 64.0;

    // 1. 实体球饰程序 (Pass 1)
    this.ornamentProg = createProgram(gl, ORNAMENT_VS, ORNAMENT_FS);
    this.ornLoc = {
      aPos: gl.getAttribLocation(this.ornamentProg, 'aPos'),
      aColor: gl.getAttribLocation(this.ornamentProg, 'aColor'),
      aSize: gl.getAttribLocation(this.ornamentProg, 'aSize'),
      aKind: gl.getAttribLocation(this.ornamentProg, 'aKind'),
      uViewProj: gl.getUniformLocation(this.ornamentProg, 'uViewProj'),
      uPixelRatio: gl.getUniformLocation(this.ornamentProg, 'uPixelRatio'),
      uMaxPointSize: gl.getUniformLocation(this.ornamentProg, 'uMaxPointSize'),
    };
    this.ornStride = 8;
    this.ornData = new Float32Array(PARTICLE_COUNTS.ornaments * this.ornStride);
    this.ornBuf = gl.createBuffer();

    // 2. 发光粒子程序 (Pass 2)
    this.particleProg = createProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.partLoc = {
      aPos: gl.getAttribLocation(this.particleProg, 'aPos'),
      aColor: gl.getAttribLocation(this.particleProg, 'aColor'),
      aSize: gl.getAttribLocation(this.particleProg, 'aSize'),
      aAlpha: gl.getAttribLocation(this.particleProg, 'aAlpha'),
      aKind: gl.getAttribLocation(this.particleProg, 'aKind'),
      uViewProj: gl.getUniformLocation(this.particleProg, 'uViewProj'),
      uPixelRatio: gl.getUniformLocation(this.particleProg, 'uPixelRatio'),
      uMaxPointSize: gl.getUniformLocation(this.particleProg, 'uMaxPointSize'),
    };
    this.partStride = 9;
    const totalAdditive =
      PARTICLE_COUNTS.stars +
      this.morphParticles.length +
      PARTICLE_COUNTS.snow +
      PARTICLE_COUNTS.dynamic;
    this.partData = new Float32Array(totalAdditive * this.partStride);
    this.partBuf = gl.createBuffer();

    // 3. 悬浮金边记忆球程序 (Pass 3)
    this.orbProg = createProgram(gl, ORB_VS, ORB_FS);
    this.orbLoc = {
      aCorner: gl.getAttribLocation(this.orbProg, 'aCorner'),
      uViewProj: gl.getUniformLocation(this.orbProg, 'uViewProj'),
      uCenter: gl.getUniformLocation(this.orbProg, 'uCenter'),
      uRight: gl.getUniformLocation(this.orbProg, 'uRight'),
      uUp: gl.getUniformLocation(this.orbProg, 'uUp'),
      uRadius: gl.getUniformLocation(this.orbProg, 'uRadius'),
      uTex: gl.getUniformLocation(this.orbProg, 'uTex'),
      uRimColor: gl.getUniformLocation(this.orbProg, 'uRimColor'),
      uHighlight: gl.getUniformLocation(this.orbProg, 'uHighlight'),
      uOpacity: gl.getUniformLocation(this.orbProg, 'uOpacity'),
      uInnerOpacity: gl.getUniformLocation(this.orbProg, 'uInnerOpacity'),
    };
    this.orbQuadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.orbQuadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    this.orbTextures = [];
    const defaultCanvases = createDefaultOrbCanvases(ORB_COUNT);
    for (let i = 0; i < ORB_COUNT; i++) {
      const tex = gl.createTexture();
      this.orbTextures.push(tex);
      this._uploadOrbTexture(i, defaultCanvases[i]);
    }

    // 官方奶蛙贴图加载好后，逐张重传球面纹理（用户已经换成自己照片时不覆盖）
    loadNaiwaPhotos(defaultCanvases, (index, canvas) => {
      if (!this.hasCustomPhotos) this._uploadOrbTexture(index, canvas);
    });
  }

  _uploadOrbTexture(index, canvas) {
    if (!this.gl || !this.orbTextures[index]) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.orbTextures[index]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
  }

  setOrbCanvases(canvases) {
    if (!canvases || !canvases.length) return;
    this.hasCustomPhotos = true;
    for (let i = 0; i < ORB_COUNT; i++) {
      const src = canvases[i % canvases.length];
      this._uploadOrbTexture(i, src);
    }
  }

  cycleFocusedOrb() {
    this.focusedOrbIndex = (this.focusedOrbIndex + 1) % ORB_COUNT;
    return this.focusedOrbIndex;
  }

  _selectNearestFrontOrb() {
    let bestIdx = 0;
    let bestScore = -Infinity;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const camZ = o.x * sinY + o.z * cosY;
      if (camZ > bestScore) {
        bestScore = camZ;
        bestIdx = i;
      }
    }
    this.focusedOrbIndex = bestIdx;
  }

  setGestureState(gesture) {
    const prev = this.gestureState;
    this.gestureState = gesture;
    if (gesture === 'pinch' && prev !== 'pinch') {
      this._selectNearestFrontOrb();
    }
  }

  setHandControl(ctrl) {
    this.handControl = {
      active: Boolean(ctrl.active),
      x: ctrl.x ?? 0.5,
      y: ctrl.y ?? 0.5,
      pinchRatio: ctrl.pinchRatio ?? 1.0,
      twoHandDistance: ctrl.twoHandDistance ?? null,
      pointerX: ctrl.pointerX ?? 0.5,
      pointerY: ctrl.pointerY ?? 0.5,
    };
  }

  setTheme(index) {
    this.themeIndex = ((index % THEMES.length) + THEMES.length) % THEMES.length;
    return THEMES[this.themeIndex];
  }

  nextTheme() {
    return this.setTheme(this.themeIndex + 1);
  }

  nudgeRotation(dyaw, dpitch) {
    this.targetYaw += dyaw;
    this.targetPitch = clamp(this.targetPitch + dpitch, -0.55, 0.65);
  }

  nudgeZoom(delta) {
    this.targetZoom = clamp(this.targetZoom + delta, 0.62, 1.75);
  }

  triggerFireworks() {
    const theme = THEMES[this.themeIndex];
    const bursts = 3;
    this.snowSwirlBoost = 1.0;
    for (let b = 0; b < bursts; b++) {
      const cx = (Math.random() - 0.5) * 3.6;
      const cy = 0.6 + Math.random() * 1.8;
      const cz = (Math.random() - 0.5) * 2.4;
      const burstColor = theme.fireworkColors[b % theme.fireworkColors.length];
      const count = 85;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const speed = 1.3 + Math.random() * 2.3;
        this._spawnDynamic(
          cx,
          cy,
          cz,
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.cos(phi) * speed + 0.55,
          Math.sin(phi) * Math.sin(theta) * speed,
          0.95 + Math.random() * 0.75,
          4.2 + Math.random() * 4.5,
          burstColor,
          1.45
        );
      }
    }
  }

  _spawnDynamic(x, y, z, vx, vy, vz, maxLife, size, color, gravity) {
    const p = this.dynamicPool[this.dynamicWriteIdx];
    this.dynamicWriteIdx = (this.dynamicWriteIdx + 1) % this.dynamicPool.length;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.size = size;
    p.color = color;
    p.gravity = gravity;
  }

  _spawnWandTrail(dt) {
    this.wandPhase += dt * 4.5;
    const nx = (this.handControl.active ? this.handControl.pointerX : 0.5 + Math.cos(this.wandPhase) * 0.25) * 2 - 1;
    const ny = -(this.handControl.active ? this.handControl.pointerY : 0.45 + Math.sin(this.wandPhase * 1.3) * 0.2) * 2 + 1;

    const worldX = nx * 2.5 * Math.cos(this.yaw) + 1.15 * Math.sin(this.yaw);
    const worldZ = -nx * 2.5 * Math.sin(this.yaw) + 1.15 * Math.cos(this.yaw);
    const worldY = ny * 2.1;

    for (let i = 0; i < 6; i++) {
      this._spawnDynamic(
        worldX + (Math.random() - 0.5) * 0.08,
        worldY + (Math.random() - 0.5) * 0.08,
        worldZ + (Math.random() - 0.5) * 0.08,
        (Math.random() - 0.5) * 0.55,
        0.15 + Math.random() * 0.45,
        (Math.random() - 0.5) * 0.55,
        0.65 + Math.random() * 0.45,
        4.5 + Math.random() * 4.2,
        this.colors.wandColor,
        -0.12
      );
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.pixelRatio = dpr;
    if (this.gl) {
      this.gl.viewport(0, 0, w, h);
    }
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this._update(dt);
      this._render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  destroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
  }

  _update(dt) {
    this.time += dt;

    const targetTheme = THEMES[this.themeIndex];
    const colorSpeed = 1 - Math.pow(0.04, dt);
    lerpRgb(this.colors.foliagePrimary, targetTheme.foliagePrimary, colorSpeed);
    lerpRgb(this.colors.foliageSecondary, targetTheme.foliageSecondary, colorSpeed);
    lerpRgb(this.colors.foliageTip, targetTheme.foliageTip, colorSpeed);
    lerpRgb(this.colors.garland, targetTheme.garland, colorSpeed);
    lerpRgb(this.colors.starColor, targetTheme.starColor, colorSpeed);
    lerpRgb(this.colors.orbRimColor, targetTheme.orbRimColor, colorSpeed);
    lerpRgb(this.colors.snowColor, targetTheme.snowColor, colorSpeed);
    lerpRgb(this.colors.wandColor, targetTheme.wandColor, colorSpeed);
    for (let i = 0; i < 4; i++) {
      lerpRgb(this.colors.ornamentColors[i], targetTheme.ornamentColors[i], colorSpeed);
    }

    if (this.handControl.active) {
      const offsetX = this.handControl.x - 0.5;
      const offsetY = this.handControl.y - 0.5;
      this.targetYaw += offsetX * dt * 2.45;
      this.targetPitch = clamp(0.06 + offsetY * 0.85, -0.5, 0.6);
      if (this.handControl.twoHandDistance !== null) {
        const mappedZoom = clamp(1.65 - this.handControl.twoHandDistance * 1.45, 0.68, 1.65);
        this.targetZoom = lerp(this.targetZoom, mappedZoom, 0.12);
      }
    } else {
      const spinMult = this.gestureState === 'open' ? 0.55 : this.gestureState === 'pinch' ? 0.25 : 1.0;
      this.targetYaw += this.autoSpinSpeed * spinMult * dt;
    }

    this.yaw = lerp(this.yaw, this.targetYaw, 0.1);
    this.pitch = lerp(this.pitch, this.targetPitch, 0.1);
    this.zoom = lerp(this.zoom, this.targetZoom, 0.1);

    const mode =
      this.gestureState === 'open'
        ? 'nebula'
        : this.gestureState === 'pinch'
          ? 'focus'
          : 'tree';
    const stiffness = mode === 'nebula' ? 5.2 : 9.2;
    const damping = mode === 'nebula' ? 3.8 : 5.1;
    const swirlRate = mode === 'nebula' ? 0.22 : 0.0;

    for (let i = 0; i < this.morphParticles.length; i++) {
      const p = this.morphParticles[i];
      const tgt = p[mode];
      let tx = tgt[0];
      let ty = tgt[1];
      let tz = tgt[2];

      if (swirlRate > 0) {
        const ang = this.time * swirlRate;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const rx = tx * ca - tz * sa;
        const rz = tx * sa + tz * ca;
        tx = rx;
        tz = rz;
      }

      p.vx += ((tx - p.x) * stiffness - p.vx * damping) * dt;
      p.vy += ((ty - p.y) * stiffness - p.vy * damping) * dt;
      p.vz += ((tz - p.z) * stiffness - p.vz * damping) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }

    for (let i = 0; i < this.ornaments.length; i++) {
      const o = this.ornaments[i];
      const tgt = o[mode];
      o.vx += ((tgt[0] - o.x) * 8.4 - o.vx * 5.0) * dt;
      o.vy += ((tgt[1] - o.y) * 8.4 - o.vy * 5.0) * dt;
      o.vz += ((tgt[2] - o.z) * 8.4 - o.vz * 5.0) * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.z += o.vz * dt;
    }

    const camDist = 6.2 * this.zoom;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    for (let i = 0; i < this.orbs.length; i++) {
      const orb = this.orbs[i];
      let tx, ty, tz, tScale, tHighlight, tOpacity;

      if (mode === 'focus' && i === this.focusedOrbIndex) {
        const frontDist = Math.max(2.0, camDist - 2.75);
        tx = sinY * frontDist * 0.45;
        ty = 0.08;
        tz = cosY * frontDist * 0.45;
        const pinchScale = this.handControl.active
          ? clamp(0.75 - this.handControl.pinchRatio * 0.3, 0.45, 0.85)
          : 0.56;
        tScale = pinchScale;
        tHighlight = 1.0;
        tOpacity = 1.0;
      } else if (mode === 'nebula') {
        const ang = orb.baseAngle + this.time * 0.16;
        const rad = orb.baseRadius * 1.38;
        tx = Math.cos(ang) * rad;
        ty = orb.baseHeight * 1.25 + Math.sin(this.time * 0.9 + orb.bobPhase) * 0.16;
        tz = Math.sin(ang) * rad;
        tScale = orb.baseScale * 1.15;
        tHighlight = 0.3;
        tOpacity = 0.95;
      } else {
        const ang = orb.baseAngle + Math.sin(this.time * 0.25 + orb.bobPhase) * 0.10;
        tx = Math.cos(ang) * orb.baseRadius;
        ty = orb.baseHeight + Math.sin(this.time * 1.15 + orb.bobPhase) * 0.09;
        tz = Math.sin(ang) * orb.baseRadius;
        tScale = mode === 'focus' ? orb.baseScale * 0.72 : orb.baseScale;
        tHighlight = 0.12;
        tOpacity = mode === 'focus' ? 0.38 : 0.95;
      }

      orb.x = lerp(orb.x, tx, 0.09);
      orb.y = lerp(orb.y, ty, 0.09);
      orb.z = lerp(orb.z, tz, 0.09);
      orb.scale = lerp(orb.scale, tScale, 0.09);
      orb.highlight = lerp(orb.highlight, tHighlight, 0.1);
      orb.opacity = lerp(orb.opacity, tOpacity, 0.1);
    }

    this.snowSwirlBoost = Math.max(0, this.snowSwirlBoost - dt * 0.45);
    const swirlMult = this.gestureState === 'open' ? 1.5 : 1.0 + this.snowSwirlBoost * 2.5;
    for (let i = 0; i < this.snowflakes.length; i++) {
      const s = this.snowflakes[i];
      s.y -= s.speed * (1.0 + this.snowSwirlBoost * 0.65) * dt;
      s.x += Math.cos(this.time * 0.85 + s.phase) * s.swayAmp * swirlMult * dt;
      s.z += Math.sin(this.time * 0.7 + s.phase) * s.swayAmp * swirlMult * dt;
      if (s.y < -3.6) {
        s.y = 3.6;
        s.x = (Math.random() - 0.5) * 12;
        s.z = (Math.random() - 0.5) * 9.5;
      }
    }

    if (this.gestureState === 'point') {
      this._spawnWandTrail(dt);
    }

    for (let i = 0; i < this.dynamicPool.length; i++) {
      const p = this.dynamicPool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= p.gravity * dt;
      p.vx *= 0.985;
      p.vz *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
  }

  _render() {
    if (!this.gl) {
      this._renderFallback2d();
      return;
    }

    const gl = this.gl;
    const aspect = this.canvas.width / Math.max(1, this.canvas.height);
    const camDist = 6.2 * this.zoom;
    const proj = createPerspective((45 * Math.PI) / 180, aspect, 0.1, 45.0);
    const view = createViewMatrix(this.yaw, this.pitch, camDist);
    const viewProj = multiplyMat4(proj, view);

    const camRight = [view[0], view[4], view[8]];
    const camUp = [view[1], view[5], view[9]];

    gl.clearColor(0.012, 0.02, 0.048, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // ============== PASS 1: 实体精致球饰与礼物点缀 ==============
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let ptr = 0;
    const ornamentFade = this.gestureState === 'open' ? 0.65 : 1.0;
    for (let i = 0; i < this.ornaments.length; i++) {
      const o = this.ornaments[i];
      const col = this.colors.ornamentColors[o.colorIndex];
      this.ornData[ptr++] = o.x;
      this.ornData[ptr++] = o.y;
      this.ornData[ptr++] = o.z;
      this.ornData[ptr++] = col[0] * ornamentFade;
      this.ornData[ptr++] = col[1] * ornamentFade;
      this.ornData[ptr++] = col[2] * ornamentFade;
      this.ornData[ptr++] = o.size;
      this.ornData[ptr++] = o.kind;
    }

    gl.useProgram(this.ornamentProg);
    gl.uniformMatrix4fv(this.ornLoc.uViewProj, false, viewProj);
    gl.uniform1f(this.ornLoc.uPixelRatio, this.pixelRatio);
    gl.uniform1f(this.ornLoc.uMaxPointSize, this.maxPointSize);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.ornBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.ornData, gl.DYNAMIC_DRAW);
    const ornByteStride = this.ornStride * 4;
    gl.enableVertexAttribArray(this.ornLoc.aPos);
    gl.vertexAttribPointer(this.ornLoc.aPos, 3, gl.FLOAT, false, ornByteStride, 0);
    gl.enableVertexAttribArray(this.ornLoc.aColor);
    gl.vertexAttribPointer(this.ornLoc.aColor, 3, gl.FLOAT, false, ornByteStride, 12);
    gl.enableVertexAttribArray(this.ornLoc.aSize);
    gl.vertexAttribPointer(this.ornLoc.aSize, 1, gl.FLOAT, false, ornByteStride, 24);
    gl.enableVertexAttribArray(this.ornLoc.aKind);
    gl.vertexAttribPointer(this.ornLoc.aKind, 1, gl.FLOAT, false, ornByteStride, 28);
    gl.drawArrays(gl.POINTS, 0, this.ornaments.length);

    // ============== PASS 2: 高亮真加法光辉粒子 (gl.ONE, gl.ONE) ==============
    gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE);

    let pPtr = 0;
    const waveSpeed = this.gestureState === 'point' ? 5.6 : 2.3;

    // 1) 星空
    for (let i = 0; i < this.starData.length; i++) {
      const s = this.starData[i];
      const twinkle = 0.45 + 0.55 * Math.sin(this.time * s.speed + s.phase);
      this.partData[pPtr++] = s.x;
      this.partData[pPtr++] = s.y;
      this.partData[pPtr++] = s.z;
      this.partData[pPtr++] = s.warm ? 1.0 : 0.82;
      this.partData[pPtr++] = s.warm ? 0.94 : 0.90;
      this.partData[pPtr++] = s.warm ? 0.80 : 1.0;
      this.partData[pPtr++] = s.size;
      this.partData[pPtr++] = twinkle * 0.55;
      this.partData[pPtr++] = 2.0;
    }

    // 2) 主变形粒子 (体积暖光 + 闪耀星尘 + 螺旋灯链 + 地面光晕 + 皇冠星)
    const dimTreeForPinch = this.gestureState === 'pinch' ? 0.52 : 1.0;
    for (let i = 0; i < this.morphParticles.length; i++) {
      const p = this.morphParticles[i];
      let col;
      let twinkle = 0.72 + 0.28 * Math.sin(this.time * p.twinkleSpeed + p.phase);

      if (p.group === 'volumetric' || p.group === 'foliage' || p.group === 'ground') {
        if (p.colorRole === 0) col = this.colors.foliagePrimary;
        else if (p.colorRole === 1) col = this.colors.foliageSecondary;
        else col = this.colors.foliageTip;
      } else if (p.group === 'garland') {
        col = this.colors.garland;
        const pulse = 0.65 + 0.42 * Math.sin(this.time * waveSpeed - p.strandT * 18.0);
        twinkle *= pulse;
      } else {
        col = this.colors.starColor;
        twinkle = 0.88 + 0.25 * Math.sin(this.time * 3.8 + p.phase);
      }

      this.partData[pPtr++] = p.x;
      this.partData[pPtr++] = p.y;
      this.partData[pPtr++] = p.z;
      this.partData[pPtr++] = col[0];
      this.partData[pPtr++] = col[1];
      this.partData[pPtr++] = col[2];
      this.partData[pPtr++] = p.size;
      this.partData[pPtr++] = p.alphaBase * twinkle * dimTreeForPinch;
      this.partData[pPtr++] = p.kind;
    }

    // 3) 3D 雪花
    for (let i = 0; i < this.snowflakes.length; i++) {
      const s = this.snowflakes[i];
      this.partData[pPtr++] = s.x;
      this.partData[pPtr++] = s.y;
      this.partData[pPtr++] = s.z;
      this.partData[pPtr++] = this.colors.snowColor[0];
      this.partData[pPtr++] = this.colors.snowColor[1];
      this.partData[pPtr++] = this.colors.snowColor[2];
      this.partData[pPtr++] = s.size;
      this.partData[pPtr++] = 0.42;
      this.partData[pPtr++] = 2.0;
    }

    // 4) 动态星轨 & 礼花池
    let activeDyn = 0;
    for (let i = 0; i < this.dynamicPool.length; i++) {
      const d = this.dynamicPool[i];
      if (d.life <= 0) continue;
      activeDyn++;
      const frac = clamp(d.life / d.maxLife, 0, 1);
      this.partData[pPtr++] = d.x;
      this.partData[pPtr++] = d.y;
      this.partData[pPtr++] = d.z;
      this.partData[pPtr++] = d.color[0];
      this.partData[pPtr++] = d.color[1];
      this.partData[pPtr++] = d.color[2];
      this.partData[pPtr++] = d.size * (0.65 + 0.55 * frac);
      this.partData[pPtr++] = frac * 0.95;
      this.partData[pPtr++] = 3.0;
    }

    const activePartCount =
      this.starData.length + this.morphParticles.length + this.snowflakes.length + activeDyn;

    gl.useProgram(this.particleProg);
    gl.uniformMatrix4fv(this.partLoc.uViewProj, false, viewProj);
    gl.uniform1f(this.partLoc.uPixelRatio, this.pixelRatio);
    gl.uniform1f(this.partLoc.uMaxPointSize, this.maxPointSize);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      this.partData.subarray(0, activePartCount * this.partStride),
      gl.DYNAMIC_DRAW
    );

    const partByteStride = this.partStride * 4;
    gl.enableVertexAttribArray(this.partLoc.aPos);
    gl.vertexAttribPointer(this.partLoc.aPos, 3, gl.FLOAT, false, partByteStride, 0);
    gl.enableVertexAttribArray(this.partLoc.aColor);
    gl.vertexAttribPointer(this.partLoc.aColor, 3, gl.FLOAT, false, partByteStride, 12);
    gl.enableVertexAttribArray(this.partLoc.aSize);
    gl.vertexAttribPointer(this.partLoc.aSize, 1, gl.FLOAT, false, partByteStride, 24);
    gl.enableVertexAttribArray(this.partLoc.aAlpha);
    gl.vertexAttribPointer(this.partLoc.aAlpha, 1, gl.FLOAT, false, partByteStride, 28);
    gl.enableVertexAttribArray(this.partLoc.aKind);
    gl.vertexAttribPointer(this.partLoc.aKind, 1, gl.FLOAT, false, partByteStride, 32);
    gl.drawArrays(gl.POINTS, 0, activePartCount);

    // ============== PASS 3: 精致金边玻璃记忆球 ==============
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.orbProg);
    gl.uniformMatrix4fv(this.orbLoc.uViewProj, false, viewProj);
    gl.uniform3fv(this.orbLoc.uRight, camRight);
    gl.uniform3fv(this.orbLoc.uUp, camUp);
    gl.uniform3fv(this.orbLoc.uRimColor, this.colors.orbRimColor);

    gl.bindBuffer(gl.ARRAY_BUFFER, this.orbQuadBuf);
    gl.enableVertexAttribArray(this.orbLoc.aCorner);
    gl.vertexAttribPointer(this.orbLoc.aCorner, 2, gl.FLOAT, false, 0, 0);

    const fx = -view[2];
    const fy = -view[6];
    const fz = -view[10];
    const sortedOrbs = [...this.orbs].sort((a, b) => {
      const da = a.x * fx + a.y * fy + a.z * fz;
      const db = b.x * fx + b.y * fy + b.z * fz;
      return db - da;
    });

    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(this.orbLoc.uTex, 0);

    for (let i = 0; i < sortedOrbs.length; i++) {
      const orb = sortedOrbs[i];
      const isFocused = this.gestureState === 'pinch' && orb.index === this.focusedOrbIndex;
      const innerOpacity = this.hasCustomPhotos || isFocused ? 0.96 : 0.72;
      gl.bindTexture(gl.TEXTURE_2D, this.orbTextures[orb.index]);
      gl.uniform3f(this.orbLoc.uCenter, orb.x, orb.y, orb.z);
      gl.uniform1f(this.orbLoc.uRadius, orb.scale);
      gl.uniform1f(this.orbLoc.uHighlight, orb.highlight);
      gl.uniform1f(this.orbLoc.uOpacity, orb.opacity);
      gl.uniform1f(this.orbLoc.uInnerOpacity, innerOpacity);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    gl.depthMask(true);
  }

  _renderFallback2d() {
    const ctx = this.fallback2d;
    if (!ctx) return;
    const w = this.canvas.width;
    const h = this.canvas.height;
    ctx.fillStyle = '#040712';
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.52;
    const scale = Math.min(w, h) * 0.16;
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);

    for (let i = 0; i < this.morphParticles.length; i += 3) {
      const p = this.morphParticles[i];
      const rx = p.x * cosY - p.z * sinY;
      const rz = p.x * sinY + p.z * cosY;
      const depth = 6.2 + rz;
      if (depth < 0.5) continue;
      const sx = cx + (rx / depth) * scale * 3.8;
      const sy = cy - (p.y / depth) * scale * 3.8;
      ctx.fillStyle = p.group === 'crownStar' ? '#fff7d6' : '#f5cf74';
      ctx.fillRect(sx, sy, 2.2, 2.2);
    }
  }
}
