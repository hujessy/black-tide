export class Soundscape {
  constructor() {
    this.volume = 0.65;
    this.muted = false;
    this.indoor = false;
  }
  init() {
    if (this.ctx) {
      this.ctx.resume().catch(() => {});
      return;
    }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const c = this.ctx;
      this.master = c.createGain();
      this.master.connect(c.destination);
      this.set();
      this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      let v = this.noise.getChannelData(0);
      for (let i = 0; i < v.length; i++) v[i] = Math.random() * 2 - 1;
      let rain = c.createBufferSource();
      rain.buffer = this.noise;
      rain.loop = true;
      this.rainFilter = c.createBiquadFilter();
      this.rainFilter.type = "lowpass";
      this.rainFilter.frequency.value = 2500;
      this.amb = c.createGain();
      this.amb.gain.value = 0.038;
      rain.connect(this.rainFilter).connect(this.amb).connect(this.master);
      rain.start();
    } catch {}
  }
  set() {
    if (this.master)
      this.master.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.04,
      );
  }
  weather(inside) {
    if (!this.ctx || this.indoor === inside) return;
    this.indoor = inside;
    this.rainFilter.frequency.setTargetAtTime(
      inside ? 520 : 2500,
      this.ctx.currentTime,
      0.45,
    );
    this.amb.gain.setTargetAtTime(
      inside ? 0.016 : 0.038,
      this.ctx.currentTime,
      0.4,
    );
  }
  burst(volume, duration, frequency, type = "lowpass", delay = 0) {
    if (!this.ctx) return;
    let c = this.ctx,
      t = c.currentTime + delay,
      s = c.createBufferSource(),
      f = c.createBiquadFilter(),
      g = c.createGain();
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = frequency;
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.75);
    s.stop(t + duration + 0.01);
  }
  tone(freq, end, dur, vol, delay = 0, type = "sine") {
    if (!this.ctx) return;
    let c = this.ctx,
      t = c.currentTime + delay,
      s = c.createOscillator(),
      g = c.createGain();
    s.type = type;
    s.frequency.setValueAtTime(freq, t);
    s.frequency.exponentialRampToValueAtTime(end, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(g).connect(this.master);
    s.start(t);
    s.stop(t + dur + 0.01);
  }
  shot(enemy = false) {
    let v = enemy ? 0.17 : 0.45;
    this.burst(v, 0.12, enemy ? 1200 : 6500);
    this.tone(enemy ? 95 : 145, 39, 0.15, v * 0.68);
    this.burst(v * 0.25, this.indoor ? 0.28 : 0.2, 950, "lowpass", 0.075);
    if (this.indoor) this.burst(v * 0.1, 0.22, 1300, "lowpass", 0.15);
  }
  reload() {
    this.burst(0.13, 0.12, 2100, "highpass");
    this.burst(0.18, 0.09, 3600, "highpass", 0.63);
    this.tone(370, 110, 0.09, 0.1, 1.18);
  }
  step() {
    this.burst(this.indoor ? 0.105 : 0.14, 0.16, this.indoor ? 420 : 1200);
    this.tone(74, 35, 0.09, 0.04);
  }
  ping() {
    this.tone(590, 590, 0.075, 0.085);
    this.tone(890, 890, 0.11, 0.065, 0.09);
  }
  hit() {
    this.burst(0.09, 0.08, 1600);
    this.tone(430, 220, 0.055, 0.055);
  }
}
