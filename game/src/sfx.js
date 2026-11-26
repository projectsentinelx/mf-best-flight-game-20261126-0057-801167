// Sound, synthesised rather than sampled: a turbine that follows power and airspeed, wind that
// follows the same, and short cannon, gate and explosion hits. Nothing loads over the network.

export class Sfx {
  constructor() {
    this.ac = null;
    this.ready = false;
    this.enabled = true;
  }

  init() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ac = new AC();
      this.master = this.ac.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ac.destination);

      // Turbine: two detuned saws through a lowpass, plus a band of noise for the jet note.
      this.engineGain = this.ac.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineFilter = this.ac.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 700;
      this.engineFilter.Q.value = 0.8;
      this.oscA = this.ac.createOscillator();
      this.oscA.type = 'sawtooth';
      this.oscA.frequency.value = 92;
      this.oscB = this.ac.createOscillator();
      this.oscB.type = 'square';
      this.oscB.frequency.value = 47;
      const bGain = this.ac.createGain();
      bGain.gain.value = 0.35;
      this.oscA.connect(this.engineFilter);
      this.oscB.connect(bGain).connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain).connect(this.master);
      this.oscA.start();
      this.oscB.start();

      // Wind: looped white noise through a bandpass, scaled with airspeed.
      const len = this.ac.sampleRate * 2;
      const buf = this.ac.createBuffer(1, len, this.ac.sampleRate);
      const data = buf.getChannelData(0);
      let seed = 12345;
      for (let i = 0; i < len; i++) {
        seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
        data[i] = (seed / 0x7fffffff) * 2 - 1;
      }
      this.noise = this.ac.createBufferSource();
      this.noise.buffer = buf;
      this.noise.loop = true;
      this.windFilter = this.ac.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 900;
      this.windFilter.Q.value = 0.6;
      this.windGain = this.ac.createGain();
      this.windGain.gain.value = 0;
      this.noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
      this.noise.start();
      this.ready = true;
    } catch {
      this.enabled = false;
    }
  }

  resume() {
    this.init();
    if (this.ac && this.ac.state === 'suspended') this.ac.resume();
  }

  update(throttle, speed, alive) {
    if (!this.ready || !this.enabled) return;
    const t = this.ac.currentTime;
    const power = alive ? 0.10 + throttle * 0.26 : 0.0;
    this.engineGain.gain.setTargetAtTime(power, t, 0.15);
    this.oscA.frequency.setTargetAtTime(78 + throttle * 96 + speed * 0.18, t, 0.2);
    this.oscB.frequency.setTargetAtTime(41 + throttle * 40, t, 0.25);
    this.engineFilter.frequency.setTargetAtTime(420 + throttle * 1500, t, 0.2);
    this.windGain.gain.setTargetAtTime(alive ? Math.min(0.16, speed * 0.00055) : 0, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(500 + speed * 4, t, 0.3);
  }

  tone(freq, dur, type, gain, slide = 0) {
    const t = this.ac.currentTime;
    const o = this.ac.createOscillator();
    const g = this.ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  noiseBurst(dur, freq, gain) {
    const t = this.ac.currentTime;
    const src = this.ac.createBufferSource();
    src.buffer = this.noise.buffer;
    const f = this.ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(80, freq * 0.25), t + dur);
    const g = this.ac.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ready || !this.enabled) return;
    if (name === 'cannon') {
      this.noiseBurst(0.09, 1400, 0.32);
      this.tone(160, 0.08, 'square', 0.14, -60);
    } else if (name === 'gate') {
      this.tone(880, 0.16, 'triangle', 0.16, 220);
      this.tone(1320, 0.22, 'sine', 0.09, 120);
    } else if (name === 'boom') {
      this.noiseBurst(0.75, 700, 0.5);
      this.tone(74, 0.5, 'sine', 0.24, -34);
    } else if (name === 'touchdown') {
      this.noiseBurst(0.22, 380, 0.3);
    } else if (name === 'warn') {
      this.tone(420, 0.18, 'square', 0.10, 0);
    }
  }
}
