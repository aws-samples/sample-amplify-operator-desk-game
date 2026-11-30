// A tiny Web Audio chiptune engine. Music tempo follows the TEMPO knob.

const BASE_BPM = 132;

// Two-bar loop in A minor, 16th-note steps. 0 = rest. MIDI note numbers.
const LEAD = [
  69, 0, 72, 0, 76, 0, 72, 74, 76, 0, 79, 0, 76, 74, 72, 0, 69, 0, 72, 0, 74, 0, 71, 72, 69, 0, 67,
  0, 69, 0, 0, 0,
];
const BASS = [
  45, 0, 45, 0, 45, 0, 45, 0, 41, 0, 41, 0, 43, 0, 43, 0, 45, 0, 45, 0, 45, 0, 45, 0, 40, 0, 40, 0,
  43, 0, 44, 0,
];

function freq(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

export class ChipAudio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private nextStepTime = 0;
  private step = 0;
  private timer: number | null = null;
  tempo = 1;
  musicOn = true;

  /** Browsers only allow audio after a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === "suspended") void this.ctx.resume();
      return;
    }
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.35;
    this.master.connect(this.ctx.destination);
    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.musicOn ? 0.55 : 0;
    this.musicBus.connect(this.master);
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  setMusic(on: boolean): void {
    this.musicOn = on;
    if (this.ctx) this.musicBus.gain.setTargetAtTime(on ? 0.55 : 0, this.ctx.currentTime, 0.05);
  }

  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const stepDur = 60 / (BASE_BPM * this.tempo) / 4;
    while (this.nextStepTime < ctx.currentTime + 0.12) {
      const i = this.step % LEAD.length;
      if (LEAD[i])
        this.tone(freq(LEAD[i]), this.nextStepTime, stepDur * 1.6, "square", 0.07, this.musicBus);
      if (BASS[i])
        this.tone(freq(BASS[i]), this.nextStepTime, stepDur * 1.8, "triangle", 0.22, this.musicBus);
      if (i % 4 === 0) this.noise(this.nextStepTime, 0.04, 0.08, 6000, this.musicBus);
      this.nextStepTime += stepDur;
      this.step++;
    }
  }

  private tone(
    hz: number,
    at: number,
    dur: number,
    type: OscillatorType,
    vol: number,
    out: AudioNode,
    slideTo?: number,
  ): void {
    const ctx = this.ctx!;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g).connect(out);
    osc.start(at);
    osc.stop(at + dur + 0.02);
  }

  private noise(at: number, dur: number, vol: number, cutoff: number, out: AudioNode): void {
    const ctx = this.ctx!;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(filter).connect(g).connect(out);
    src.start(at);
  }

  sfx(
    name:
      | "jump"
      | "stomp"
      | "hurt"
      | "death"
      | "fax"
      | "faxOk"
      | "faxBad"
      | "boss"
      | "crown"
      | "win"
      | "quit"
      | "click"
      | "knob",
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = this.master;
    switch (name) {
      case "jump":
        this.tone(330, t, 0.12, "square", 0.08, o, 660);
        break;
      case "stomp":
        this.tone(200, t, 0.1, "square", 0.12, o, 80);
        this.noise(t, 0.06, 0.15, 2000, o);
        break;
      case "hurt":
        this.tone(160, t, 0.25, "sawtooth", 0.12, o, 60);
        break;
      case "death":
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, t + i * 0.12, 0.14, "square", 0.1, o));
        break;
      case "fax":
        // Handshake screech, then the print head.
        this.tone(1300, t, 0.25, "sine", 0.06, o, 2100);
        this.tone(980, t + 0.25, 0.2, "square", 0.04, o);
        for (let i = 0; i < 10; i++) this.noise(t + 0.5 + i * 0.11, 0.06, 0.08, 3500, o);
        break;
      case "faxOk":
        this.tone(523, t, 0.1, "square", 0.08, o);
        this.tone(784, t + 0.1, 0.18, "square", 0.08, o);
        break;
      case "faxBad":
        this.tone(220, t, 0.18, "square", 0.08, o);
        this.tone(185, t + 0.18, 0.3, "square", 0.08, o);
        break;
      case "boss":
        this.tone(110, t, 0.9, "sawtooth", 0.18, o, 40);
        this.noise(t + 0.4, 0.5, 0.3, 400, o);
        break;
      case "crown":
        [659, 784, 988, 1319].forEach((f, i) =>
          this.tone(f, t + i * 0.07, 0.12, "square", 0.07, o),
        );
        break;
      case "win":
        [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
          this.tone(f, t + i * 0.13, 0.2, "square", 0.08, o),
        );
        break;
      case "quit":
        [294, 277, 262, 247].forEach((f, i) =>
          this.tone(f, t + i * 0.25, 0.3, "triangle", 0.15, o),
        );
        break;
      case "click":
        this.noise(t, 0.015, 0.25, 5000, o);
        break;
      case "knob":
        this.noise(t, 0.008, 0.06, 8000, o);
        break;
    }
  }

  dispose(): void {
    if (this.timer !== null) clearInterval(this.timer);
    void this.ctx?.close();
  }
}
