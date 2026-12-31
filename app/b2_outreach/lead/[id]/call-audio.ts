import { Ear } from "@/builds/b2_outreach/ear";

const mimeType = () => ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));

/** Plays the agent, listens to the prospect and records both sides into one file. */
export class CallAudio {
  private context = new AudioContext();
  private mix = this.context.createMediaStreamDestination();
  private ear = new Ear(this.context.sampleRate);
  private microphone?: MediaStream;
  private recorder?: MediaRecorder;
  private chunks: Blob[] = [];

  // The agent's answer: clips in order, and how far it was played.
  private clips: { buffer: AudioBuffer; chars: number }[] = [];
  private current = 0;
  private offset = 0;
  private startedAt = 0;
  private playing?: AudioBufferSourceNode;
  private decoding = Promise.resolve();
  private held = false; // the prospect is speaking, so nothing may play
  private onPlayed?: () => void;

  private onInterrupt?: () => void;
  private onTurn?: (result: "spoken" | "timeout" | "closed") => void;
  private capturing = false; // an interruption is already being listened to

  constructor(private onSpeaking: () => void) {}

  get hasMicrophone() { return this.microphone !== undefined; }

  async open(useMicrophone: boolean) {
    await this.context.resume();
    if (useMicrophone) {
      this.microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const source = this.context.createMediaStreamSource(this.microphone);
      source.connect(this.mix);
      // The newer AudioWorklet needs a script file of its own. This node does the same here and works in every browser.
      const tap = this.context.createScriptProcessor(2048, 1, 1);
      tap.onaudioprocess = (e) => this.hear(new Float32Array(e.inputBuffer.getChannelData(0)));
      source.connect(tap);
      tap.connect(this.context.destination); // silent, but without it the browser does not run the node
    }
    // 32 kbit/s keeps a 15-minute call under the 4.5 MB that the server accepts.
    this.recorder = new MediaRecorder(this.mix.stream, { mimeType: mimeType(), audioBitsPerSecond: 32_000 });
    this.recorder.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.recorder.start(1000);
  }

  private hear(frame: Float32Array) {
    const event = this.ear.push(frame);
    if (event === "interrupted") {
      this.capturing = this.held = true;
      this.stop();
      this.onInterrupt?.();
    } else if (event === "ended") this.onTurn?.("spoken");
    else if (event === "timeout") this.onTurn?.("timeout");
  }

  /** Call before every request. The promise resolves if the prospect speaks before the answer has been played to the end. */
  expectAnswer(interruptible: boolean): Promise<void> {
    this.held = this.capturing = false;
    if (interruptible && this.microphone) this.ear.interrupt(); else this.ear.off();
    return new Promise((resolve) => { this.onInterrupt = resolve; });
  }

  newAnswer() { this.stop(); this.clips = []; this.current = this.offset = 0; }

  /** Queues a clip that speaks this many characters. */
  add(data: ArrayBuffer, chars: number) {
    this.decoding = this.decoding.then(async () => {
      if (this.context.state === "closed") return;
      this.clips.push({ buffer: await this.context.decodeAudioData(data), chars });
      if (!this.playing) this.next();
    }).catch((error) => console.error("clip not played", error));
  }

  /** Goes on where the prospect's sound stopped the agent. */
  resume() { if (!this.playing) this.next(); }

  private next() {
    const clip = this.clips[this.current];
    if (this.held || this.context.state === "closed") return;
    if (!clip) return this.onPlayed?.();
    const source = (this.playing = this.context.createBufferSource());
    source.buffer = clip.buffer;
    source.connect(this.context.destination);
    source.connect(this.mix);
    source.onended = () => {
      if (this.playing !== source) return; // stopped by stop()
      this.playing = undefined;
      this.current++;
      this.offset = 0;
      this.next();
    };
    this.startedAt = this.context.currentTime;
    source.start(0, this.offset);
    this.onSpeaking();
  }

  private stop() {
    const source = this.playing;
    if (!source) return;
    this.playing = undefined;
    this.offset += this.context.currentTime - this.startedAt;
    source.stop();
  }

  /** Resolves when all clips have been played. Call it once the whole answer has arrived. */
  async playedOut() {
    await this.decoding;
    if (this.context.state === "closed" || (!this.playing && !this.held && this.current >= this.clips.length)) return;
    await new Promise<void>((resolve) => { this.onPlayed = resolve; });
  }

  /** How many characters of the answer the prospect has heard. */
  heard(): number {
    const clip = this.clips[this.current];
    const done = this.clips.slice(0, this.current).reduce((sum, c) => sum + c.chars, 0);
    return Math.round(done + (clip ? clip.chars * Math.min(1, this.offset / clip.buffer.duration) : 0));
  }

  /** What the prospect says until they pause. Null if the call was closed meanwhile. */
  async listen(timeoutMs?: number): Promise<Blob | "timeout" | null> {
    if (!this.microphone || this.context.state === "closed") return null;
    const result = await new Promise<"spoken" | "timeout" | "closed">((resolve) => {
      this.onTurn = resolve;
      if (!this.capturing) this.ear.listen(timeoutMs);
    });
    this.onTurn = undefined;
    this.capturing = false;
    this.ear.off();
    return result === "closed" ? null : result === "timeout" ? "timeout" : new Blob([this.ear.take()], { type: "audio/wav" });
  }

  stopListening() { this.onTurn?.("spoken"); }

  /** Ends everything and returns the recording of the whole call. */
  async close(): Promise<Blob | null> {
    if (this.context.state === "closed") return null;
    this.held = true;
    this.stop();
    const recorder = this.recorder;
    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => { recorder.onstop = () => resolve(); recorder.stop(); });
    }
    await this.context.close();
    this.onTurn?.("closed");
    this.onPlayed?.();
    this.microphone?.getTracks().forEach((t) => t.stop());
    return this.chunks.length ? new Blob(this.chunks, { type: recorder!.mimeType }) : null;
  }
}
