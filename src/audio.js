// 《一分鐘王國》程序化音效 — Web Audio 合成，零音檔、離線可玩。
// 借用做法（查證 2026-12-28）：鐘聲用非諧和泛音列 + 各泛音獨立指數衰減
// （高泛音先消失），AudioContext 必須在使用者手勢後建立/resume。
// 來源：https://new.benhalpern.com/japachantingcounter/a-bell-sound-in-25-lines-of-web-audio-no-audio-files-3dlh
//       https://webaudio.tools/generators/bell （FM/非諧和泛音比例概念）
// 實作與參數為咕咪依本遊戲調校，未複製其程式碼。

const MUTE_KEY = "one-minute-kingdom-muted";

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambientNodes = null;
    try { this.muted = localStorage.getItem(MUTE_KEY) === "1"; } catch { this.muted = false; }
  }

  // 必須在 click/tap 等手勢中呼叫。
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      // 簡單殘響感：回授延遲（廣場石牆反射），不用 convolver 衝擊響應檔。
      const delay = this.ctx.createDelay(0.6);
      delay.delayTime.value = 0.16;
      const fb = this.ctx.createGain(); fb.gain.value = 0.28;
      const wet = this.ctx.createGain(); wet.gain.value = 0.18;
      const damp = this.ctx.createBiquadFilter();
      damp.type = "lowpass"; damp.frequency.value = 1800;
      this.master.connect(this.ctx.destination);
      this.master.connect(delay); delay.connect(damp); damp.connect(fb); fb.connect(delay);
      damp.connect(wet); wet.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
    return true;
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem(MUTE_KEY, m ? "1" : "0"); } catch {}
    if (this.master && this.ctx)
      this.master.gain.linearRampToValueAtTime(m ? 0 : 0.9, this.ctx.currentTime + 0.15);
  }

  // 非諧和泛音鐘聲。fundamental 越低越像大鐘；decay 秒。
  bell(fundamental = 196, gain = 0.32, decay = 3.6) {
    if (!this.ensure()) return;
    const ac = this.ctx, now = ac.currentTime;
    const partials = [
      { ratio: 0.5, amp: 0.55, dec: 1.0 },   // hum tone
      { ratio: 1.0, amp: 1.0, dec: 0.9 },
      { ratio: 1.19, amp: 0.5, dec: 0.55 },  // tierce
      { ratio: 1.5, amp: 0.42, dec: 0.5 },   // quint
      { ratio: 2.0, amp: 0.6, dec: 0.42 },   // nominal
      { ratio: 2.74, amp: 0.22, dec: 0.22 },
      { ratio: 3.76, amp: 0.12, dec: 0.13 },
      { ratio: 5.4, amp: 0.05, dec: 0.06 },
    ];
    for (const p of partials) {
      const osc = ac.createOscillator(), g = ac.createGain();
      osc.type = "sine";
      osc.frequency.value = fundamental * p.ratio * (1 + (Math.random() - 0.5) * 0.0012);
      const peak = Math.max(gain * p.amp, 0.0002);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(peak, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay * p.dec);
      osc.connect(g); g.connect(this.master);
      osc.start(now); osc.stop(now + decay * p.dec + 0.05);
    }
    this.noiseBurst(0.05, 2600, 0.05); // 鐘錘敲擊聲
  }

  warnBell() { this.bell(392, 0.14, 1.6); setTimeout(() => this.bell(392, 0.11, 1.4), 420); }
  resetBell() { this.bell(174.61, 0.38, 4.4); setTimeout(() => this.bell(130.81, 0.3, 4.8), 650); }
  gateBell() { [261.63, 329.63, 392, 523.25].forEach((f, i) =>
    setTimeout(() => this.bell(f, 0.2, 3.2), i * 340)); }

  tone(freq, { type = "sine", gain = 0.12, decay = 0.35, slideTo = null, delay = 0 } = {}) {
    if (!this.ensure()) return;
    const ac = this.ctx, now = ac.currentTime + delay;
    const osc = ac.createOscillator(), g = ac.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + decay);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(g); g.connect(this.master);
    osc.start(now); osc.stop(now + decay + 0.05);
  }

  click() { this.tone(740, { type: "triangle", gain: 0.05, decay: 0.08 }); }
  pickup() { this.tone(880, { gain: 0.09, decay: 0.22 }); this.tone(1318, { gain: 0.07, decay: 0.3, delay: 0.07 }); }
  gift() { [659.25, 783.99, 1046.5].forEach((f, i) =>
    this.tone(f, { type: "triangle", gain: 0.09, decay: 0.5, delay: i * 0.09 })); }
  promise() { this.tone(523.25, { type: "triangle", gain: 0.08, decay: 0.4 });
              this.tone(783.99, { type: "triangle", gain: 0.08, decay: 0.55, delay: 0.12 }); }
  lie() { this.tone(415, { type: "sine", gain: 0.07, decay: 0.5, slideTo: 370 }); }
  scare() { this.tone(98, { type: "sawtooth", gain: 0.1, decay: 0.55, slideTo: 65 });
            this.noiseBurst(0.18, 700, 0.05); }
  apologize() { this.tone(392, { type: "triangle", gain: 0.08, decay: 0.45 });
                this.tone(523.25, { type: "triangle", gain: 0.08, decay: 0.6, delay: 0.14 }); }

  noiseBurst(dur, freq, gain) {
    if (!this.ctx) return;
    const ac = this.ctx, now = ac.currentTime;
    const buf = ac.createBuffer(1, Math.ceil(ac.sampleRate * dur), ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ac.createBufferSource(); src.buffer = buf;
    const filter = ac.createBiquadFilter(); filter.type = "bandpass"; filter.frequency.value = freq;
    const g = ac.createGain(); g.gain.value = gain;
    src.connect(filter); filter.connect(g); g.connect(this.master);
    src.start(now);
  }

  // 環境音：低通噪聲（風/遠處市聲）+ 高頻細噪（噴泉水聲），緩慢起伏。
  startAmbient() {
    if (!this.ensure() || this.ambientNodes) return;
    const ac = this.ctx;
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { // 粉紅噪近似
      const white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06;
      data[i] = last * 3.2;
    }
    const mk = (type, freq, gainVal, lfoRate, lfoDepth) => {
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      const filter = ac.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
      const g = ac.createGain(); g.gain.value = gainVal;
      const lfo = ac.createOscillator(); lfo.frequency.value = lfoRate;
      const lfoGain = ac.createGain(); lfoGain.gain.value = lfoDepth;
      lfo.connect(lfoGain); lfoGain.connect(g.gain);
      src.connect(filter); filter.connect(g); g.connect(this.master);
      src.start(); lfo.start();
      return { src, lfo };
    };
    this.ambientNodes = [
      mk("lowpass", 420, 0.045, 0.07, 0.016),   // 風
      mk("bandpass", 3400, 0.012, 0.23, 0.004), // 噴泉水聲
    ];
  }
}
