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
  private lastPlayed = new Map<string, number>();
  muted = false;
  ambientOn = true;
  volume = 0.6;

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock(): void {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.connect(ctx.destination);

      // Gentle master lowpass: rounds off any brightness.
      const tone = ctx.createBiquadFilter();
      tone.type = 'lowpass';
      tone.frequency.value = 2600;
      tone.Q.value = 0.5;
      tone.connect(comp);

      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(tone);

      // Simple echo/space: feedback delay through a lowpass.
      this.send = ctx.createGain();
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.32;
      const fb = ctx.createGain();
      fb.gain.value = 0.4;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1600;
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
    // Soft attack by default: no clicky transients.
    const { type = 'sine', attack = 0.02, decay = 0.6, gain = 0.08, when = 0, send = 0.35 } = o;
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

  /** Rate-limit a sound so frequent events (automation) don't pile up. */
  private throttle(key: string, minGap: number): boolean {
    const now = this.ctx?.currentTime ?? 0;
    if (now - (this.lastPlayed.get(key) ?? -1) < minGap) return false;
    this.lastPlayed.set(key, now);
    return true;
  }

  /**
   * Map a shape tier (0..12) into a warm register: small shapes a bit higher,
   * big shapes deeper. Range ≈ 220–660 Hz.
   */
  private tierStep(tier: number): number {
    return Math.round(8 - (tier * 8) / 12);
  }

  // ───────────── game sounds (all sine, warm register) ─────────────

  spark(): void {
    if (!this.throttle('spark', 0.05)) return;
    this.voice(scaleFreq(7 + rnd(3)), { decay: 0.35, gain: 0.05, send: 0.45 });
  }

  /** Tapping a shape on stage. */
  note(tier: number): void {
    if (!this.throttle('note', 0.06)) return;
    this.voice(scaleFreq(this.tierStep(tier) + 2 + rnd(3)), { decay: 0.9, gain: 0.05, send: 0.5 });
  }

  /** Only played for player-initiated builds; automated ones stay silent. */
  buildStart(tier: number): void {
    if (!this.throttle('start', 0.15)) return;
    const r = this.tierStep(tier);
    this.voice(scaleFreq(r), { decay: 0.3, gain: 0.035, send: 0.2 });
    this.voice(scaleFreq(r + 2), { decay: 0.35, gain: 0.03, when: 0.08, send: 0.2 });
  }

  buildComplete(tier: number): void {
    if (!this.throttle('complete', 0.35)) return;
    const r = this.tierStep(tier) - 2;
    [0, 2, 4].forEach((step, i) => {
      this.voice(scaleFreq(r + step), { attack: 0.03, decay: 1.6, gain: 0.04, when: i * 0.06, send: 0.55 });
    });
    this.voice(scaleFreq(r + 7), { attack: 0.05, decay: 1.2, gain: 0.012, when: 0.2, send: 0.7 });
  }

  sell(): void {
    if (!this.throttle('sell', 0.12)) return;
    [6, 4, 2].forEach((step, i) => this.voice(scaleFreq(step), { decay: 0.5, gain: 0.04, when: i * 0.07 }));
  }

  reveal(): void {
    [5, 7, 9, 12].forEach((step, i) =>
      this.voice(scaleFreq(step), { attack: 0.05, decay: 1.4, gain: 0.03, when: i * 0.12, send: 0.65 }),
    );
  }

  skill(): void {
    [0, 2, 4, 5, 7].forEach((step, i) =>
      this.voice(scaleFreq(step), { attack: 0.04, decay: 2, gain: 0.035, when: i * 0.1, send: 0.65 }),
    );
  }

  /** A solved quest: a rising, bell-like arpeggio that settles on a soft chord. */
  questSolved(): void {
    if (!this.throttle('quest', 0.4)) return;
    [2, 4, 5, 7, 9].forEach((step, i) =>
      this.voice(scaleFreq(step), { attack: 0.03, decay: 1.6, gain: 0.04, when: i * 0.085, send: 0.7 }),
    );
    [4, 7, 9].forEach((step) => this.voice(scaleFreq(step), { attack: 0.25, decay: 2.4, gain: 0.022, when: 0.5, send: 0.8 }));
  }

  error(): void {
    if (!this.throttle('error', 0.25)) return;
    this.voice(scaleFreq(-3), { attack: 0.01, decay: 0.18, gain: 0.04, send: 0 });
  }

  /**
   * Generative ambience: sparse, soft pentatonic notes (no continuous tones).
   * Call every frame; `layers` = number of discovered forms. More forms widen
   * the range a little — but both range and density are capped to stay calm.
   */
  ambient(dt: number, layers: number): void {
    if (!this.ctx || this.muted || !this.ambientOn || layers <= 0) return;
    this.ambientTimer -= dt;
    if (this.ambientTimer > 0) return;
    const density = Math.min(layers, 5);
    this.ambientTimer = (3 + Math.random() * 4) / (1 + density * 0.15);

    const step = 2 + rnd(Math.min(9, 3 + layers)); // ≈ 250–750 Hz
    const soft = { attack: 0.8, decay: 4, gain: 0.02, send: 0.85 };
    this.voice(scaleFreq(step), soft);
    if (layers >= 2 && Math.random() < 0.3) {
      this.voice(scaleFreq(step - 3), { ...soft, gain: 0.012, when: 0.4 + Math.random() * 0.5 });
    }
  }
}

function rnd(n: number): number {
  return Math.floor(Math.random() * n);
}
