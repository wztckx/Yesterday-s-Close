class ChronoSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private tickPhase = 0; // Alternates 0 (Tick) / 1 (Tock)
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.5);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private tone(freq: number, duration: number, type: OscillatorType, gainVal = 0.06, slideTo?: number) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  public playClick() {
    this.tone(720, 0.045, 'square', 0.035, 520);
  }

  /**
   * Solid mechanical pendulum clock Tick / Tock (alternating crisp wooden-brass escapement).
   * Used for lobby fast-forward, in-game reverse node stepping, and settlement causal replay.
   */
  public playClockEscapement(direction: 'cw' | 'ccw' = 'cw', intensity = 1, delaySec = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delaySec;

    const isTock = this.tickPhase % 2 === 1;
    this.tickPhase += 1;

    // 1. Crisp, bright metallic escapement impulse
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(4.8, t0);
    const clickFreq = isTock
      ? direction === 'cw' ? 2350 : 2100
      : direction === 'cw' ? 3150 : 2850;
    bp.frequency.setValueAtTime(clickFreq, t0);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(0.0001, t0);
    clickGain.gain.linearRampToValueAtTime(0.115 * intensity, t0 + 0.0025);
    clickGain.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.026);

    src.connect(bp);
    bp.connect(clickGain);
    clickGain.connect(ctx.destination);
    src.start(t0, Math.random() * 1.1, 0.04);

    // 2. Bright brass-wood clock case knock (clear Tick vs Tock contrast)
    const body = ctx.createOscillator();
    const bodyGain = ctx.createGain();
    body.type = 'triangle';
    const fStart = isTock ? 420 : 560;
    const fEnd = isTock ? 210 : 290;
    body.frequency.setValueAtTime(fStart, t0);
    body.frequency.exponentialRampToValueAtTime(fEnd, t0 + 0.032);

    bodyGain.gain.setValueAtTime(0.0001, t0);
    bodyGain.gain.linearRampToValueAtTime(0.088 * intensity, t0 + 0.0025);
    bodyGain.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.042);

    body.connect(bodyGain);
    bodyGain.connect(ctx.destination);
    body.start(t0);
    body.stop(t0 + 0.046);

    // 3. Clear brass escapement ring overtone (~12ms later)
    const settle = ctx.createOscillator();
    const settleGain = ctx.createGain();
    settle.type = 'sine';
    settle.frequency.setValueAtTime(isTock ? 1140 : 1460, t0 + 0.012);
    settleGain.gain.setValueAtTime(0.028 * intensity, t0 + 0.012);
    settleGain.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.032);
    settle.connect(settleGain);
    settleGain.connect(ctx.destination);
    settle.start(t0 + 0.012);
    settle.stop(t0 + 0.036);
  }

  /**
   * Mechanical mainspring wind-up ratchet burst (tightening brass teeth + casing resonance).
   * Used across all turnstile transitions to evoke winding/unwinding the clockwork lock.
   */
  public playClockWindUp(
    delaySec = 0,
    clicks = 9,
    stepSec = 0.062,
    direction: 'cw' | 'ccw' = 'cw',
    intensity = 1
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    for (let i = 0; i < clicks; i++) {
      // Slight natural acceleration/tension curve across the wind-up burst
      const progress = i / Math.max(1, clicks - 1);
      const t0 = ctx.currentTime + delaySec + i * stepSec;

      // Bright steel ratchet tooth snap
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(5.6, t0);
      const toothFreq =
        direction === 'cw'
          ? 2450 + progress * 1050
          : 3450 - progress * 980;
      bp.frequency.setValueAtTime(toothFreq, t0);

      const g = ctx.createGain();
      const env = (0.75 + 0.35 * Math.sin(progress * Math.PI)) * intensity;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.095 * env, t0 + 0.0025);
      g.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.028);

      src.connect(bp);
      bp.connect(g);
      g.connect(ctx.destination);
      src.start(t0, (i * 0.13) % 1.5, 0.036);

      // Spring-loaded pawl crisp brass click
      const pawl = ctx.createOscillator();
      const pawlGain = ctx.createGain();
      pawl.type = 'triangle';
      const basePitch = direction === 'cw' ? 580 + progress * 220 : 790 - progress * 210;
      pawl.frequency.setValueAtTime(basePitch, t0);
      pawl.frequency.exponentialRampToValueAtTime(basePitch * 0.56, t0 + 0.024);

      pawlGain.gain.setValueAtTime(0.052 * env, t0);
      pawlGain.gain.exponentialRampToValueAtTime(0.0006, t0 + 0.03);

      pawl.connect(pawlGain);
      pawlGain.connect(ctx.destination);
      pawl.start(t0);
      pawl.stop(t0 + 0.034);
    }
  }

  /** Used during reverse-time trading node steps (15:00 -> 09:30) */
  public playTickReverse() {
    this.playClockEscapement('ccw', 0.95);
  }

  /** Used during forward causality settlement replay (09:30 -> 15:00) */
  public playTickForward() {
    this.playClockEscapement('cw', 0.95);
  }

  /** Lobby clock acceleration Tick-Tock */
  public playClockTick(accelerated = false) {
    this.playClockEscapement('cw', accelerated ? 0.95 : 0.55);
  }

  public playNodeLock() {
    this.tone(420, 0.07, 'sine', 0.05, 640);
    setTimeout(() => this.tone(860, 0.09, 'triangle', 0.04), 55);
  }

  public playGlitchTear() {
    this.tone(180, 0.12, 'sawtooth', 0.055, 75);
    setTimeout(() => this.tone(920, 0.06, 'square', 0.03, 210), 40);
  }

  public playProfitChime() {
    this.tone(523.25, 0.1, 'triangle', 0.05);
    setTimeout(() => this.tone(659.25, 0.1, 'triangle', 0.05), 80);
    setTimeout(() => this.tone(783.99, 0.16, 'triangle', 0.055), 160);
  }

  public playParadoxLoss() {
    this.tone(310, 0.14, 'sawtooth', 0.05, 195);
    setTimeout(() => this.tone(185, 0.22, 'sawtooth', 0.05, 95), 110);
  }

  /**
   * Clear, resonant Big Ben / Westminster bronze bell strike.
   * Brighter C4 prime (261.6 Hz) anchored by a deep C3 bronze hum (130.8 Hz)
   * with open upper bronze overtones and crisp clapper ring.
   */
  public playBigBenStrike(delaySec = 0, volume = 1) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delaySec;

    // Resonant bright-yet-full bronze bell (prime C4 = 261.63 Hz, deep hum C3 = 130.81 Hz)
    const base = 261.63;
    const partials: Array<{ ratio: number; gain: number; decay: number }> = [
      { ratio: 0.5, gain: 0.19, decay: 3.4 },       // Full bronze hum (C3 ~130.8 Hz)
      { ratio: 0.502, gain: 0.10, decay: 3.1 },     // Warm low beating
      { ratio: 1.0, gain: 0.18, decay: 2.9 },       // Clear prime (C4 ~261.6 Hz)
      { ratio: 1.003, gain: 0.09, decay: 2.6 },     // Natural bell wall shimmer
      { ratio: 1.189, gain: 0.08, decay: 2.1 },     // Classic minor-third tierce
      { ratio: 1.498, gain: 0.072, decay: 1.85 },   // Bright fifth partial
      { ratio: 2.0, gain: 0.095, decay: 1.6 },      // Clear nominal octave (C5)
      { ratio: 2.505, gain: 0.045, decay: 1.1 },    // Upper bronze brilliance
      { ratio: 3.01, gain: 0.028, decay: 0.72 }     // Bell rim chime sparkle
    ];

    const lowShelf = ctx.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.setValueAtTime(180, t0);
    lowShelf.gain.setValueAtTime(4.5, t0);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(4200, t0);
    lp.frequency.exponentialRampToValueAtTime(1150, t0 + 3.0);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.92 * volume, t0);

    lowShelf.connect(lp);
    lp.connect(master);
    master.connect(ctx.destination);

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * p.ratio, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(p.gain, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0004, t0 + p.decay);
      osc.connect(g);
      g.connect(lowShelf);
      osc.start(t0);
      osc.stop(t0 + p.decay + 0.08);
    }

    // Solid bronze hammer strike body
    const impactOsc = ctx.createOscillator();
    const impactGain = ctx.createGain();
    impactOsc.type = 'triangle';
    impactOsc.frequency.setValueAtTime(196, t0);
    impactOsc.frequency.exponentialRampToValueAtTime(92, t0 + 0.12);
    impactGain.gain.setValueAtTime(0.16 * volume, t0);
    impactGain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.15);
    impactOsc.connect(impactGain);
    impactGain.connect(ctx.destination);
    impactOsc.start(t0);
    impactOsc.stop(t0 + 0.18);

    // Bright metallic clapper transient
    const clapper = ctx.createBufferSource();
    clapper.buffer = this.getNoiseBuffer(ctx);
    const clapperFilter = ctx.createBiquadFilter();
    clapperFilter.type = 'bandpass';
    clapperFilter.frequency.setValueAtTime(1450, t0);
    clapperFilter.Q.setValueAtTime(2.2, t0);
    const clapperGain = ctx.createGain();
    clapperGain.gain.setValueAtTime(0.10 * volume, t0);
    clapperGain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.075);
    clapper.connect(clapperFilter);
    clapperFilter.connect(clapperGain);
    clapperGain.connect(ctx.destination);
    clapper.start(t0, 0.1, 0.09);
  }

  /** Heavy curved turnstile door sliding on circular steel tracks */
  private playHeavyDoorSlide(delaySec: number, durationSec: number, closing: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delaySec;

    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);
    const trackFilter = ctx.createBiquadFilter();
    trackFilter.type = 'bandpass';
    trackFilter.Q.setValueAtTime(1.6, t0);
    trackFilter.frequency.setValueAtTime(closing ? 220 : 380, t0);
    trackFilter.frequency.exponentialRampToValueAtTime(closing ? 340 : 170, t0 + durationSec);

    const trackGain = ctx.createGain();
    trackGain.gain.setValueAtTime(0.0005, t0);
    trackGain.gain.linearRampToValueAtTime(0.075, t0 + durationSec * 0.25);
    trackGain.gain.linearRampToValueAtTime(0.058, t0 + durationSec * 0.78);
    trackGain.gain.exponentialRampToValueAtTime(0.0008, t0 + durationSec);

    src.connect(trackFilter);
    trackFilter.connect(trackGain);
    trackGain.connect(ctx.destination);
    src.start(t0, Math.random() * 0.6, durationSec + 0.05);

    const sub = ctx.createOscillator();
    const subFilter = ctx.createBiquadFilter();
    subFilter.type = 'lowpass';
    subFilter.frequency.setValueAtTime(115, t0);
    const subGain = ctx.createGain();

    sub.type = 'sawtooth';
    sub.frequency.setValueAtTime(closing ? 54 : 42, t0);
    sub.frequency.exponentialRampToValueAtTime(closing ? 36 : 58, t0 + durationSec);

    subGain.gain.setValueAtTime(0.0005, t0);
    subGain.gain.linearRampToValueAtTime(0.065, t0 + durationSec * 0.28);
    subGain.gain.exponentialRampToValueAtTime(0.0008, t0 + durationSec);

    sub.connect(subFilter);
    subFilter.connect(subGain);
    subGain.connect(ctx.destination);
    sub.start(t0);
    sub.stop(t0 + durationSec + 0.04);
  }

  /** Heavy metallic deadbolt lock engagement thud */
  private playBoltLatch(delaySec: number, heavy = true) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delaySec;

    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(heavy ? 122 : 185, t0);
    thud.frequency.exponentialRampToValueAtTime(heavy ? 40 : 82, t0 + 0.16);
    thudGain.gain.setValueAtTime(0.001, t0);
    thudGain.gain.linearRampToValueAtTime(heavy ? 0.15 : 0.085, t0 + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.19);
    thud.connect(thudGain);
    thudGain.connect(ctx.destination);
    thud.start(t0);
    thud.stop(t0 + 0.2);

    const clank = ctx.createOscillator();
    const clankGain = ctx.createGain();
    clank.type = 'triangle';
    clank.frequency.setValueAtTime(heavy ? 420 : 640, t0);
    clank.frequency.exponentialRampToValueAtTime(heavy ? 175 : 310, t0 + 0.065);
    clankGain.gain.setValueAtTime(heavy ? 0.055 : 0.038, t0);
    clankGain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.07);
    clank.connect(clankGain);
    clankGain.connect(ctx.destination);
    clank.start(t0);
    clank.stop(t0 + 0.08);
  }

  /**
   * Turnstile transition audio:
   * - Mechanical wind-up ratchet on ALL transitions
   * - Heavy curved door slide & deadbolt latch
   * - Deep Big Ben cathedral bell ONLY on opening/closing bookend transitions (withBell = true)
   */
  public playTurnstileLock(
    mode: 'close-cw' | 'open-ccw' | 'seal-then-open-ccw' | 'flip-cw',
    withBell = false
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (mode === 'close-cw') {
      this.playHeavyDoorSlide(0.05, 0.92, true);
      this.playClockWindUp(0.12, 11, 0.068, 'cw', 0.95);
      this.playBoltLatch(0.96, true);
      if (withBell) this.playBigBenStrike(0.98, 1.0);
    } else if (mode === 'open-ccw') {
      this.playBoltLatch(0.12, false);
      this.playHeavyDoorSlide(0.22, 1.05, false);
      this.playClockWindUp(0.28, 11, 0.072, 'ccw', 0.95);
      if (withBell) this.playBigBenStrike(0.25, 0.9);
    } else if (mode === 'seal-then-open-ccw') {
      // Part 1: CW heavy close + wind-up + bolt latch (+ opening Big Ben bell if opening)
      this.playHeavyDoorSlide(0.04, 0.78, true);
      this.playClockWindUp(0.08, 9, 0.068, 'cw', 0.92);
      this.playBoltLatch(0.82, true);
      if (withBell) this.playBigBenStrike(0.84, 1.0);

      // Part 2: CCW unlock + reverse wind-up + curved door open
      this.playBoltLatch(1.18, false);
      this.playHeavyDoorSlide(1.24, 0.88, false);
      this.playClockWindUp(1.28, 10, 0.068, 'ccw', 0.92);
    } else {
      // flip-cw: forward causality resume
      this.playHeavyDoorSlide(0.08, 0.94, false);
      this.playClockWindUp(0.14, 10, 0.072, 'cw', 0.95);
      this.playBoltLatch(1.02, false);
    }
  }

  /** Legacy alias kept for compatibility */
  public playTurnstileDoor(inverted = true) {
    this.playTurnstileLock(inverted ? 'open-ccw' : 'flip-cw', false);
  }
}

export const synth = new ChronoSynth();
