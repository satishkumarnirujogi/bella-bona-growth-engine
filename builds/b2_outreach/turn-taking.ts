import type { Line } from "./call";

/** Sounds that hold the floor and say nothing yet. */
const HESITATION = /^(u+h*m*|e+r+m*|h*m+|m+-?h+m*|a+h+|ä+h*m*|ö+h*m*|e+h+m*|o+h*|well|else|actually|also|naja|or|and|but|so|oder|und|aber)$/i;
/** Said to show that one is listening. While the agent speaks, this is no reason to stop. */
const NODDING = /^(yes|yeah|yep|okay|ok|right|sure|i see|alright|ja|jaja|genau|okay gut|gut|stimmt|verstehe|klar)$/i;
/** Nobody ends a sentence with these words. */
const GOES_ON = /(?:^|\s)(or|or else|i mean|i think|let me think|ich meine|ich glaube|and|but|because|if|the|a|an|my|our|your|of|with|oder|und|aber|weil|dass|wenn|ob|mein|meine|unser|unsere|ein|eine|einen)$/i;

const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();

export const isHesitation = (text: string) => bare(text).split(" ").every((word) => !word || HESITATION.test(word));

/** The prospect paused in the middle of a sentence. */
export const isUnfinished = (text: string) => isHesitation(text) || GOES_ON.test(bare(text)) || /(\.\.\.|…|,|-)$/.test(text.trim());

/** Sound during the agent's turn that is no interruption: a hesitation, a nod, or the agent's own voice from the loudspeaker. */
export function isNoInterruption(text: string, agent: string): boolean {
  const heard = bare(text);
  return isHesitation(text) || NODDING.test(heard) || heard.split(" ").every((word) => NODDING.test(word)) || (heard.split(" ").length >= 3 && ` ${bare(agent)} `.includes(` ${heard} `));
}

/** The loudspeaker can leave a piece of the agent's sentence in front of what the prospect said. */
export function withoutEcho(text: string, agent: string): string {
  const [first, ...rest] = text.split(/(?<=[.?!])\s+/);
  return rest.length && bare(first).split(" ").length >= 3 && ` ${bare(agent)} `.includes(` ${bare(first)} `) ? rest.join(" ") : text;
}

/** The transcript as it really went: the agent's last line only as far as it was heard. If none of it was, the prospect was still speaking. */
export function addHeard(transcript: Line[], heard: string, cut: number | undefined, at: string): Line[] {
  const lines = [...transcript];
  const last = lines.at(-1);
  if (cut !== undefined && last?.role === "agent" && cut < last.text.length) {
    const text = last.text.slice(0, cut + 1).replace(/\s*\S*$/, "");
    const before = lines.at(-2);
    if (text.length >= 10) lines[lines.length - 1] = { ...last, text: `${text}…` };
    else if (before?.role === "prospect") {
      lines.splice(-2, 2, { ...before, ...(last.no_recording && { no_recording: true }), text: `${before.text} ${heard}` });
      return lines;
    }
  }
  return [...lines, { role: "prospect", text: heard, at }];
}
