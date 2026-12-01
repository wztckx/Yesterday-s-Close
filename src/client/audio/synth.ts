class ChronoSynth {
  private ctx: AudioContext | null = null;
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

  public playTickReverse() {
    this.tone(540, 0.08, 'triangle', 0.045, 360);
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

  /** Heavy TENET metallic turnstile vault door rumble + hydraulic airlock seal */
  public playTurnstileDoor(inverted = true) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Sub-bass heavy steel drum rotation rumble
    const rumble = ctx.createOscillator();
    const rumbleGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(160, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 1.35);

    rumble.type = 'sawtooth';
    rumble.frequency.setValueAtTime(inverted ? 62 : 48, now);
    rumble.frequency.exponentialRampToValueAtTime(inverted ? 36 : 74, now + 1.35);

    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(0.09, now + 0.16);
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);

    rumble.connect(filter);
    filter.connect(rumbleGain);
    rumbleGain.connect(ctx.destination);
    rumble.start(now);
    rumble.stop(now + 1.45);

    // 2. Metallic lock clunk at start & pneumatic hiss release at peak open
    this.tone(140, 0.09, 'square', 0.045, 58);
    setTimeout(() => {
      this.tone(inverted ? 320 : 240, 0.14, 'triangle', 0.04, inverted ? 160 : 420);
    }, 520);
  }
}

export const synth = new ChronoSynth();
