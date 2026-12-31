/** Decides from the sound of the microphone when the prospect starts and stops speaking. Runs in the browser and knows nothing about it, so tests can feed it samples. */
const SILENCE_MS = 900; // a pause this long ends the turn
const MIN_SPEECH_MS = 250; // shorter noises are ignored
const INTERRUPT_MS = 300; // while the agent speaks, a cough should not stop it
const BEFORE_MS = 600; // kept from before the speech was noticed, so no first word is lost
const LONGEST_MS = 120_000; // about 3.8 MB, and the server accepts 4.5
const RATE = 16_000; // enough for speech recognition

export type Heard = "interrupted" | "ended" | "timeout" | null;

export class Ear {
  private mode: "off" | "listen" | "interrupt" = "off";
  private frames: Float32Array[] = [];
  private kept = 0; // milliseconds in `frames`
  private speech = 0;
  private silence = 0;
  private waited = 0;
  private timeout = Infinity;
  private noise = 0.005;

  constructor(private rate: number) {}

  off() { this.mode = "off"; }

  /** Waits for speech and then for a pause. With a timeout it gives up if nobody starts to speak. */
  listen(timeoutMs = Infinity) { this.start("listen"); this.timeout = timeoutMs; }

  /** Notices speech over the agent's voice, and from then on listens until the prospect is done. */
  interrupt() { this.start("interrupt"); }

  private start(mode: "listen" | "interrupt") {
    this.mode = mode;
    this.speech = this.silence = this.waited = 0;
    this.timeout = Infinity;
    this.trim();
  }

  push(frame: Float32Array): Heard {
    const passed = (frame.length / this.rate) * 1000;
    this.frames.push(frame);
    this.kept += passed;
    this.waited += passed;
    const level = Math.sqrt(frame.reduce((sum, x) => sum + x * x, 0) / frame.length);
    const over = this.mode === "interrupt"; // the browser removes most of the agent's voice from the microphone, but not all
    const loud = level > (over ? Math.max(0.02, this.noise * 4) : Math.max(0.012, this.noise * 3));
    if (loud) { this.speech += passed; this.silence = 0; }
    else { this.noise = this.noise * 0.95 + level * 0.05; this.silence += passed; }
    if (this.mode === "off") { this.speech = 0; this.trim(); return null; }

    if (over) {
      if (this.speech >= INTERRUPT_MS) { this.mode = "listen"; return "interrupted"; }
      if (this.silence > 200) this.speech = 0;
      if (!this.speech) this.trim();
      return null;
    }
    if (this.speech < MIN_SPEECH_MS && this.silence > SILENCE_MS) this.speech = 0;
    if (!this.speech) { this.trim(); return this.waited >= this.timeout ? "timeout" : null; }
    return (this.speech >= MIN_SPEECH_MS && this.silence >= SILENCE_MS) || this.kept >= LONGEST_MS ? "ended" : null;
  }

  private trim() {
    while (this.frames.length && this.kept - (this.frames[0].length / this.rate) * 1000 >= BEFORE_MS) this.kept -= (this.frames.shift()!.length / this.rate) * 1000;
  }

  /** What the prospect said, as a WAV file. */
  take(): Uint8Array<ArrayBuffer> {
    const step = this.rate / RATE;
    const all = new Float32Array(this.frames.reduce((sum, f) => sum + f.length, 0));
    let at = 0;
    for (const frame of this.frames) { all.set(frame, at); at += frame.length; }
    this.frames = [];
    this.kept = 0;
    const count = Math.floor(all.length / step);
    const view = new DataView(new ArrayBuffer(44 + count * 2));
    const text = (offset: number, value: string) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
    text(0, "RIFF"); view.setUint32(4, 36 + count * 2, true); text(8, "WAVEfmt "); view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, count * 2, true);
    for (let i = 0; i < count; i++) {
      const part = all.subarray(Math.floor(i * step), Math.max(Math.floor((i + 1) * step), Math.floor(i * step) + 1));
      const value = part.reduce((sum, x) => sum + x, 0) / part.length;
      view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, value)) * 32767, true);
    }
    return new Uint8Array(view.buffer);
  }
}
