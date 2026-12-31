import "server-only";
import type { FileData } from "@/shared/ports";
import type { Angle, Context } from "./config";
import { film, joinSpeech, mix, stills, type Shot } from "./film";
import { end, LAYOUTS, overlay, panelPhoto, slide, subtitle, type Card, type Scene } from "./layouts";
import { imageProvider, speechProvider, videoProvider } from "./providers";
import { photoFaults } from "./review";
import { draw, loadLogo, photoUrl, toJpeg } from "./render";
import type { Brief, Copy } from "./write";

export type Made = {
  files: { name: string; file: FileData }[]; // first the ad itself, then extras such as the sound alone
  pictures: FileData[]; // what the reviewer looks at
  sound?: FileData;
  spoken: string;
  fits: boolean;
};
const END_SECONDS = 2.6;
const PHOTO_TRIES = 3;
/** Where the subject goes, because words and buttons cover the rest. */
const FRAMING = {
  under_words: "Framing: the whole subject sits a little below the middle, complete and with space around it. The upper 45% is plain and calm, and nothing important is in the lowest fifth.",
  film: "Framing: vertical. The whole subject sits in the middle of the frame, complete and with space around it. The upper third and the lowest quarter are plain and calm.",
  window: "Framing: the whole subject is centred, complete and with space on all sides.",
};
const EMPTY: Card = { kicker: "", title: "", items: [], footer: "" };

/** Bought photos, clips and voices, kept while one creative is being made, so that a correction does not pay twice. */
export class Studio {
  cost = 0;
  faults: string[] = [];
  private photos = new Map<string, Promise<FileData>>();
  private clips = new Map<string, Promise<FileData>>();
  private voices = new Map<string, Promise<FileData>>();
  constructor(private ctx: Context, private angle: Angle) {}

  private once(shelf: Map<string, Promise<FileData>>, key: string, buy: () => Promise<{ value: FileData; costUsd: number }>): Promise<FileData> {
    let item = shelf.get(key);
    if (!item) {
      item = buy().then((bought) => { this.cost += bought.costUsd; return bought.value; });
      shelf.set(key, item);
    }
    return item;
  }
  /** A photo that passed a close look. After the last try the faults stay on record, and the ad fails its check. */
  photo(shows: string, width: number, height: number, framing: keyof typeof FRAMING): Promise<FileData> {
    const { kit, providers } = this.ctx;
    const prompt = `${shows}\n\n${FRAMING[framing]}\n\nLook: ${this.angle.look}\n\nStyle: ${kit.image_style}`;
    return this.once(this.photos, shows, async () => {
      let costUsd = 0;
      let faults: string[] = [];
      for (let attempt = 1; ; attempt++) {
        const bought = await imageProvider(providers).image(faults.length ? `${prompt}\n\nAn earlier try had these faults, avoid them: ${faults.join(" ")}` : prompt, { width, height });
        const looked = await photoFaults(this.ctx, bought.value, shows);
        costUsd += bought.costUsd + looked.costUsd;
        faults = looked.value;
        if (faults.length === 0 || attempt === PHOTO_TRIES) {
          this.faults.push(...faults);
          return { value: bought.value, costUsd };
        }
      }
    });
  }
  clip(first: FileData, motion: string): Promise<FileData> {
    const { kit, providers } = this.ctx;
    return this.once(this.clips, motion, () => videoProvider(providers).video({ image: first, seconds: kit.clip_seconds, prompt: `${motion} Realistic, steady, one continuous shot. No new objects, no text.` }));
  }
  voice(text: string, speaker: "announcer" | "a" | "b"): Promise<FileData> {
    const { providers, voices, campaign } = this.ctx;
    // The ampersand is read out as a word in the campaign's language, so the name is spelled out for the voice.
    const spoken = text.replaceAll("Bella&Bona", "Bella Bona");
    return this.once(this.voices, `${speaker}:${text}`, () => speechProvider(providers, voices[speaker]).speak(spoken, campaign.language));
  }
  /** Forget the pictures, because the reviewer did not like them. */
  newPictures() { this.photos.clear(); this.clips.clear(); this.faults = []; }
}

export async function assemble(ctx: Context, brief: Brief, angle: Angle, copy: Copy, studio: Studio, variant: number): Promise<Made> {
  const { kit, words } = ctx;
  const layout = LAYOUTS[angle.layout];
  const [w, h] = kit.sizes[brief.platform][brief.format];
  const isScene = angle.layout === "chat";
  const base: Omit<Scene, "scale"> = {
    card: copy.card, w, h, variant,
    brand: {
      colors: kit.colors, logo: await loadLogo(), cta: copy.cta, place: ctx.place,
      labels: [...(layout.image ? [words.image] : []), ...(isScene ? [words.scene] : [])],
    },
  };
  let fits = true;
  const paint = async (scene: Omit<Scene, "scale">, look: (s: Scene) => React.ReactNode) => {
    const result = await draw((scale) => look({ ...scene, scale }), w, h);
    fits &&= result.fits;
    return result.png;
  };
  const ending = (labels: string[]) =>
    paint({ ...base, card: { ...EMPTY, title: copy.headline }, brand: { ...base.brand, labels } }, end);

  const coverPhoto = async () => {
    const size = panelPhoto({ w, h, variant });
    if (!size) return photoUrl(await studio.photo(copy.photo, w, h, "under_words"), w, h);
    return photoUrl(await studio.photo(copy.photo, size.width, size.height, "window"), size.width, size.height);
  };

  if (brief.format === "static" || brief.format === "carousel") {
    const image = layout.image ? await coverPhoto() : undefined;
    const pages = [await paint({ ...base, image }, layout.draw)];
    if (brief.format === "carousel") {
      const total = copy.slides.length + 2;
      for (const [i, s] of copy.slides.entries()) {
        const picture = s.photo ? await photoUrl(await studio.photo(s.photo, w, h * 0.5, "window"), w, h * 0.5) : undefined;
        pages.push(await paint({ ...base, image: picture, card: { ...EMPTY, title: s.title, footer: s.text }, brand: { ...base.brand, labels: [words.image] } }, (scene) => slide(scene, i + 1, total)));
      }
      pages.push(await ending(layout.image || copy.slides.some((s) => s.photo) ? [words.image] : []));
    }
    const pictures = await Promise.all(pages.map(toJpeg));
    return { files: pictures.map((file, i) => ({ name: pages.length > 1 ? `-${i + 1}.jpg` : ".jpg", file })), pictures, spoken: "", fits };
  }

  const tall = h / w > 1.5;
  const labels = [words.voice, ...(isScene || brief.format === "audio" ? [words.scene] : [])];
  const brand = { ...base.brand, labels };
  const colors = kit.colors;
  const STRIP = 260;
  /** The words of one line, a few at a time, in step with the voice. */
  const subtitles = async (text: string, from: number, seconds: number) => {
    const groups: string[] = [];
    for (const word of text.split(/\s+/)) {
      const last = groups[groups.length - 1];
      if (last !== undefined && last.length + word.length < 26 && !/[.?!:]$/.test(last)) groups[groups.length - 1] = `${last} ${word}`;
      else groups.push(word);
    }
    // A single short word at the end would flash by, so it joins the group before it.
    if (groups.length > 1 && groups[groups.length - 1].length < 8) groups.push(`${groups.splice(-2, 1)[0]} ${groups.pop()}`);
    const total = groups.reduce((sum, g) => sum + g.length + 3, 0);
    let at = from;
    return Promise.all(groups.map(async (group) => {
      const start = at;
      at += (seconds * (group.length + 3)) / total;
      const to = at - 0.01;
      return { png: (await draw(() => subtitle(group, w, STRIP, colors), w, STRIP)).png, from: start, to };
    }));
  };

  if (brief.format === "video") {
    const lines = await Promise.all(copy.scenes.map((s) => studio.voice(s.voice, "announcer")));
    const speech = await joinSpeech(lines);
    const cardScene = layout.image ? -1 : 1;
    const photos = await Promise.all(copy.scenes.map((s, i) => i === cardScene ? null : studio.photo(s.photo, 1080, 1920, "film")));
    const clip = kit.clip_seconds > 0 && photos[0] ? await studio.clip(photos[0], copy.motion) : null;
    const small = await paint({ ...base, brand }, (s) => overlay(s, null));
    const shots: Shot[] = [];
    for (const [i, scene] of copy.scenes.entries()) {
      const { start, seconds: voiceSeconds } = speech.parts[i];
      const lead = i === 0 ? start : 0;
      const seconds = voiceSeconds + lead;
      if (i === cardScene) {
        const count = Math.max(1, copy.card.items.length);
        const frames = [];
        for (let shown = 1; shown <= count; shown++) {
          frames.push({ png: await paint({ ...base, brand, shown, bare: true }, layout.draw), at: ((shown - 1) * seconds * 0.7) / count });
        }
        // Give people time to read the card.
        shots.push({ ground: { frames }, seconds });
        continue;
      }
      const top = i === 0 ? await paint({ ...base, brand }, (s) => overlay(s, brief.hook)) : small;
      shots.push({
        ground: i === 0 && clip ? { clip: clip.bytes } : { photo: Buffer.from(photos[i]!.bytes) },
        over: top,
        subtitles: i === 0 ? undefined : { y: Math.round(h * (tall ? 0.6 : 0.68)), strips: await subtitles(scene.voice, lead, voiceSeconds) },
        seconds,
      });
    }
    shots.push({ ground: { frames: [{ png: await ending(labels), at: 0 }] }, seconds: END_SECONDS });
    const total = shots.reduce((sum, s) => sum + Math.ceil(s.seconds * 25) / 25, 0);
    const sound = await mix(speech.pcm, angle.music, total);
    const video = await film(shots, sound, w, h);
    let at = 0;
    const middles = shots.map((s) => { const middle = at + s.seconds * 0.8; at += s.seconds; return middle; });
    const pictures = await stills(video, middles);
    return { files: [{ name: ".mp4", file: video }, { name: "-poster.jpg", file: (await stills(video, [1]))[0] }], pictures, sound, spoken: copy.scenes.map((s) => s.voice).join(" "), fits };
  }

  // Audio: one scene that is heard, over a calm picture with subtitles. The last line says that the voices are AI.
  const script = [...copy.lines, { speaker: "announcer" as const, text: words.spoken }];
  const speech = await joinSpeech(await Promise.all(script.map((l) => studio.voice(l.text, l.speaker))));
  const notice = speech.parts[speech.parts.length - 1];
  const photo = await studio.photo(copy.photo, w, h, tall ? "film" : "under_words");
  const hook = await paint({ ...base, brand }, (s) => overlay(s, brief.hook));
  const y = Math.round(h * (tall ? 0.6 : 0.55));
  const shots: Shot[] = [
    {
      ground: { photo: Buffer.from(photo.bytes) }, seconds: notice.start,
      over: hook,
      subtitles: { y, strips: (await Promise.all(copy.lines.map((l, i) => subtitles(l.text, speech.parts[i].start, speech.parts[i].seconds)))).flat() },
    },
    { ground: { frames: [{ png: await ending(labels), at: 0 }] }, seconds: notice.seconds + 0.8 },
  ];
  const total = shots.reduce((sum, s) => sum + Math.ceil(s.seconds * 25) / 25, 0);
  const sound = await mix(speech.pcm, angle.music, total);
  const video = await film(shots, sound, w, h, { y: y - 170, color: colors.lime, until: notice.start });
  return {
    files: [{ name: ".mp4", file: video }, { name: "-poster.jpg", file: (await stills(video, [1]))[0] }, { name: ".mp3", file: sound }],
    pictures: await stills(video, [notice.start * 0.5, total - 1]), sound, spoken: script.map((l) => l.text).join(" "), fits,
  };
}
