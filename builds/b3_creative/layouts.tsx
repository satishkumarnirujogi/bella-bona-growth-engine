import type { CSSProperties, ReactNode } from "react";
import type { Kit } from "./config";

// The looks of the engine. An angle names one of them in b3_creative.angle.layout.
// Drawn by Satori, which knows flexbox only. A box marked data-box must hold everything marked data-fit (see render.ts).

export type Card = { kicker: string; title: string; items: { a: string; b: string }[]; footer: string };
export type Scene = {
  card: Card; w: number; h: number;
  scale: number; // render.ts lowers it until the text fits
  variant: number;
  image?: string; // data URL
  shown?: number; // how many items are visible, for films
  brand: { colors: Kit["colors"]; logo: (color: string) => string; cta: string; place: string; labels: string[] };
  bare?: boolean; // without the bar at the bottom, for films
};

type Layout = {
  image: boolean; // needs a photo
  guide: string; // tells the writer what the fields mean
  titleMax: number;
  items: [number, number];
  draw: (s: Scene) => ReactNode;
};

const Box = ({ style, children, ...rest }: { style?: CSSProperties; children?: ReactNode; [data: string]: unknown }) => (
  <div {...rest} style={{ display: "flex", boxSizing: "border-box", ...style }}>{children}</div>
);

function palette(s: Scene) {
  const c = s.brand.colors;
  return [
    { bg: c.green, fg: c.white, accent: c.lime, on: c.green },
    { bg: c.blush, fg: c.ink, accent: c.green, on: c.lime },
    { bg: c.lime, fg: c.green, accent: c.green, on: c.lime },
  ][s.variant % 3];
}

/** Logo, place, button and the labels the law asks for. */
function Bar({ s, color, accent, on }: { s: Scene; color: string; accent: string; on: string }) {
  if (s.bare) return null;
  return (
    <Box style={{ flexDirection: "column", padding: "0 64px 40px", flexShrink: 0 }}>
      <Box style={{ alignItems: "center", justifyContent: "space-between" }}>
        <Box style={{ flexDirection: "column" }}>
          <img src={s.brand.logo(color)} width={243} height={43} />
          <Box style={{ color, fontSize: 27, fontWeight: 500, marginTop: 12 }}>{s.brand.place}</Box>
        </Box>
        <Box style={{ background: accent, color: on, fontSize: 32, fontWeight: 700, padding: "20px 34px", borderRadius: 60 }}>{s.brand.cta}</Box>
      </Box>
      <Box style={{ color, opacity: 0.8, fontSize: 24, marginTop: 20 }}>{s.brand.labels.join(" · ")}</Box>
    </Box>
  );
}

function Frame({ s, bg, color, accent, on, children, center }: { s: Scene; bg: string; color: string; accent: string; on: string; children: ReactNode; center?: boolean }) {
  return (
    <Box style={{ width: s.w, height: s.h, flexDirection: "column", background: bg, fontFamily: "Figtree", color }}>
      <Box style={{ flex: 1, minHeight: 0, padding: "56px 64px 48px" }}>
        <Box data-box style={{ flex: 1, minHeight: 0, flexDirection: "column", justifyContent: center ? "center" : "flex-start" }}>
          <Box data-fit style={{ flexDirection: "column", flexShrink: 0 }}>{children}</Box>
        </Box>
      </Box>
      <Bar s={s} color={color} accent={accent} on={on} />
    </Box>
  );
}

const Kicker = ({ s, color }: { s: Scene; color: string }) =>
  s.card.kicker ? <Box style={{ color, fontSize: 32 * s.scale, fontWeight: 600, marginBottom: 18 * s.scale }}>{s.card.kicker}</Box> : null;

const Title = ({ s, size, color, style }: { s: Scene; size: number; color?: string; style?: CSSProperties }) => (
  <Box style={{ fontSize: size * s.scale, fontWeight: 800, lineHeight: 1.04, letterSpacing: -size * s.scale * 0.022, ...(color && { color }), ...style }}>{s.card.title}</Box>
);

const visible = (s: Scene) => s.card.items.map((item, i) => ({ ...item, i, on: s.shown === undefined || i < s.shown }));

function photo(s: Scene) {
  const c = s.brand.colors;
  if (s.variant % 2 === 1) return panel(s, 84);
  return (
    <Box style={{ width: s.w, height: s.h, position: "relative", fontFamily: "Figtree", color: c.white }}>
      <img src={s.image} width={s.w} height={s.h} style={{ position: "absolute", top: 0, left: 0, objectFit: "cover" }} />
      <Box style={{ position: "absolute", top: 0, left: 0, width: s.w, height: s.h, backgroundImage: "linear-gradient(180deg, rgba(10,22,16,0.78) 0%, rgba(10,22,16,0.42) 34%, rgba(10,22,16,0) 56%, rgba(10,22,16,0) 68%, rgba(10,22,16,0.86) 100%)" }} />
      <Box style={{ position: "absolute", top: 0, left: 0, width: s.w, height: s.h, flexDirection: "column", justifyContent: "space-between" }}>
        <Box data-box style={{ flexDirection: "column", height: s.h * 0.5, padding: "64px 64px 0" }}>
          <Box data-fit style={{ flexDirection: "column", flexShrink: 0 }}>
            <Kicker s={s} color={c.lime} />
            <Title s={s} size={92} />
            {s.card.footer && <Box style={{ fontSize: 36 * s.scale, fontWeight: 500, marginTop: 22, lineHeight: 1.3 }}>{s.card.footer}</Box>}
          </Box>
        </Box>
        <Bar s={s} color={c.white} accent={c.lime} on={c.green} />
      </Box>
    </Box>
  );
}

/** Size of the photo where it has its own window, or nothing where it fills the ad. */
export const panelPhoto = ({ w, h, variant }: Pick<Scene, "w" | "h" | "variant">) =>
  variant % 2 === 1 ? { width: w - 128, height: Math.round(h * 0.59 - 262) } : null;

/** Words on colour, photo below. */
function panel(s: Scene, size: number) {
  const p = palette(s);
  return (
    <Box style={{ width: s.w, height: s.h, flexDirection: "column", background: p.bg, color: p.fg, fontFamily: "Figtree" }}>
      <Box data-box style={{ flexDirection: "column", height: s.h * 0.41, padding: "60px 64px 0" }}>
        <Box data-fit style={{ flexDirection: "column", flexShrink: 0 }}>
          <Kicker s={s} color={p.accent} />
          <Title s={s} size={size} />
          {s.card.footer && <Box style={{ fontSize: 34 * s.scale, fontWeight: 500, marginTop: 18, lineHeight: 1.3 }}>{s.card.footer}</Box>}
        </Box>
      </Box>
      <Box style={{ flex: 1, padding: "30px 64px 38px", minHeight: 0 }}>
        <img src={s.image} width={s.w - 128} height={s.h * 0.59 - 262} style={{ objectFit: "cover", objectPosition: "bottom", borderRadius: 28 }} />
      </Box>
      <Bar s={s} color={p.fg} accent={p.accent} on={p.on} />
    </Box>
  );
}

function chat(s: Scene) {
  const c = s.brand.colors;
  return (
    <Frame s={s} bg={c.blush} color={c.ink} accent={c.green} on={c.lime} center>
      <Kicker s={s} color={c.green} />
      <Title s={s} size={70} />
      <Box style={{ flexDirection: "column", marginTop: 34 * s.scale }}>
        {visible(s).map(({ a, b, i, on }) => {
          const mine = i === s.card.items.length - 1;
          return (
            <Box key={i} style={{ flexDirection: "column", alignSelf: mine ? "flex-end" : "flex-start", maxWidth: 780, marginBottom: 18 * s.scale, opacity: on ? 1 : 0,
              background: mine ? c.green : c.white, color: mine ? c.white : c.ink, padding: `${18 * s.scale}px 28px`, borderRadius: 30, [mine ? "borderBottomRightRadius" : "borderBottomLeftRadius"]: 6 }}>
              <Box style={{ fontSize: 25 * s.scale, fontWeight: 700, color: mine ? c.lime : c.green }}>{a}</Box>
              <Box style={{ fontSize: 37 * s.scale, lineHeight: 1.25, fontWeight: 500 }}>{b}</Box>
            </Box>
          );
        })}
      </Box>
    </Frame>
  );
}

function receipt(s: Scene) {
  const c = s.brand.colors;
  const last = s.card.items.length - 1;
  return (
    <Frame s={s} bg={c.green} color={c.white} accent={c.lime} on={c.green} center>
      <Box style={{ flexDirection: "column", alignSelf: "center", width: 860, background: c.white, color: c.ink, padding: "48px 52px", transform: s.variant % 2 ? "rotate(1.4deg)" : "rotate(-1.4deg)", fontFamily: "Plex Mono" }}>
        <Box style={{ justifyContent: "center", fontSize: 27 * s.scale }}>{s.card.kicker}</Box>
        <Box style={{ justifyContent: "center", textAlign: "center", fontFamily: "Figtree", fontSize: 60 * s.scale, fontWeight: 800, lineHeight: 1.05, margin: "12px 0 26px", letterSpacing: -1 }}>{s.card.title}</Box>
        {visible(s).map(({ a, b, i, on }) => (
          <Box key={i} style={{ justifyContent: "space-between", opacity: on ? 1 : 0, fontSize: (i === last ? 34 : 29) * s.scale, fontWeight: i === last ? 600 : 400, padding: `${13 * s.scale}px 0`, borderTop: i === last ? `4px solid ${c.ink}` : `2px dashed ${c.ink}44` }}>
            <Box style={{ maxWidth: 440, lineHeight: 1.25 }}>{a}</Box><Box style={{ maxWidth: 310, textAlign: "right", justifyContent: "flex-end", lineHeight: 1.25 }}>{b}</Box>
          </Box>
        ))}
        <Box style={{ justifyContent: "center", textAlign: "center", fontSize: 26 * s.scale, marginTop: 26, lineHeight: 1.35 }}>{s.card.footer}</Box>
      </Box>
    </Frame>
  );
}

function calendar(s: Scene) {
  const c = s.brand.colors;
  return (
    <Frame s={s} bg={c.lime} color={c.green} accent={c.green} on={c.lime} center>
      <Kicker s={s} color={c.green} />
      <Box style={{ background: c.white, color: c.ink, borderRadius: 32, overflow: "hidden" }}>
        <Box style={{ width: 22, background: c.green }} />
        <Box style={{ flexDirection: "column", flex: 1, padding: "46px 48px" }}>
          <Title s={s} size={76} />
          <Box style={{ flexDirection: "column", marginTop: 34 * s.scale }}>
            {visible(s).map(({ a, b, i, on }) => (
              <Box key={i} style={{ opacity: on ? 1 : 0, fontSize: 35 * s.scale, lineHeight: 1.28, padding: `${15 * s.scale}px 0`, borderTop: `2px solid ${c.ink}1c` }}>
                <Box style={{ width: 250, flexShrink: 0, opacity: 0.62 }}>{a}</Box><Box style={{ flex: 1, fontWeight: 600 }}>{b}</Box>
              </Box>
            ))}
          </Box>
          <Box style={{ marginTop: 32 * s.scale }}>
            <Box style={{ background: c.green, color: c.white, borderRadius: 16, padding: "18px 34px", fontSize: 33 * s.scale, fontWeight: 700 }}>{s.card.footer}</Box>
          </Box>
        </Box>
      </Box>
    </Frame>
  );
}

function notice(s: Scene) {
  const c = s.brand.colors;
  return (
    <Frame s={s} bg={c.blush} color={c.ink} accent={c.green} on={c.lime} center>
      <Box style={{ background: c.white, border: `3px solid ${c.ink}`, padding: 14 }}>
        <Box style={{ flex: 1, flexDirection: "column", alignItems: "center", border: `1px solid ${c.ink}`, padding: `${50 * s.scale}px 56px`, fontFamily: "Lora", textAlign: "center" }}>
          <Box style={{ fontSize: 32 * s.scale, fontStyle: "italic", lineHeight: 1.35 }}>{s.card.kicker}</Box>
          <Box style={{ fontSize: 84 * s.scale, fontWeight: 600, lineHeight: 1.08, margin: `${28 * s.scale}px 0`, justifyContent: "center" }}>{s.card.title}</Box>
          {visible(s).map(({ a, b, i, on }) => (
            <Box key={i} style={{ flexDirection: "column", alignItems: "center", opacity: on ? 1 : 0, marginBottom: 20 * s.scale, fontSize: 35 * s.scale, lineHeight: 1.36 }}>
              {a && <Box style={{ fontStyle: "italic", opacity: 0.7, fontSize: 29 * s.scale }}>{a}</Box>}<Box style={{ justifyContent: "center" }}>{b}</Box>
            </Box>
          ))}
          <Box style={{ width: 90, height: 2, background: c.ink, margin: `${12 * s.scale}px 0 ${22 * s.scale}px` }} />
          <Box style={{ fontSize: 32 * s.scale, lineHeight: 1.36, justifyContent: "center" }}>{s.card.footer}</Box>
        </Box>
      </Box>
    </Frame>
  );
}

function compare(s: Scene) {
  const c = s.brand.colors;
  return (
    <Frame s={s} bg={c.green} color={c.white} accent={c.lime} on={c.green} center>
      <Kicker s={s} color={c.lime} />
      <Title s={s} size={80} />
      <Box style={{ flexDirection: "column", marginTop: 40 * s.scale }}>
        {visible(s).map(({ a, b, i, on }) => (
          <Box key={i} style={{ marginBottom: 14, fontSize: (i === 0 ? 31 : 35) * s.scale, fontWeight: i === 0 ? 700 : 600, lineHeight: 1.22 }}>
            <Box style={{ width: 465, padding: `${20 * s.scale}px 28px`, borderRadius: 18, background: i === 0 ? "transparent" : "rgba(255,255,255,0.1)", color: i === 0 ? c.white : "rgba(255,255,255,0.86)" }}>{a}</Box>
            <Box style={{ width: 473, marginLeft: 14, padding: `${20 * s.scale}px 28px`, borderRadius: 18, background: i === 0 ? "transparent" : c.lime, color: i === 0 ? c.lime : c.green, opacity: on ? 1 : 0 }}>{b}</Box>
          </Box>
        ))}
      </Box>
      <Box style={{ fontSize: 34 * s.scale, fontWeight: 500, marginTop: 18, lineHeight: 1.3 }}>{s.card.footer}</Box>
    </Frame>
  );
}

function note(s: Scene) {
  const c = s.brand.colors;
  const last = s.card.items.length - 1;
  return (
    <Frame s={s} bg={c.green} color={c.white} accent={c.lime} on={c.green} center>
      <Box style={{ flexDirection: "column", background: c.lime, color: c.ink, padding: "54px 58px 58px", transform: s.variant % 2 ? "rotate(-1.2deg)" : "rotate(1.2deg)", boxShadow: "0 18px 40px rgba(0,0,0,0.25)" }}>
        <Box style={{ fontSize: 30 * s.scale, fontWeight: 600, color: c.green }}>{s.card.kicker}</Box>
        <Title s={s} size={66} style={{ margin: "10px 0 26px" }} />
        {visible(s).map(({ a, b, i, on }) => (
          <Box key={i} style={{ opacity: on ? 1 : 0, fontFamily: "Caveat", fontWeight: 700, fontSize: 50 * s.scale, lineHeight: 1.12, padding: `${9 * s.scale}px 0`, color: i === last ? c.green : c.ink }}>
            <Box style={{ width: 218, flexShrink: 0 }}>{a}</Box><Box style={{ flex: 1 }}>{b}</Box>
          </Box>
        ))}
        {s.card.footer && <Box style={{ fontSize: 32 * s.scale, fontWeight: 600, marginTop: 24, lineHeight: 1.3 }}>{s.card.footer}</Box>}
      </Box>
    </Frame>
  );
}

export const LAYOUTS: Record<string, Layout> = {
  photo: { image: true, titleMax: 60, items: [0, 0], draw: photo, guide: "One photo with words. kicker: 2 to 4 words that set the scene. title: the line. footer: one short sentence that turns the joke to the offer. items: empty." },
  type: { image: true, titleMax: 48, items: [0, 0], draw: (s) => panel(s, 104), guide: "Very large words above a photo. kicker: 2 to 4 words. title: at most 7 words. footer: one short sentence with the offer. items: empty." },
  chat: { image: false, titleMax: 45, items: [5, 6], draw: chat, guide: "An office group chat. kicker: the name of the group. title: a dry comment above the chat. items: messages, a = a department or role (never a person's name), b = the message, at most 60 characters. The last message ends the debate with our offer. footer: empty." },
  receipt: { image: false, titleMax: 36, items: [5, 6], draw: receipt, guide: "A till receipt. kicker: what the receipt is for. title: its heading. items: a = position (at most 28 characters), b = what it costs in words (at most 14 characters), never an invented amount. The last item is one dish at Bella&Bona with the real price range. footer: a dry thank-you line." },
  calendar: { image: false, titleMax: 36, items: [4, 5], draw: calendar, guide: "A calendar invitation. kicker: a dry comment above it. title: name of the meeting. items: a = field (time, place, agenda, participants...), at most 13 characters, b = value, at most 45 characters. Weave our offer into the fields. footer: the text of the accept button, at most 3 words." },
  notice: { image: false, titleMax: 34, items: [2, 3], draw: notice, guide: "A printed formal notice. kicker: the solemn opening line. title: who or what it is about. items: a = empty or a short lead-in, b = one sentence, at most 95 characters. footer: the closing line, which points to our offer." },
  compare: { image: false, titleMax: 45, items: [5, 5], draw: compare, guide: "Two columns. kicker: 2 to 4 words. title: the thought. items: the first item holds the two column headings, then four rows, a = the old way, b = with Bella&Bona. Each cell at most 34 characters. footer: one short closing sentence." },
  note: { image: false, titleMax: 40, items: [5, 6], draw: note, guide: "A handwritten note. kicker: whose note it is. title: its heading. items: a = day, time or number of the entry (at most 10 characters), b = the entry (at most 42 characters). The last entry is the turn to our offer. footer: one short sentence with the offer." },
};

/** Slides 2 and up of a carousel. */
export function slide(s: Scene, index: number, total: number) {
  const p = palette({ ...s, variant: s.variant + index });
  return (
    <Box style={{ width: s.w, height: s.h, flexDirection: "column", background: p.bg, color: p.fg, fontFamily: "Figtree" }}>
      {s.image && <img src={s.image} width={s.w} height={s.h * 0.5} style={{ objectFit: "cover" }} />}
      <Box data-box style={{ flex: 1, minHeight: 0, flexDirection: "column", padding: "64px 64px 20px", justifyContent: s.image ? "flex-start" : "center" }}>
        <Box data-fit style={{ flexDirection: "column", flexShrink: 0 }}>
          <Title s={s} size={s.image ? 68 : 96} color={p.accent} />
          <Box style={{ fontSize: (s.image ? 38 : 46) * s.scale, lineHeight: 1.34, fontWeight: 500, marginTop: 26 }}>{s.card.footer}</Box>
        </Box>
      </Box>
      <Box style={{ justifyContent: "space-between", alignItems: "center", padding: "0 64px 40px", fontSize: 22 }}>
        <img src={s.brand.logo(p.fg)} width={181} height={32} />
        <Box style={{ opacity: 0.75 }}>{s.image ? `${s.brand.labels[0]} · ` : ""}{`${index + 1} / ${total}`}</Box>
      </Box>
    </Box>
  );
}

/** Last slide of a carousel and last seconds of a film. */
export function end(s: Scene) {
  const c = s.brand.colors;
  return (
    <Box style={{ width: s.w, height: s.h, flexDirection: "column", alignItems: "center", background: c.green, color: c.white, fontFamily: "Figtree", padding: "0 80px 44px" }}>
      <Box data-box style={{ flex: 1, minHeight: 0, flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
        <Box data-fit style={{ flexDirection: "column", alignItems: "center", flexShrink: 0 }}>
          <img src={s.brand.logo(c.lime)} width={440} height={78} />
          <Title s={s} size={76} style={{ width: s.w - 160, marginTop: 70, textAlign: "center", justifyContent: "center" }} />
          <Box style={{ background: c.lime, color: c.green, fontSize: 42, fontWeight: 700, padding: "26px 50px", borderRadius: 80, marginTop: 60 }}>{s.brand.cta}</Box>
          <Box style={{ fontSize: 36, marginTop: 34, fontWeight: 500 }}>{s.brand.place}</Box>
        </Box>
      </Box>
      <Box style={{ fontSize: 26, opacity: 0.85, textAlign: "center" }}>{s.brand.labels.join(" · ")}</Box>
    </Box>
  );
}

/** Subtitle strip for films, on a transparent ground. */
export function subtitle(text: string, w: number, h: number, colors: Kit["colors"]) {
  return (
    <Box style={{ width: w, height: h, alignItems: "center", justifyContent: "center", fontFamily: "Figtree" }}>
      <Box style={{ background: colors.lime, color: colors.green, fontSize: 64, fontWeight: 800, lineHeight: 1.12, letterSpacing: -1, padding: "18px 34px 22px", borderRadius: 20, maxWidth: w - 120, textAlign: "center", justifyContent: "center" }}>{text}</Box>
    </Box>
  );
}

/** The hook above the first film scene, and the small print on every scene. */
export function overlay(s: Scene, hook: string | null) {
  const c = s.brand.colors;
  const tall = s.h / s.w > 1.5; // apps cover the top and bottom of a vertical film
  return (
    <Box style={{ width: s.w, height: s.h, flexDirection: "column", justifyContent: "space-between", fontFamily: "Figtree", color: c.white, padding: `${tall ? 250 : 56}px 64px ${tall ? 330 : 36}px`,
      // The label at the bottom must stay readable on a pale table too.
      backgroundImage: hook ? "linear-gradient(180deg, rgba(10,22,16,0.8) 0%, rgba(10,22,16,0.45) 32%, rgba(10,22,16,0) 52%, rgba(10,22,16,0) 66%, rgba(10,22,16,0.62) 82%, rgba(10,22,16,0.7) 100%)" : "linear-gradient(180deg, rgba(10,22,16,0) 66%, rgba(10,22,16,0.62) 82%, rgba(10,22,16,0.7) 100%)" }}>
      <Box data-box style={{ height: s.h * 0.3 }}>
        {hook && <Box data-fit style={{ width: s.w - 128, alignSelf: "flex-start", fontSize: 88 * s.scale, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2, flexShrink: 0 }}>{hook}</Box>}
      </Box>
      <Box style={{ justifyContent: "space-between", alignItems: "center" }}>
        <img src={s.brand.logo(c.white)} width={181} height={32} />
        <Box style={{ fontSize: 28, fontWeight: 600 }}>{s.brand.labels.join(" · ")}</Box>
      </Box>
    </Box>
  );
}
