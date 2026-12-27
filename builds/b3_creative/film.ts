import "server-only";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FileData } from "@/shared/ports";

// Films are cut with FFmpeg from pictures drawn in render.ts. No browser and no paid renderer is needed.
const FFMPEG = process.env.FFMPEG_PATH ?? join(process.cwd(), "node_modules/ffmpeg-static/ffmpeg");
const FPS = 25;
const RATE = 48_000;
const GAP = 0.28; // silence after each spoken line

export type Shot = {
  /** A photo that slowly zooms, a clip, or finished frames that replace each other at the given second. */
  ground: { photo: Buffer } | { clip: Uint8Array } | { frames: { png: Buffer; at: number }[] };
  /** Transparent pictures on top for the whole shot. */
  over?: Buffer;
  /** Transparent strips that replace each other at height y. Each slides in. */
  subtitles?: { y: number; strips: { png: Buffer; from: number; to: number }[] };
  seconds: number;
};

function ffmpeg(args: string[], input?: Uint8Array): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-y", ...args]);
    const out: Buffer[] = [];
    let errors = "";
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d) => { errors += d; });
    child.on("error", reject);
    child.on("close", (code, signal) => code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`FFmpeg failed (${signal ?? code}): ${errors.slice(-500)}`)));
    child.stdin.on("error", () => {}); // FFmpeg may close its input early; its exit code tells what happened
    child.stdin.end(input);
  });
}

/** Joins spoken lines and says when each begins and how long it lasts. */
export async function joinSpeech(lines: FileData[], lead = 0.15): Promise<{ pcm: Buffer; parts: { start: number; seconds: number }[]; seconds: number }> {
  const spoken = await Promise.all(lines.map((l) => ffmpeg([
    "-i", "pipe:0", "-af", "silenceremove=start_periods=1:start_threshold=-45dB,areverse,silenceremove=start_periods=1:start_threshold=-45dB,areverse,loudnorm=I=-17:TP=-2",
    "-ar", String(RATE), "-ac", "1", "-f", "s16le", "pipe:1",
  ], l.bytes)));
  const silence = (seconds: number) => Buffer.alloc(Math.round(seconds * RATE) * 2);
  const parts: { start: number; seconds: number }[] = [];
  const pieces: Buffer[] = [silence(lead)];
  let at = lead;
  for (const pcm of spoken) {
    const seconds = pcm.length / 2 / RATE;
    parts.push({ start: at, seconds: seconds + GAP });
    pieces.push(pcm, silence(GAP));
    at += seconds + GAP;
  }
  return { pcm: Buffer.concat(pieces), parts, seconds: at };
}

async function inFolder<T>(work: (path: (name: string) => string) => Promise<T>): Promise<T> {
  const folder = await mkdtemp(join(tmpdir(), "creative-"));
  try {
    return await work((name) => join(folder, name));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** Voice over quiet music, at the loudness the ad platforms expect. */
export async function mix(speech: Buffer, music: string, seconds: number): Promise<FileData> {
  return inFolder(async (path) => {
    await writeFile(path("voice.pcm"), speech);
    const bytes = await ffmpeg([
      "-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", path("voice.pcm"), "-stream_loop", "-1", "-i", musicPath(music),
      "-filter_complex", `[0]apad,asplit[v][key];[1]volume=0.5[m];[m][key]sidechaincompress=threshold=0.02:ratio=9:attack=30:release=500[quiet];[v][quiet]amix=2:normalize=0,afade=out:st=${seconds - 1.2}:d=1.2,loudnorm=I=-16:TP=-1.5,aresample=${RATE}`,
      "-t", String(seconds), "-b:a", "160k", "-f", "mp3", "pipe:1",
    ]);
    return { bytes, mimeType: "audio/mpeg" };
  });
}

function musicPath(name: string): string {
  // Spelled out so that Next.js copies them into the deployed app.
  const tracks: Record<string, string> = {
    playful: join(process.cwd(), "builds/b3_creative/assets/music-playful.mp3"),
    noir: join(process.cwd(), "builds/b3_creative/assets/music-noir.mp3"),
  };
  if (!tracks[name]) throw new Error(`There is no music called "${name}"`);
  return tracks[name];
}

/** `wave` draws the sound as a moving line at that height, for ads that are mostly heard. */
export async function film(shots: Shot[], sound: FileData, width: number, height: number, wave?: { y: number; color: string; until: number }): Promise<FileData> {
  return inFolder(async (path) => {
    const encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-r", String(FPS)];
    for (const [n, shot] of shots.entries()) {
      const inputs: string[] = [];
      const filters: string[] = [];
      let count = 0;
      const add = async (name: string, bytes: Uint8Array) => {
        await writeFile(path(name), bytes);
        inputs.push("-i", path(name));
        return count++;
      };
      /** Pictures that follow each other. FFmpeg opens each one once, so long scenes stay fast. */
      const addSeries = async (name: string, pictures: { png: Buffer; seconds: number }[]) => {
        await Promise.all(pictures.map((p, i) => writeFile(path(`${name}-${i}.png`), p.png)));
        const last = `file '${name}-${pictures.length - 1}.png'`; // FFmpeg ignores the length of the last entry unless it is repeated
        await writeFile(path(`${name}.txt`), pictures.map((p, i) => `file '${name}-${i}.png'\nduration ${p.seconds.toFixed(3)}`).join("\n") + `\n${last}\n`);
        inputs.push("-f", "concat", "-safe", "0", "-i", path(`${name}.txt`));
        return count++;
      };
      const frames = Math.ceil(shot.seconds * FPS);
      const seconds = frames / FPS;
      if ("photo" in shot.ground) {
        const input = await add(`${n}.img`, shot.ground.photo);
        // Drawn larger than shown, because zoompan moves in whole pixels and would tremble otherwise.
        const [bigW, bigH] = [width * 2, height * 2];
        const zoom = n % 2 ? `1.12-0.1*on/${frames}` : `1.02+0.1*on/${frames}`;
        filters.push(`[${input}]scale=${bigW}:${bigH}:force_original_aspect_ratio=increase,crop=${bigW}:${bigH},zoompan=z='${zoom}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${frames}:s=${width}x${height}:fps=${FPS}[ground]`);
      } else if ("clip" in shot.ground) {
        const input = await add(`${n}.mp4`, shot.ground.clip);
        // A clip that is shorter than the scene holds its last picture.
        filters.push(`[${input}]fps=${FPS},scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,tpad=stop_mode=clone:stop_duration=${seconds}[ground]`);
      } else {
        const list = shot.ground.frames;
        const input = await addSeries(`${n}-ground`, list.map((f, i) => ({ png: f.png, seconds: (list[i + 1]?.at ?? seconds + 1) - f.at })));
        filters.push(`[${input}]fps=${FPS},setsar=1,tpad=stop_mode=clone:stop_duration=${seconds}[ground]`);
      }
      let top = "ground";
      if (shot.over) {
        const input = await add(`${n}-over.png`, shot.over);
        filters.push(`[${top}][${input}]overlay[over]`);
        top = "over";
      }
      if (shot.subtitles?.strips.length) {
        const { y, strips } = shot.subtitles;
        const first = strips[0].from;
        const input = await addSeries(`${n}-sub`, strips.map((s, i) => ({ png: s.png, seconds: (strips[i + 1]?.from ?? seconds + 1) - s.from })));
        // How long the current strip has been visible: the time since the latest start.
        const since = strips.slice(1).reduce((expression, s) => `if(gte(t,${s.from.toFixed(3)}),t-${s.from.toFixed(3)},${expression})`, `t-${first.toFixed(3)}`);
        filters.push(`[${input}]fps=${FPS},format=rgba,setpts=PTS+${first.toFixed(3)}/TB[strip]`);
        filters.push(`[${top}][strip]overlay=x=0:y='${y}+36*pow(max(0,1-(${since})/0.16),2)':enable='between(t,${first.toFixed(3)},${strips[strips.length - 1].to.toFixed(3)})'[sub]`);
        top = "sub";
      }
      await ffmpeg([...inputs, "-filter_complex", filters.join(";"), "-map", `[${top}]`, "-t", seconds.toFixed(3), ...encode, path(`shot${n}.mp4`)]);
    }
    await writeFile(path("shots.txt"), shots.map((_, n) => `file 'shot${n}.mp4'`).join("\n"));
    await writeFile(path("sound.mp3"), sound.bytes);
    const [red, green, blue] = [1, 3, 5].map((i) => parseInt(wave?.color.slice(i, i + 2) ?? "", 16));
    const picture = wave
      ? ["-filter_complex", `[1:a]asplit[a][w];[w]showwaves=s=${width - 200}x150:mode=cline:rate=${FPS}:scale=sqrt:colors=white,format=rgba,colorkey=black:0.2,lutrgb=r=${red}:g=${green}:b=${blue}[line];[0:v][line]overlay=100:${wave.y}:enable='lt(t,${wave.until.toFixed(2)})'[v]`, "-map", "[v]", "-map", "[a]", ...encode]
      : ["-map", "0:v", "-map", "1:a", "-c:v", "copy"];
    await ffmpeg(["-f", "concat", "-safe", "0", "-i", path("shots.txt"), "-i", path("sound.mp3"), ...picture, "-c:a", "aac", "-b:a", "160k", "-shortest", "-movflags", "+faststart", path("film.mp4")]);
    return { bytes: await readFile(path("film.mp4")), mimeType: "video/mp4" };
  });
}

/** Still pictures out of a film, for the quality check and the preview. */
export async function stills(video: FileData, seconds: number[]): Promise<FileData[]> {
  return inFolder(async (path) => {
    await writeFile(path("in.mp4"), video.bytes);
    return Promise.all(seconds.map(async (at) => ({
      bytes: await ffmpeg(["-ss", at.toFixed(2), "-i", path("in.mp4"), "-frames:v", "1", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "3", "pipe:1"]),
      mimeType: "image/jpeg",
    })));
  });
}
