/**
 * 生成默认节日记忆球画布纹理（深邃玻璃球质感 + 奶蛙图标），并支持裁剪用户上传照片
 */

const ORB_SIZE = 256;

function drawGlassBackdrop(ctx, size, tintTop, tintBottom, glintColor) {
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, tintTop);
  grad.addColorStop(1, tintBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(
    size * 0.45,
    size * 0.42,
    size * 0.04,
    size * 0.5,
    size * 0.5,
    size * 0.48
  );
  glow.addColorStop(0, glintColor);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // 柔和微光虚化点
  for (let i = 0; i < 14; i++) {
    const x = ((Math.sin(i * 19.13) * 43758.5453) % 1 + 1) % 1;
    const y = ((Math.sin(i * 73.71) * 19341.231) % 1 + 1) % 1;
    const r = 2.5 + (i % 4) * 2.2;
    ctx.beginPath();
    ctx.arc(x * size, y * size, r, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(200, 240, 170, 0.12)' : 'rgba(255, 255, 255, 0.07)';
    ctx.fill();
  }
}

/* ---------- 奶蛙（黄色团子脸） ---------- */

function naiwaEye(ctx, x, y, r, variant) {
  if (variant === 2) {
    // 眯眼
    ctx.beginPath();
    ctx.moveTo(x - r, y);
    ctx.quadraticCurveTo(x, y + r * 0.9, x + r, y);
    ctx.lineWidth = r * 0.55;
    ctx.strokeStyle = '#6B5314';
    ctx.lineCap = 'round';
    ctx.stroke();
    return;
  }
  // 眼的黄绿虹膜圈
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#CFE07A';
  ctx.fill();
  // 瞳孔
  ctx.beginPath();
  ctx.arc(x, y, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = '#2B2410';
  ctx.fill();
  // 高光
  ctx.beginPath();
  ctx.arc(x - r * 0.22, y - r * 0.24, r * 0.22, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fill();
}

function drawNaiwa(ctx, s, variant) {
  drawGlassBackdrop(ctx, s, '#1A1405', '#0A0803', 'rgba(255, 214, 110, 0.22)');
  const cx = s * 0.5;
  const cy = s * 0.52;
  const rx = s * 0.235;
  const ry = s * 0.205;

  ctx.save();

  // 角色身后一圈暖光，让黄色从深色玻璃里跳出来
  const halo = ctx.createRadialGradient(cx, cy, s * 0.01, cx, cy, s * 0.34);
  halo.addColorStop(0, 'rgba(255, 206, 96, 0.42)');
  halo.addColorStop(1, 'rgba(255, 190, 60, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, s, s);

  // 圆润的黄色身体
  const body = ctx.createRadialGradient(cx - rx * 0.35, cy - ry * 0.45, s * 0.02, cx, cy, rx * 1.25);
  body.addColorStop(0, '#FFE58C');
  body.addColorStop(0.42, '#FFC93C');
  body.addColorStop(1, '#E89A12');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // 浅色肚皮
  ctx.beginPath();
  ctx.ellipse(cx, cy + ry * 0.6, rx * 0.5, ry * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 249, 224, 0.8)';
  ctx.fill();

  // 眼睛：小而分得开
  const eyeR = s * 0.0235;
  naiwaEye(ctx, cx - rx * 0.46, cy - ry * 0.34, eyeR, variant);
  naiwaEye(ctx, cx + rx * 0.46, cy - ry * 0.34, eyeR, variant === 1 ? 2 : variant);

  // 小小的嘴
  if (variant === 3) {
    ctx.beginPath();
    ctx.ellipse(cx, cy + ry * 0.2, s * 0.016, s * 0.021, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#4E3A0E';
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.019, cy + ry * 0.14);
    ctx.quadraticCurveTo(cx, cy + ry * 0.22, cx + s * 0.019, cy + ry * 0.14);
    ctx.lineWidth = s * 0.0105;
    ctx.strokeStyle = '#6B5314';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // 一点节日金粉
  ctx.beginPath();
  ctx.arc(cx + rx * 0.82, cy - ry * 0.86, s * 0.014, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fill();

  ctx.restore();
}
/* ---------- 线上原图：把官方奶蛙贴图贴到球上 ---------- */

const NAIWA_PHOTOS = [
  './images/naiwa/naiwa-01.png',
  './images/naiwa/naiwa-02.png',
  './images/naiwa/naiwa-03.png',
  './images/naiwa/naiwa-04.png',
  './images/naiwa/naiwa-05.png',
];

function drawNaiwaPhoto(ctx, s, img) {
  drawGlassBackdrop(ctx, s, '#1A1405', '#0A0803', 'rgba(255, 214, 110, 0.22)');

  // 角色身后暖光
  const cx = s * 0.5;
  const cy = s * 0.54;
  const halo = ctx.createRadialGradient(cx, cy, s * 0.01, cx, cy, s * 0.42);
  halo.addColorStop(0, 'rgba(255, 206, 96, 0.30)');
  halo.addColorStop(1, 'rgba(255, 190, 60, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, s, s);

  // 原图等比放进球心
  const span = s * 0.86;
  const ratio = Math.min(span / img.width, span / img.height);
  const w = img.width * ratio;
  const h = img.height * ratio;
  ctx.drawImage(img, cx - w / 2, cy - h / 2 + s * 0.01, w, h);
}

/**
 * 异步把官方奶蛙贴图盖到球面纹理上；每加载好一张就回调一次，让上层重新上传 GL 纹理。
 */
export function loadNaiwaPhotos(canvases, onRedraw) {
  if (typeof Image === 'undefined' || !canvases || !canvases.length) return;
  NAIWA_PHOTOS.forEach((src, i) => {
    const canvas = canvases[i % canvases.length];
    if (!canvas) return;
    const img = new Image();
    img.onload = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawNaiwaPhoto(ctx, canvas.width, img);
      if (typeof onRedraw === 'function') onRedraw(i % canvases.length, canvas);
    };
    img.onerror = () => {};
    img.src = src;
  });
}
const MOTIF_PAINTERS = [
  (ctx, s) => drawNaiwa(ctx, s, 0),
  (ctx, s) => drawNaiwa(ctx, s, 1),
  (ctx, s) => drawNaiwa(ctx, s, 2),
  (ctx, s) => drawNaiwa(ctx, s, 3),
  (ctx, s) => drawNaiwa(ctx, s, 0),
];

/**
 * 创建一组默认绘制的奶蛙记忆球画布
 */
export function createDefaultOrbCanvases(count = 5) {
  const canvases = [];
  for (let i = 0; i < count; i++) {
    const canvas = document.createElement('canvas');
    canvas.width = ORB_SIZE;
    canvas.height = ORB_SIZE;
    const ctx = canvas.getContext('2d');
    const painter = MOTIF_PAINTERS[i % MOTIF_PAINTERS.length];
    painter(ctx, ORB_SIZE);
    canvases.push(canvas);
  }
  return canvases;
}

/**
 * 将用户上传的图片文件居中裁剪为 256x256 记忆球纹理画布
 */
export function imageFileToOrbCanvas(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = ORB_SIZE;
        canvas.height = ORB_SIZE;
        const ctx = canvas.getContext('2d');

        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) * 0.5;
        const sy = (img.height - minSide) * 0.5;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, ORB_SIZE, ORB_SIZE);

        const vignette = ctx.createRadialGradient(
          ORB_SIZE * 0.5,
          ORB_SIZE * 0.5,
          ORB_SIZE * 0.25,
          ORB_SIZE * 0.5,
          ORB_SIZE * 0.5,
          ORB_SIZE * 0.52
        );
        vignette.addColorStop(0, 'rgba(0,0,0,0)');
        vignette.addColorStop(1, 'rgba(18, 12, 6, 0.32)');
        ctx.fillStyle = vignette;
        ctx.fillRect(0, 0, ORB_SIZE, ORB_SIZE);

        URL.revokeObjectURL(url);
        resolve(canvas);
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(url);
      reject(err);
    };
    img.src = url;
  });
}
