import { TreeEngine } from './treeEngine.js';
import { GestureTracker } from './gestureTracker.js';
import { AudioEngine } from './audioEngine.js';
import { THEMES } from './themes.js';
import { imageFileToOrbCanvas } from './orbTextures.js';

const GESTURE_LABELS = {
  fist: '✊ 凝聚圣诞树',
  open: '🖐 星河绽放',
  pinch: '🤏 拾取记忆球',
  point: '☝️ 魔法星轨',
  victory: '✌️ 切换主题',
  thumbs_up: '👍 礼花瑞雪',
};

const canvas = document.getElementById('scene');
const themePill = document.getElementById('theme-pill');
const modePill = document.getElementById('mode-pill');
const toastEl = document.getElementById('toast');

const btnCamera = document.getElementById('btn-camera');
const btnCameraLabel = document.getElementById('btn-camera-label');
const btnUpload = document.getElementById('btn-upload');
const photoInput = document.getElementById('photo-input');
const btnTheme = document.getElementById('btn-theme');
const btnSound = document.getElementById('btn-sound');
const btnGuide = document.getElementById('btn-guide');
const btnClean = document.getElementById('btn-clean');
const btnRestoreHud = document.getElementById('btn-restore-hud');

const guidePanel = document.getElementById('guide-panel');
const btnCloseGuide = document.getElementById('btn-close-guide');

const pipBox = document.getElementById('pip-box');
const videoEl = document.getElementById('webcam');
const overlayCanvas = document.getElementById('hand-overlay');
const pipBadge = document.getElementById('pip-gesture-badge');

const dockButtons = Array.from(document.querySelectorAll('.dock-btn'));

const engine = new TreeEngine(canvas);
const audio = new AudioEngine();

let currentGesture = 'fist';
let toastTimer = null;
let lastVictoryAt = 0;
let lastThumbsAt = 0;

function showToast(msg, duration = 2200) {
  toastEl.textContent = msg;
  toastEl.classList.add('visible');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove('visible');
  }, duration);
}

function syncThemeBadge(theme) {
  themePill.textContent = theme.name;
  document.documentElement.style.setProperty('--accent', theme.accentCss);
}

function setActiveDock(gesture) {
  for (const btn of dockButtons) {
    btn.classList.toggle('active', btn.dataset.gesture === gesture);
  }
}

function applyGestureAction(gesture, fromCamera = false) {
  const now = performance.now();

  if (gesture === 'victory') {
    if (fromCamera && now - lastVictoryAt < 1200) return;
    lastVictoryAt = now;
    const next = engine.nextTheme();
    syncThemeBadge(next);
    audio.playThemeSwitch();
    showToast(`已切换至「${next.name}」主题`);
    setActiveDock('victory');
    return;
  }

  if (gesture === 'thumbs_up') {
    if (fromCamera && now - lastThumbsAt < 1200) return;
    lastThumbsAt = now;
    engine.triggerFireworks();
    audio.playFirework();
    showToast('🎆 节日礼花与旋风瑞雪已绽放');
    setActiveDock('thumbs_up');
    return;
  }

  if (gesture === 'pinch' && currentGesture === 'pinch' && !fromCamera) {
    // 再次点击“记忆球”时切换展示下一颗记忆球
    const idx = engine.cycleFocusedOrb();
    audio.playOrbFocus();
    showToast(`✨ 正在展示第 ${idx + 1} 颗记忆球`);
    return;
  }

  if (gesture !== currentGesture || !fromCamera) {
    currentGesture = gesture;
    engine.setGestureState(gesture);
    setActiveDock(gesture);
    audio.playGestureChime(gesture);
    if (!fromCamera) {
      showToast(GESTURE_LABELS[gesture] || gesture, 1500);
    }
  }
}

const tracker = new GestureTracker({
  videoEl,
  overlayCanvas,
  onStatusChange: (status, message) => {
    if (status === 'mediapipe') {
      modePill.textContent = 'AI 手势追踪中';
      showToast(message);
    } else if (status === 'offline_fallback') {
      modePill.textContent = '离线摄像头追踪';
      showToast(message, 2800);
    } else if (status === 'idle') {
      modePill.textContent = '鼠标 / 触控模式';
    } else if (status === 'error') {
      modePill.textContent = '鼠标 / 触控模式';
      showToast(message, 3000);
    } else if (message) {
      showToast(message, 1800);
    }
  },
  onUpdate: (data) => {
    if (!data.active) {
      engine.setHandControl({ active: false });
      pipBadge.textContent = '请将手掌放入取景框';
      return;
    }

    engine.setHandControl({
      active: true,
      x: data.x,
      y: data.y,
      pinchRatio: data.pinchRatio,
      twoHandDistance: data.twoHandDistance,
      pointerX: data.pointerX,
      pointerY: data.pointerY,
    });

    if (data.gesture) {
      pipBadge.textContent = GESTURE_LABELS[data.gesture] || data.gesture;
      applyGestureAction(data.gesture, true);
    }
  },
});

// 摄像头开关
btnCamera.addEventListener('click', async () => {
  audio.unlock();
  if (tracker.isRunning()) {
    tracker.stop();
    pipBox.classList.add('hidden');
    btnCamera.classList.remove('active');
    btnCameraLabel.textContent = '开启手势摄像头';
    return;
  }

  btnCamera.disabled = true;
  btnCameraLabel.textContent = '启动中…';
  try {
    await tracker.start();
    pipBox.classList.remove('hidden');
    btnCamera.classList.add('active');
    btnCameraLabel.textContent = '关闭手势摄像头';
  } catch {
    pipBox.classList.add('hidden');
    btnCamera.classList.remove('active');
    btnCameraLabel.textContent = '开启手势摄像头';
  } finally {
    btnCamera.disabled = false;
  }
});

// 上传照片填充金色记忆球
btnUpload.addEventListener('click', () => {
  audio.unlock();
  photoInput.click();
});

photoInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (!files.length) return;
  try {
    const canvases = await Promise.all(files.slice(0, 8).map(imageFileToOrbCanvas));
    engine.setOrbCanvases(canvases);
    audio.playOrbFocus();
    showToast(`🖼️ 已将 ${canvases.length} 张照片放入悬浮金色记忆球！捏合手势可放大查看`, 3200);
  } catch {
    showToast('部分图片读取失败，请尝试常见 JPG/PNG 格式');
  } finally {
    photoInput.value = '';
  }
});

// 主题、音效、指南、纯净模式
btnTheme.addEventListener('click', () => {
  audio.unlock();
  applyGestureAction('victory', false);
});

btnSound.addEventListener('click', () => {
  const nextState = !audio.isEnabled();
  audio.setEnabled(nextState);
  if (nextState) audio.unlock();
  btnSound.textContent = nextState ? '🔔 音效: 开' : '🔕 音效: 关';
  showToast(nextState ? '已开启节日八音盒音效' : '已静音');
});

btnGuide.addEventListener('click', () => {
  guidePanel.classList.toggle('hidden');
});

btnCloseGuide.addEventListener('click', () => {
  guidePanel.classList.add('hidden');
});

function toggleCleanMode() {
  const clean = document.body.classList.toggle('clean-mode');
  btnRestoreHud.classList.toggle('hidden', !clean);
  if (clean) guidePanel.classList.add('hidden');
}

btnClean.addEventListener('click', toggleCleanMode);
btnRestoreHud.addEventListener('click', toggleCleanMode);

// 底部手势交互按钮
for (const btn of dockButtons) {
  btn.addEventListener('click', () => {
    audio.unlock();
    applyGestureAction(btn.dataset.gesture, false);
  });
}

// 鼠标与触控视角交互
let dragging = false;
let lastPtrX = 0;
let lastPtrY = 0;
let pinchStartDist = null;

canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  dragging = true;
  lastPtrX = e.clientX;
  lastPtrY = e.clientY;
});

window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastPtrX;
  const dy = e.clientY - lastPtrY;
  lastPtrX = e.clientX;
  lastPtrY = e.clientY;
  engine.nudgeRotation(dx * 0.0065, dy * 0.005);
});

window.addEventListener('pointerup', () => {
  dragging = false;
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    engine.nudgeZoom(e.deltaY * 0.0008);
  },
  { passive: false }
);

canvas.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (pinchStartDist !== null) {
        engine.nudgeZoom((pinchStartDist - d) * 0.004);
      }
      pinchStartDist = d;
    }
  },
  { passive: true }
);

canvas.addEventListener('touchend', () => {
  pinchStartDist = null;
});

// 键盘快捷键
window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const key = e.key.toLowerCase();
  if (key === '1') applyGestureAction('fist', false);
  else if (key === '2') applyGestureAction('open', false);
  else if (key === '3') applyGestureAction('pinch', false);
  else if (key === '4') applyGestureAction('point', false);
  else if (key === '5' || key === 't') applyGestureAction('victory', false);
  else if (key === '6') applyGestureAction('thumbs_up', false);
  else if (key === ' ') {
    e.preventDefault();
    applyGestureAction(currentGesture === 'open' ? 'fist' : 'open', false);
  } else if (key === 'p') {
    const idx = engine.cycleFocusedOrb();
    audio.playOrbFocus();
    showToast(`✨ 切换至第 ${idx + 1} 颗记忆球`);
  } else if (key === 'm') {
    btnSound.click();
  } else if (key === 'h') {
    toggleCleanMode();
  }
});

window.addEventListener('resize', () => engine.resize());

// 启动渲染
syncThemeBadge(THEMES[0]);
engine.start();
