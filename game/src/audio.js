// audio.js — fully synthesised WebAudio: engine hum tied to throttle,
// wind rush tied to airspeed, ring chime, touchdown thump, warning beep.
// No audio files, no network. Starts on first user gesture.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.lastBeep = 0;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // engine: two detuned saws through a lowpass, pitch follows throttle
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 620;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    this.engineOsc.connect(lp); this.engineOsc2.connect(g2); g2.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); this.engineOsc2.start();

    // wind: filtered noise, gain follows airspeed
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass';
    bp.frequency.value = 900; bp.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  update(p, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying && p.engineOn ? 52 + p.throttle * 88 : 0;
    this.engineOsc.frequency.setTargetAtTime(Math.max(30, rpm), t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(Math.max(30, rpm * 1.5 + 2), t, 0.08);
    this.engineGain.gain.setTargetAtTime(
      flying && p.engineOn ? 0.05 + p.throttle * 0.10 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(
      flying ? Math.min(0.16, Math.max(0, (p.speedKt - 45)) * 0.0016) : 0, t, 0.2);
  }

  tone(freq, dur, type = 'sine', vol = 0.16, when = 0, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  chime() { this.tone(880, 0.35, 'sine', 0.18); this.tone(1318, 0.5, 'sine', 0.16, 0.09); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.18, i * 0.13));
  }
  thump(hard) {
    this.tone(hard ? 70 : 95, 0.32, 'sine', hard ? 0.4 : 0.22, 0, 42);
    if (hard) this.tone(180, 0.2, 'square', 0.08, 0.02, 60);
  }
  click() { this.tone(1250, 0.06, 'square', 0.06); }
  warnBeep(now) {
    if (now - this.lastBeep < 0.85) return;
    this.lastBeep = now;
    this.tone(1560, 0.14, 'square', 0.07);
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
