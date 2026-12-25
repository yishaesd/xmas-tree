/**
 * 摄像头手势追踪引擎：
 * 1. 优先加载本地打包的 MediaPipe Hands (./vendor/mediapipe-hands)，失败后回退双 CDN + 8 秒超时
 * 2. 21 关键点旋转无关手势分类 + 6 帧滑动投票防抖
 * 3. 在右下角镜像画布绘制金色手部骨架连线
 * 4. 若模型仍不可达，自动降级为本地离线的画面重心与张合面积追踪
 */

const MEDIAPIPE_SOURCES = [
  './vendor/mediapipe-hands',
  'https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240',
  'https://unpkg.com/@mediapipe/hands@0.4.1675469240',
];

function resolveBaseUrl(base) {
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return new URL(normalized, window.location.href).href;
}

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function loadScriptWithTimeout(url, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.async = true;
    if (url.startsWith('http://') || url.startsWith('https://')) {
      script.crossOrigin = 'anonymous';
    }

    const timer = setTimeout(() => {
      script.remove();
      reject(new Error(`Timeout loading ${url}`));
    }, timeoutMs);

    script.onload = () => {
      clearTimeout(timer);
      resolve();
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Failed to load ${url}`));
    };
    document.head.appendChild(script);
  });
}

export class GestureTracker {
  constructor({ videoEl, overlayCanvas, onUpdate, onStatusChange }) {
    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.onUpdate = onUpdate || (() => {});
    this.onStatusChange = onStatusChange || (() => {});

    this.stream = null;
    this.hands = null;
    this.loadedBaseUrl = null;
    this.running = false;
    this.mode = 'idle'; // 'idle' | 'mediapipe' | 'offline_fallback'
    this.rafId = null;
    this.inFlight = false;

    // 6 帧滑动投票与平滑状态
    this.voteHistory = [];
    this.stableGesture = 'fist';
    this.smoothHandX = 0.5;
    this.smoothHandY = 0.5;
    this.smoothPointerX = 0.5;
    this.smoothPointerY = 0.5;
    this.smoothPinch = 1.0;
    this.smoothTwoHand = null;

    // 离线降级画布
    this.offCanvas = document.createElement('canvas');
    this.offCanvas.width = 96;
    this.offCanvas.height = 72;
    this.offCtx = this.offCanvas.getContext('2d', { willReadFrequently: true });
    this.prevGray = null;
  }

  isRunning() {
    return this.running;
  }

  async start() {
    if (this.running) return;
    this.onStatusChange('starting', '正在请求摄像头权限…');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.onStatusChange('error', '当前浏览器不支持摄像头访问');
      throw new Error('getUserMedia unavailable');
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
    } catch (err) {
      this.onStatusChange('error', '未获得摄像头权限，可继续使用下方按钮或鼠标操控');
      throw err;
    }

    this.videoEl.srcObject = this.stream;
    await this.videoEl.play();

    this.overlayCanvas.width = 320;
    this.overlayCanvas.height = 240;

    this.running = true;
    this.onStatusChange('loading_model', '正在加载手势识别模型…');

    const loadedBase = await this._ensureMediaPipeLoaded();
    if (!this.running) return;

    if (loadedBase && typeof window.Hands === 'function') {
      try {
        this.hands = new window.Hands({
          locateFile: (file) => `${loadedBase}${file}`,
        });
        this.hands.setOptions({
          maxNumHands: 2,
          modelComplexity: 1,
          minDetectionConfidence: 0.65,
          minTrackingConfidence: 0.6,
        });
        this.hands.onResults((res) => this._handleMediaPipeResults(res));
        this.mode = 'mediapipe';
        this.onStatusChange('mediapipe', 'AI 手势识别已就绪');
        this._loopMediaPipe();
        return;
      } catch {
        // 降级到本地离线追踪
      }
    }

    this.mode = 'offline_fallback';
    this.onStatusChange('offline_fallback', '已启用离线摄像头手势追踪');
    this._loopOfflineFallback();
  }

  stop() {
    this.running = false;
    this.mode = 'idle';
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.inFlight = false;
    if (this.hands) {
      try {
        this.hands.close();
      } catch {
        // ignore
      }
      this.hands = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.videoEl.srcObject = null;
    this.overlayCtx.clearRect(0, 0, this.overlayCanvas.width, this.overlayCanvas.height);
    this.onUpdate({ active: false, gesture: null });
    this.onStatusChange('idle', '已关闭摄像头');
  }

  async _ensureMediaPipeLoaded() {
    if (typeof window.Hands === 'function' && this.loadedBaseUrl) {
      return this.loadedBaseUrl;
    }
    for (const source of MEDIAPIPE_SOURCES) {
      const resolvedBase = resolveBaseUrl(source);
      try {
        await loadScriptWithTimeout(`${resolvedBase}hands.js`, 8000);
        if (typeof window.Hands === 'function') {
          this.loadedBaseUrl = resolvedBase;
          return resolvedBase;
        }
      } catch {
        // 尝试下一个来源
      }
    }
    return null;
  }

  _loopMediaPipe() {
    if (!this.running || this.mode !== 'mediapipe') return;
    const step = async () => {
      if (!this.running || this.mode !== 'mediapipe') return;
      if (this.videoEl.readyState >= 2 && !this.inFlight && this.hands) {
        this.inFlight = true;
        try {
          await this.hands.send({ image: this.videoEl });
        } catch {
          // 忽略单帧异常
        } finally {
          this.inFlight = false;
        }
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  _handleMediaPipeResults(results) {
    if (!this.running) return;
    const ctx = this.overlayCtx;
    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const landmarksList = results.multiHandLandmarks || [];
    if (!landmarksList.length) {
      this.onUpdate({
        active: false,
        gesture: null,
        handCount: 0,
      });
      return;
    }

    // 绘制镜像金色骨架
    for (const lm of landmarksList) {
      this._drawGoldenSkeleton(ctx, lm, w, h);
    }

    // 主手分类与平滑
    const primary = landmarksList[0];
    const { gesture, pinchRatio } = this._classifyHand(primary);

    this.voteHistory.push(gesture);
    if (this.voteHistory.length > 6) this.voteHistory.shift();
    const counts = {};
    for (const g of this.voteHistory) {
      counts[g] = (counts[g] || 0) + 1;
      if (counts[g] >= 4) {
        this.stableGesture = g;
      }
    }

    // 镜像水平坐标 (1 - x)
    const centerRawX = 1 - primary[9].x;
    const centerRawY = primary[9].y;
    const tipRawX = 1 - primary[8].x;
    const tipRawY = primary[8].y;

    this.smoothHandX += (centerRawX - this.smoothHandX) * 0.28;
    this.smoothHandY += (centerRawY - this.smoothHandY) * 0.28;
    this.smoothPointerX += (tipRawX - this.smoothPointerX) * 0.35;
    this.smoothPointerY += (tipRawY - this.smoothPointerY) * 0.35;
    this.smoothPinch += (pinchRatio - this.smoothPinch) * 0.3;

    let twoHandDistance = null;
    if (landmarksList.length >= 2) {
      const h1 = landmarksList[0][9];
      const h2 = landmarksList[1][9];
      const d = Math.hypot(h1.x - h2.x, h1.y - h2.y);
      this.smoothTwoHand =
        this.smoothTwoHand === null ? d : this.smoothTwoHand + (d - this.smoothTwoHand) * 0.25;
      twoHandDistance = this.smoothTwoHand;
    } else {
      this.smoothTwoHand = null;
    }

    this.onUpdate({
      active: true,
      gesture: this.stableGesture,
      handCount: landmarksList.length,
      x: this.smoothHandX,
      y: this.smoothHandY,
      pointerX: this.smoothPointerX,
      pointerY: this.smoothPointerY,
      pinchRatio: this.smoothPinch,
      twoHandDistance,
    });
  }

  _classifyHand(lm) {
    const wrist = lm[0];
    const palmSize = Math.max(0.04, dist2D(wrist, lm[9]));

    const fingerExtended = (tipIdx, pipIdx) =>
      dist2D(wrist, lm[tipIdx]) > dist2D(wrist, lm[pipIdx]) * 1.12;

    const indexExt = fingerExtended(8, 6);
    const middleExt = fingerExtended(12, 10);
    const ringExt = fingerExtended(16, 14);
    const pinkyExt = fingerExtended(20, 18);

    const pinchDist = dist2D(lm[4], lm[8]) / palmSize;
    const indexMiddleSep = dist2D(lm[8], lm[12]) / palmSize;
    const thumbUp =
      lm[4].y < lm[2].y - palmSize * 0.22 &&
      dist2D(lm[4], lm[5]) > palmSize * 0.45;

    let gesture = 'fist';
    if (pinchDist < 0.36 && (middleExt || ringExt || pinkyExt)) {
      gesture = 'pinch';
    } else if (thumbUp && !indexExt && !middleExt && !ringExt && !pinkyExt) {
      gesture = 'thumbs_up';
    } else if (indexExt && middleExt && ringExt && pinkyExt) {
      gesture = 'open';
    } else if (indexExt && middleExt && !ringExt && !pinkyExt && indexMiddleSep > 0.24) {
      gesture = 'victory';
    } else if (indexExt && !middleExt && !ringExt && !pinkyExt) {
      gesture = 'point';
    } else {
      gesture = 'fist';
    }

    return { gesture, pinchRatio: pinchDist };
  }

  _drawGoldenSkeleton(ctx, lm, w, h) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(255, 219, 128, 0.86)';
    ctx.shadowColor = 'rgba(255, 200, 85, 0.85)';
    ctx.shadowBlur = 8;
    ctx.lineWidth = 2.2;

    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = lm[a];
      const pb = lm[b];
      ctx.beginPath();
      ctx.moveTo((1 - pa.x) * w, pa.y * h);
      ctx.lineTo((1 - pb.x) * w, pb.y * h);
      ctx.stroke();
    }

    const tips = new Set([4, 8, 12, 16, 20]);
    for (let i = 0; i < lm.length; i++) {
      const p = lm[i];
      const px = (1 - p.x) * w;
      const py = p.y * h;
      ctx.beginPath();
      ctx.arc(px, py, tips.has(i) ? 4.2 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = tips.has(i) ? '#fff6d6' : '#f4c057';
      ctx.fill();
    }
    ctx.restore();
  }

  _loopOfflineFallback() {
    if (!this.running || this.mode !== 'offline_fallback') return;
    const step = () => {
      if (!this.running || this.mode !== 'offline_fallback') return;
      if (this.videoEl.readyState >= 2) {
        this._processOfflineFrame();
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  _processOfflineFrame() {
    const ow = this.offCanvas.width;
    const oh = this.offCanvas.height;
    this.offCtx.drawImage(this.videoEl, 0, 0, ow, oh);
    const img = this.offCtx.getImageData(0, 0, ow, oh).data;
    const gray = new Uint8Array(ow * oh);

    let sumX = 0;
    let sumY = 0;
    let weightSum = 0;

    for (let y = 0; y < oh; y++) {
      for (let x = 0; x < ow; x++) {
        const idx = y * ow + x;
        const p = idx * 4;
        const r = img[p];
        const g = img[p + 1];
        const b = img[p + 2];
        const luma = (r * 0.3 + g * 0.59 + b * 0.11) | 0;
        gray[idx] = luma;

        // 简单肤色/运动区域检测
        const isSkin = r > 90 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 12;
        const motion = this.prevGray ? Math.abs(luma - this.prevGray[idx]) : 0;
        if (isSkin || motion > 24) {
          const w = motion > 24 ? 1.5 : 0.7;
          sumX += (1 - x / ow) * w;
          sumY += (y / oh) * w;
          weightSum += w;
        }
      }
    }
    this.prevGray = gray;

    const ctx = this.overlayCtx;
    const cw = this.overlayCanvas.width;
    const ch = this.overlayCanvas.height;
    ctx.clearRect(0, 0, cw, ch);

    if (weightSum < 28) {
      this.onUpdate({ active: false, gesture: null, handCount: 0 });
      return;
    }

    const cx = sumX / weightSum;
    const cy = sumY / weightSum;
    this.smoothHandX += (cx - this.smoothHandX) * 0.25;
    this.smoothHandY += (cy - this.smoothHandY) * 0.25;

    const areaFrac = weightSum / (ow * oh);
    const gesture = areaFrac > 0.22 ? 'open' : 'fist';

    // 在画面上绘制光环指示追踪重心
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 220, 130, 0.85)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(this.smoothHandX * cw, this.smoothHandY * ch, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    this.onUpdate({
      active: true,
      gesture,
      handCount: 1,
      x: this.smoothHandX,
      y: this.smoothHandY,
      pointerX: this.smoothHandX,
      pointerY: this.smoothHandY,
      pinchRatio: 1.0,
      twoHandDistance: null,
    });
  }
}
