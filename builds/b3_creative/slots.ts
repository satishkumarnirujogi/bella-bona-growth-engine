import type { Angle, Format, Kit, Persona, Platform } from "./config";
import type { Slot } from "./write";

export type Past = { key: string; angle: string; persona: string; format: Format; platform: Platform; hook: string };

/** Splits a number over the formats in the proportions of the kit. */
export function shareOut(count: number, mix: Kit["mix"], allowed: Format[]): Format[] {
  const total = allowed.reduce((sum, f) => sum + mix[f], 0);
  if (!total) throw new Error("The mix in the brand kit has no share for these formats");
  const exact = allowed.map((f) => ({ f, share: (count * mix[f]) / total }));
  const counts = new Map(exact.map(({ f, share }) => [f, Math.floor(share)]));
  const rest = count - [...counts.values()].reduce((a, b) => a + b, 0);
  exact.sort((a, b) => (b.share % 1) - (a.share % 1)).slice(0, rest).forEach(({ f }) => counts.set(f, counts.get(f)! + 1));
  return allowed.flatMap((f) => Array<Format>(counts.get(f)!).fill(f));
}

/**
 * Decides what the next batch tests. Winners get variations that change one thing at a time, so the result can be explained.
 * The rest explores what has been tried least. `readers` fixes how many ads each reader gets and must add up to `count`.
 */
export function pickSlots(input: {
  count: number; angles: Angle[]; personas: Persona[]; kit: Pick<Kit, "mix" | "explore_share">; past: Past[]; winners: Past[]; formats?: Format[]; readers?: Record<string, number>;
}): Slot[] {
  const { count, angles, kit, past, readers } = input;
  const personas = readers ? input.personas.filter((p) => readers[p.key] > 0) : input.personas;
  const formats = input.formats ?? (Object.keys(kit.mix) as Format[]);
  if (!angles.length || !personas.length) throw new Error("There must be at least one active angle and one persona");
  const angleOf = (key: string) => angles.find((a) => a.key === key);
  const allows = (a: Angle, f: Format) => a.formats.length === 0 || a.formats.includes(f);
  const slots: Slot[] = [];
  const winners = input.winners.filter((w) => angleOf(w.angle) && personas.some((p) => p.key === w.persona));

  const uses = { angle: new Map<string, number>(), persona: new Map<string, number>() };
  const bump = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
  // Earlier batches count for less, so that a new batch still spreads evenly within itself.
  for (const p of past) { bump(uses.angle, p.angle, 0.5); bump(uses.persona, p.persona, 0.1); }
  const add = (slot: Slot) => { slots.push(slot); bump(uses.angle, slot.angle.key); bump(uses.persona, slot.persona.key); };

  const fits = (angle: Angle, persona: Persona) => angle.personas.includes(persona.key) || angle.personas.length === 0;
  const left = (key: string) => (readers ? readers[key] - slots.filter((s) => s.persona.key === key).length : Infinity);
  const pickPersona = (angle: Angle, not: string[] = []) => {
    const cost = (p: Persona) => (readers ? -left(p.key) : uses.persona.get(p.key) ?? 0) + (fits(angle, p) ? 0 : 2)
      + (not.includes(p.key) || slots.some((s) => s.angle.key === angle.key && s.persona.key === p.key) ? 10 : 0);
    return personas.filter((p) => left(p.key) > 0).reduce((best, p) => (cost(p) < cost(best) ? p : best));
  };

  const repeat = winners.length ? Math.round(count * (1 - kit.explore_share)) : 0;
  for (let i = 0; i < repeat; i++) {
    const w = winners[i % winners.length];
    const angle = angleOf(w.angle)!;
    const same = personas.find((p) => p.key === w.persona)!;
    const change = Math.floor(i / winners.length) % 3;
    const others = formats.filter((f) => f !== w.format && allows(angle, f));
    const slot: Slot = { angle, persona: same, format: w.format, platform: w.platform, winner: { key: w.key, hook: w.hook } };
    if (change === 1 && others.length) slot.format = others[i % others.length];
    if (change === 2) slot.persona = pickPersona(angle, [w.persona]);
    if (left(slot.persona.key) > 0) add(slot); // otherwise this reader has all its ads and the place goes to a new idea
  }

  for (const [i, format] of shareOut(count - slots.length, kit.mix, formats).entries()) {
    const candidates = angles.filter((a) => allows(a, format));
    if (!candidates.length) throw new Error(`No active angle allows the format "${format}"`);
    // Prefer angles that work only in few formats, or they would never get their turn.
    const cost = (a: Angle) => (uses.angle.get(a.key) ?? 0) + (slots.some((s) => s.angle.key === a.key && s.format === format) ? 5 : 0) - (a.formats.length ? 0.1 : 0);
    const angle = candidates.reduce((best, a) => (cost(a) < cost(best) ? a : best));
    add({ angle, persona: pickPersona(angle), format, platform: i % 2 ? "linkedin" : "meta" });
  }
  return slots;
}
