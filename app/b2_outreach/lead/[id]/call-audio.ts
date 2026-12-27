const SILENCE_MS = 900;   // a pause this long ends the turn
const MIN_SPEECH_MS = 250; // shorter noises are ignored

const mimeType = () => ["audio/webm;codecs=opus", "audio/mp4"].find((t) => MediaRecorder.isTypeSupported(t));

/** Plays the agent, listens to the prospect and records both sides into one file. */
export class CallAudio {
  private context = new AudioContext();
  private mix = this.context.createMediaStreamDestination();
  private analyser = this.context.createAnalyser();
  private microphone?: MediaStream;
  private recorder?: MediaRecorder;
  private chunks: Blob[] = [];
  private playing?: AudioBufferSourceNode;
  private endTurn?: () => void;
  private noise = 0.005;

  get hasMicrophone() { return this.microphone !== undefined; }

  async open(useMicrophone: boolean) {
    await this.context.resume();
    if (useMicrophone) {
      this.microphone = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const source = this.context.createMediaStreamSource(this.microphone);
      source.connect(this.analyser);
      source.connect(this.mix);
    }
    // 32 kbit/s keeps a 15-minute call under the 4.5 MB that the server accepts.
    this.recorder = new MediaRecorder(this.mix.stream, { mimeType: mimeType(), audioBitsPerSecond: 32_000 });
    this.recorder.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.recorder.start(1000);
  }

  async play(data: ArrayBuffer) {
    if (this.context.state === "closed") return;
    const buffer = await this.context.decodeAudioData(data);
    await new Promise<void>((resolve) => {
      const source = (this.playing = this.context.createBufferSource());
      source.buffer = buffer;
      source.connect(this.context.destination);
      source.connect(this.mix);
      source.onended = () => resolve();
      source.start();
    });
  }

  /** Records until the prospect has spoken and then paused. Null if the call was closed meanwhile. */
  async listen(): Promise<Blob | null> {
    if (!this.microphone) return null;
    const recorder = new MediaRecorder(this.microphone, { mimeType: mimeType(), audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise<void>((resolve) => { recorder.onstop = () => resolve(); });
    recorder.start();
    await new Promise<void>((resolve) => {
      const samples = new Float32Array(this.analyser.fftSize);
      let speech = 0, silence = 0, last = performance.now();
      const timer = setInterval(() => {
        this.analyser.getFloatTimeDomainData(samples);
        const level = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
        const now = performance.now(), passed = now - last;
        last = now;
        if (level > Math.max(0.012, this.noise * 3)) { speech += passed; silence = 0; }
        else {
          this.noise = this.noise * 0.95 + level * 0.05;
          silence += passed;
          if (speech < MIN_SPEECH_MS && silence > SILENCE_MS) speech = 0;
        }
        if (speech >= MIN_SPEECH_MS && silence >= SILENCE_MS) this.endTurn?.();
      }, 50);
      this.endTurn = () => { clearInterval(timer); this.endTurn = undefined; resolve(); };
    });
    recorder.stop();
    await stopped;
    return this.context.state === "closed" ? null : new Blob(chunks, { type: recorder.mimeType });
  }

  stopListening() { this.endTurn?.(); }

  /** Ends everything and returns the recording of the whole call. */
  async close(): Promise<Blob | null> {
    if (this.context.state === "closed") return null;
    this.playing?.stop();
    const recorder = this.recorder;
    if (recorder && recorder.state !== "inactive") {
      await new Promise<void>((resolve) => { recorder.onstop = () => resolve(); recorder.stop(); });
    }
    await this.context.close();
    this.endTurn?.();
    this.microphone?.getTracks().forEach((t) => t.stop());
    return this.chunks.length ? new Blob(this.chunks, { type: recorder!.mimeType }) : null;
  }
}
