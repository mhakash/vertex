/**
 * Procedural sound with the Web Audio API — no audio files.
 * Everything is tuned to a major pentatonic scale so all sounds stay harmonic.
 */
const PENTA = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3];
const BASE = 220; // A3

export function scaleFreq(step: number, base = BASE): number {
  const oct = Math.floor(step / 5);
  const i = ((step % 5) + 5) % 5;
  return base * PENTA[i] * Math.pow(2, oct);
}

interface VoiceOpts {
  type?: OscillatorType;
  attack?: number;
  decay?: number;
  gain?: number;
  when?: number;
  send?: number;
}


export class Synth {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private send!: GainNode;
  private ambientTimer = 1.5;
  muted = false;
  ambientOn = true;
  volume = 0.7;

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.connect(ctx.destination);

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(comp);

      // Simple echo/space: feedback delay through a lowpass.
      this.send = ctx.createGain();
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.27;
      const fb = ctx.createGain();
      fb.gain.value = 0.38;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      const wet = ctx.createGain();
      wet.gain.value = 0.35;
      this.send.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(wet);
      wet.connect(this.master);

    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.05);
  }

  /** Pause audio when tab hidden. */
  suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  resume(): void {
    if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private voice(freq: number, o: VoiceOpts = {}): void {
    const ctx = this.ctx;
    if (!ctx || this.muted) return;
    const { type = 'sine', attack = 0.005, decay = 0.4, gain = 0.12, when = 0, send = 0.3 } = o;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    osc.connect(g);
    g.connect(this.master);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s);
      s.connect(this.send);
    }
    osc.start(t);
    osc.stop(t + attack + decay + 0.05);
  }

  // ───────────── game sounds ─────────────

  spark(): void {
    this.voice(scaleFreq(10 + rnd(3)), { decay: 0.18, gain: 0.08, send: 0.4 });
  }

  /** Tapping a shape on stage: bigger shapes sound deeper. */
  note(tier: number): void {
    this.voice(scaleFreq(14 - tier + rnd(3)), { type: 'triangle', decay: 0.6 + tier * 0.05, gain: 0.07 });
  }

  buildStart(tier: number): void {
    const r = Math.max(0, 9 - tier);
    this.voice(scaleFreq(r), { type: 'triangle', decay: 0.15, gain: 0.05, send: 0.1 });
    this.voice(scaleFreq(r + 2), { type: 'triangle', decay: 0.2, gain: 0.05, when: 0.07, send: 0.1 });
  }

  buildComplete(tier: number): void {
    const r = Math.max(0, 8 - tier);
    [0, 2, 5].forEach((step, i) => {
      this.voice(scaleFreq(r + step), { decay: 1.4, gain: 0.07, when: i * 0.05, send: 0.5 });
    });
    this.voice(scaleFreq(r + 10), { type: 'triangle', decay: 0.8, gain: 0.025, when: 0.15 });
  }

  sell(): void {
    [7, 5, 3].forEach((step, i) =>
      this.voice(scaleFreq(step), { type: 'sine', decay: 0.35, gain: 0.06, when: i * 0.06 }),
    );
  }

  reveal(): void {
    [10, 12, 14, 17].forEach((step, i) =>
      this.voice(scaleFreq(step), { decay: 0.9, gain: 0.035, when: i * 0.09, send: 0.6 }),
    );
  }

  theorem(): void {
    [0, 2, 4, 5, 7].forEach((step, i) =>
      this.voice(scaleFreq(step + 3), { decay: 1.8, gain: 0.05, when: i * 0.08, send: 0.6 }),
    );
  }

  error(): void {
    this.voice(110, { type: 'square', decay: 0.08, gain: 0.025, send: 0 });
  }

  /**
   * Generative ambience: sparse, soft pentatonic notes (no continuous tones).
   * Call every frame; `layers` = number of discovered forms (more = richer, denser).
   */
  ambient(dt: number, layers: number): void {
    if (!this.ctx || this.muted || !this.ambientOn || layers <= 0) return;
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    this.ambientTimer = (2.5 + Math.random() * 4) / (1 + layers * 0.2);

    // Range widens as more forms are discovered.
    const step = 5 + rnd(3 + layers * 2);
    const soft = { attack: 0.6, decay: 3.5, gain: 0.022, send: 0.8 };
    this.voice(scaleFreq(step), soft);
    // Occasionally a gentle harmony (a fifth/sixth above).
    if (layers >= 2 && Math.random() < 0.3) {
      this.voice(scaleFreq(step + 3), { ...soft, gain: 0.014, when: 0.35 + Math.random() * 0.4 });
    }
  }
}

function rnd(n: number): number {
  return Math.floor(Math.random() * n);
}
