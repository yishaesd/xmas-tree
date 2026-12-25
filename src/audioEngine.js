/**
 * 纯 Web Audio API 节日八音盒/风铃音效引擎（零外部音频文件）
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
  }

  unlock() {
    if (!this.enabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // 忽略浏览器音频限制错误
    }
  }

  _playTone(freq, delay = 0, duration = 0.55, volume = 0.08, type = 'triangle') {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const overGain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    overGain.gain.setValueAtTime(0.0001, now);
    overGain.gain.exponentialRampToValueAtTime(volume * 0.28, now + 0.015);
    overGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.65);

    osc.connect(gain);
    overtone.connect(overGain);
    gain.connect(this.ctx.destination);
    overGain.connect(this.ctx.destination);

    osc.start(now);
    overtone.start(now);
    osc.stop(now + duration + 0.02);
    overtone.stop(now + duration + 0.02);
  }

  playGestureChime(gesture) {
    switch (gesture) {
      case 'fist':
        // 凝聚和弦 (C5 - E5 - G5)
        this._playTone(523.25, 0.0, 0.55, 0.07);
        this._playTone(659.25, 0.07, 0.6, 0.07);
        this._playTone(783.99, 0.14, 0.75, 0.08);
        break;
      case 'open':
        // 星河扩散琶音
        this._playTone(587.33, 0.0, 0.5, 0.06, 'sine');
        this._playTone(783.99, 0.06, 0.55, 0.065, 'sine');
        this._playTone(987.77, 0.12, 0.65, 0.07, 'sine');
        this._playTone(1174.66, 0.18, 0.85, 0.07, 'sine');
        break;
      case 'pinch':
        this.playOrbFocus();
        break;
      case 'point':
        this._playTone(880.0, 0.0, 0.45, 0.06, 'sine');
        this._playTone(1318.5, 0.06, 0.55, 0.055, 'sine');
        break;
      case 'victory':
        this.playThemeSwitch();
        break;
      case 'thumbs_up':
        this.playFirework();
        break;
      default:
        break;
    }
  }

  playOrbFocus() {
    this._playTone(783.99, 0.0, 0.55, 0.07, 'sine');
    this._playTone(1046.5, 0.08, 0.8, 0.08, 'sine');
  }

  playThemeSwitch() {
    this._playTone(659.25, 0.0, 0.45, 0.065);
    this._playTone(880.0, 0.07, 0.5, 0.07);
    this._playTone(1046.5, 0.14, 0.65, 0.07);
  }

  playFirework() {
    const sparkleNotes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    sparkleNotes.forEach((freq, idx) => {
      this._playTone(freq, idx * 0.048, 0.62, 0.055, 'sine');
    });
  }
}
