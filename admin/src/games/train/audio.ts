/**
 * Browser Web Audio synthesis of an Indian electric loco: dual-tone horn with room echo,
 * wheel/rail rumble, double-axle rail-joint clack, traction-motor whine + blower hum,
 * wind roar at speed, brake squeal and air hiss. No external audio assets are used
 * (royalty-free recordings can replace these later).
 */
export class TrainAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;

  private motorA: OscillatorNode | null = null;
  private motorB: OscillatorNode | null = null;
  private motorGain: GainNode | null = null;
  private blowerGain: GainNode | null = null;
  private rumbleGain: GainNode | null = null;
  private rumbleFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private squealGain: GainNode | null = null;

  private hornNodes: { oscs: OscillatorNode[]; gain: GainNode } | null = null;
  private hornBus: GainNode | null = null;

  private lastJointMeter = 0;
  private lastBrake = 0;
  private tunnelFactor = 0;
  public muted = false;

  public setTunnelEcho(factor: number): void {
    this.tunnelFactor = Math.max(0, Math.min(1, factor));
  }

  public ensureStarted(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    // master chain: gain -> compressor -> out
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(comp);
    comp.connect(ctx.destination);

    // looping brown-ish noise source used for rumble, wind, squeal and hiss
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5 + w * 0.15;
    }
    const noiseSrc = (): AudioBufferSourceNode => {
      const s = ctx.createBufferSource();
      s.buffer = this.noise!;
      s.loop = true;
      s.start();
      return s;
    };

    // wheel/rail rumble
    this.rumbleFilter = ctx.createBiquadFilter();
    this.rumbleFilter.type = 'lowpass';
    this.rumbleFilter.frequency.value = 180;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    noiseSrc().connect(this.rumbleFilter);
    this.rumbleFilter.connect(this.rumbleGain);
    this.rumbleGain.connect(this.master);

    // wind
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 600;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noiseSrc().connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);

    // brake squeal
    const sq = ctx.createBiquadFilter();
    sq.type = 'bandpass';
    sq.frequency.value = 3100;
    sq.Q.value = 8;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    noiseSrc().connect(sq);
    sq.connect(this.squealGain);
    this.squealGain.connect(this.master);

    // traction motor whine (two detuned tones) + blower fan hum
    this.motorA = ctx.createOscillator();
    this.motorB = ctx.createOscillator();
    this.motorA.type = 'triangle';
    this.motorB.type = 'sine';
    this.motorA.frequency.value = 90;
    this.motorB.frequency.value = 183;
    const mf = ctx.createBiquadFilter();
    mf.type = 'lowpass';
    mf.frequency.value = 1400;
    this.motorGain = ctx.createGain();
    this.motorGain.gain.value = 0;
    this.motorA.connect(mf);
    this.motorB.connect(mf);
    mf.connect(this.motorGain);
    this.motorGain.connect(this.master);
    this.motorA.start();
    this.motorB.start();

    const blower = ctx.createOscillator();
    blower.type = 'sawtooth';
    blower.frequency.value = 98;
    const bf = ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.value = 240;
    this.blowerGain = ctx.createGain();
    this.blowerGain.gain.value = 0.012;
    blower.connect(bf);
    bf.connect(this.blowerGain);
    this.blowerGain.connect(this.master);
    blower.start();

    // horn bus with a short echo (open-air reflection)
    this.hornBus = ctx.createGain();
    this.hornBus.gain.value = 1;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.23;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.hornBus.connect(this.master);
    this.hornBus.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.master);
  }

  public updateTelemetry(speedKmh: number, throttle: number, distanceMeters: number, serviceBrake = 0): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, now, 0.05);
    if (this.muted) return;

    const v = Math.min(speedKmh, 600);
    // traction motor: pitch follows speed, loudness follows throttle
    this.motorA!.frequency.setTargetAtTime(70 + v * 1.6 + throttle * 30, now, 0.1);
    this.motorB!.frequency.setTargetAtTime(150 + v * 3.1 + throttle * 55, now, 0.1);
    this.motorGain!.gain.setTargetAtTime(Math.min(0.07, throttle * 0.05 + (v > 3 ? 0.012 : 0)), now, 0.12);

    // rumble + wind (deepens resonantly inside mountain tunnels)
    const tunBoost = 1 + this.tunnelFactor * 0.55;
    this.rumbleFilter!.frequency.setTargetAtTime((120 + v * 1.6) * (1 + this.tunnelFactor * 0.8), now, 0.2);
    this.rumbleGain!.gain.setTargetAtTime(Math.min(0.65, (v / 260) * 0.55 * tunBoost), now, 0.2);
    this.windFilter!.frequency.setTargetAtTime((400 + v * 4) * (1 - this.tunnelFactor * 0.35), now, 0.2);
    this.windGain!.gain.setTargetAtTime(Math.min(0.35, (v / 380) ** 2 * 0.35), now, 0.25);

    // brake squeal at low speed with brake on, air hiss when released
    const squeal = serviceBrake > 0.25 && v > 3 && v < 60 ? Math.min(0.045, serviceBrake * 0.05 * (1 - v / 70)) : 0;
    this.squealGain!.gain.setTargetAtTime(squeal, now, 0.08);
    if (this.lastBrake > 0.3 && serviceBrake < 0.05) this.playHiss();
    this.lastBrake = serviceBrake;

    // rail joints every 26 m: a two-axle "ta-dak". At very high speed they blur into the rumble.
    if (v > 4 && v < 160 && Math.floor(distanceMeters / 26) !== Math.floor(this.lastJointMeter / 26)) {
      this.playClack(0.05 * (1 - v / 190));
      window.setTimeout(() => this.playClack(0.035 * (1 - v / 190)), Math.max(15, (2.6 / Math.max(1, v / 3.6)) * 1000));
    }
    this.lastJointMeter = distanceMeters;
  }

  public setHorn(active: boolean): void {
    this.ensureStarted();
    const ctx = this.ctx;
    if (!ctx || this.muted || !this.hornBus) return;

    if (active && !this.hornNodes) {
      const now = ctx.currentTime;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.2, now + 0.07);
      // formant-ish shaping for a brassy air-horn timbre
      const band = ctx.createBiquadFilter();
      band.type = 'peaking';
      band.frequency.value = 900;
      band.gain.value = 7;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      band.connect(lp);
      lp.connect(gain);
      gain.connect(this.hornBus);
      // Indian dual-tone: two horns a major third apart, each doubled with slight detune for beating
      const freqs: Array<[number, OscillatorType, number]> = [
        [311, 'sawtooth', 1], [313.6, 'sawtooth', 0.7], [392, 'sawtooth', 1], [394.5, 'square', 0.35], [622, 'sine', 0.25], [784, 'sine', 0.2],
      ];
      const oscs = freqs.map(([f, t, g]) => {
        const o = ctx.createOscillator();
        o.type = t;
        o.frequency.value = f;
        const og = ctx.createGain();
        og.gain.value = g * 0.5;
        o.connect(og);
        og.connect(band);
        o.start();
        return o;
      });
      // slight pitch droop at onset like a real air horn
      oscs.forEach((o, i) => {
        o.frequency.setValueAtTime(freqs[i][0] * 0.96, now);
        o.frequency.exponentialRampToValueAtTime(freqs[i][0], now + 0.12);
      });
      this.hornNodes = { oscs, gain };
    } else if (!active && this.hornNodes) {
      const { oscs, gain } = this.hornNodes;
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(0.0001, now, 0.09);
      window.setTimeout(() => {
        for (const o of oscs) {
          try { o.stop(); } catch { /* already stopped */ }
        }
      }, 450);
      this.hornNodes = null;
    }
  }

  private playClack(level: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || this.muted || level <= 0) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 3;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.07);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(now, Math.random() * 1.5, 0.09);
    // low thump
    const o = ctx.createOscillator();
    const og = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, now);
    o.frequency.exponentialRampToValueAtTime(45, now + 0.07);
    og.gain.setValueAtTime(level * 0.9, now);
    og.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    o.connect(og);
    og.connect(this.master);
    o.start(now);
    o.stop(now + 0.1);
  }

  private playHiss(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || this.muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 2.5;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0008, now);
    g.gain.linearRampToValueAtTime(0.07, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 1.1);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.master);
    src.start(now, Math.random(), 1.2);
  }

  /** Authentic metallic railway level-crossing warning bell chime. */
  public playCrossingBell(proximity01 = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted || proximity01 <= 0.05) return;
    const now = ctx.currentTime;
    for (const freq of [1280, 1920]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.055 * proximity01, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, now + 0.32);
      o.connect(g);
      g.connect(this.master);
      o.start(now);
      o.stop(now + 0.34);
    }
  }

  /** Cabin vigilance / warning alert tone for Level 1..4 hazard warnings. */
  public playWarningBeep(level: 1 | 2 | 3 | 4): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.muted) return;
    const now = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = level >= 3 ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime(level >= 3 ? 980 : level === 2 ? 740 : 580, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(level >= 3 ? 0.08 : 0.04, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0005, now + (level >= 3 ? 0.24 : 0.14));
    o.connect(g);
    g.connect(this.master);
    o.start(now);
    o.stop(now + 0.26);
  }

  /** Heavy metallic impact thud + air brake hose dump on railway collision. */
  public playCollisionImpact(severity01 = 0.8): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noise || this.muted) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, now);
    lp.frequency.exponentialRampToValueAtTime(80, now + 0.9);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.55 * Math.max(0.25, severity01), now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
    src.connect(lp);
    lp.connect(g);
    g.connect(this.master);
    src.start(now, 0, 1.2);
    this.playHiss();
  }

  public dispose(): void {
    this.setHorn(false);
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

const MUTE_PREF_KEY = 'irts_audio_muted_v1';

export function getSavedAudioMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTE_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSavedAudioMuted(muted: boolean): void {
  try {
    window.localStorage.setItem(MUTE_PREF_KEY, muted ? 'true' : 'false');
  } catch {
    /* ignore storage errors */
  }
}

/**
 * Optional cinematic intro reveal chime + soft railway ambience + distant WAP-7 horn.
 * Respects mute preference and browser autoplay policies (never forces or throws).
 * Returns a cleanup callback to stop playback cleanly if skipped/unmounted.
 */
export function playIntroRevealAudio(muted: boolean): () => void {
  if (muted || typeof window === 'undefined') return () => {};
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};

  let ctx: AudioContext | null = null;
  let closed = false;
  let timer: number | undefined;

  const stop = () => {
    closed = true;
    if (timer !== undefined) window.clearTimeout(timer);
    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
  };

  try {
    ctx = new AudioCtx();
    // Respect browser autoplay gating cleanly
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        /* wait for user gesture or ignore cleanly */
      });
    }
    if (ctx.state !== 'running') {
      stop();
      return () => {};
    }

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, now);
    master.gain.linearRampToValueAtTime(0.18, now + 0.35);
    master.gain.setValueAtTime(0.18, now + 2.1);
    master.gain.exponentialRampToValueAtTime(0.0005, now + 3.2);
    master.connect(ctx.destination);

    // 1. Soft atmospheric rail bed warm pad
    const pad = ctx.createOscillator();
    const padGain = ctx.createGain();
    pad.type = 'triangle';
    pad.frequency.setValueAtTime(98, now);
    pad.frequency.linearRampToValueAtTime(110, now + 1.8);
    padGain.gain.setValueAtTime(0.14, now);
    padGain.gain.exponentialRampToValueAtTime(0.001, now + 2.8);
    pad.connect(padGain);
    padGain.connect(master);
    pad.start(now);
    pad.stop(now + 2.85);

    // 2. Crisp logo reveal harmonic shimmer (C5 -> E5 -> G5)
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!ctx || closed) return;
      const t = now + 0.35 + i * 0.14;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.08, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 1.1);
      o.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 1.15);
    });

    // 3. Distant gentle WAP-7 dual-tone locomotive horn
    [311.13, 392.0].forEach((freq) => {
      if (!ctx || closed) return;
      const t = now + 1.1;
      const o = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(860, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.045, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0006, t + 1.25);
      o.connect(lp);
      lp.connect(g);
      g.connect(master);
      o.start(t);
      o.stop(t + 1.3);
    });

    timer = window.setTimeout(stop, 3400);
  } catch {
    stop();
  }

  return stop;
}
