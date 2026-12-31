import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { files } from "@/shared/files";
import { assemble, Studio, type Made } from "./assemble";
import { CAPTION, checkLengths, checkText, type Check } from "./check";
import { brandFacts, loadContext, sql, type Context } from "./config";
import { LAYOUTS } from "./layouts";
import { isAboutPictures, isAboutWords, PHOTO, review } from "./review";
import { type Brief, type Copy, wordsOf, writeCopy } from "./write";

/** Rules that the words must meet before any money is spent on pictures. */
export function checkCopy(ctx: Context, brief: Brief, copy: Copy, layoutKey: string): Check[] {
  const layout = LAYOUTS[layoutKey];
  const showsCard = brief.format === "static" || brief.format === "carousel" || (brief.format === "video" && !layout.image);
  const problems: string[] = [];
  if (!ctx.ctas.includes(copy.cta)) problems.push(`cta must be one of ${ctx.ctas.join(", ")}`);
  if (showsCard && copy.card.items.length > layout.items[1]) problems.push(`the card has ${copy.card.items.length} items, at most ${layout.items[1]} are allowed`);
  if (showsCard && copy.card.items.length < layout.items[0]) problems.push(`the card has ${copy.card.items.length} items, at least ${layout.items[0]} are needed`);
  if (brief.format === "carousel" && copy.slides.length !== 3) problems.push("there must be exactly 3 slides");
  if (brief.format === "video" && copy.scenes.length !== 4) problems.push("there must be exactly 4 scenes");
  if (brief.format === "audio" && copy.lines.length < 4) problems.push("there must be at least 4 lines");
  const needsPhoto = brief.format === "audio" || ((brief.format === "static" || brief.format === "carousel") && layout.image);
  if (needsPhoto && !copy.photo) problems.push("photo is missing");
  if (brief.format === "video" && copy.scenes.some((s, i) => !s.photo && (layout.image || i !== 1))) problems.push("a scene has no photo");
  return [
    ...checkText([brief.hook, ...wordsOf(copy)], brandFacts(ctx), ctx.kit.allowed_numbers),
    checkLengths([
      { name: "primary_text", text: copy.primary_text, max: CAPTION.text }, { name: "headline", text: copy.headline, max: CAPTION.headline },
      ...(showsCard ? [{ name: "card.title", text: copy.card.title, max: layout.titleMax + 8 }] : []),
      ...copy.slides.flatMap((s, i) => [{ name: `slide ${i + 1} title`, text: s.title, max: 46 }, { name: `slide ${i + 1} text`, text: s.text, max: 160 }]),
      ...(brief.format === "video" ? [{ name: "all scenes together", text: copy.scenes.map((s) => s.voice).join(" "), max: 330 }] : []),
      ...(brief.format === "audio" ? [{ name: "all lines together", text: copy.lines.map((l) => l.text).join(" "), max: 460 }] : []),
    ]),
    { check: "Complete", passed: problems.length === 0, reason: problems.join("; ") || "Every part this format needs is there" },
  ];
}

/** Brief in, finished and checked creative out. Returns its key. */
export async function makeCreative(briefId: string): Promise<{ key: string; passed: boolean }> {
  const db = sql();
  const [brief] = await db<Brief[]>`select id, campaign_id, batch, persona, angle, hook, format, platform, inspired_by from b3_creative.brief where id = ${briefId}`;
  if (!brief) throw new Error("This brief does not exist");
  const ctx = await loadContext(brief.campaign_id);
  const angle = ctx.angles.find((a) => a.key === brief.angle);
  const persona = ctx.personas.find((p) => p.key === brief.persona);
  if (!angle || !persona) throw new Error(`The ${angle ? "persona" : "angle"} of this brief is no longer active`);
  if (!LAYOUTS[angle.layout]) throw new Error(`There is no layout called "${angle.layout}"`);

  const key = `${ctx.campaign.key}_${brief.format}_${angle.key}_${randomBytes(3).toString("hex")}`.replace(/[^a-z0-9_-]/g, "-");
  const variant = randomBytes(1)[0] % 6;
  const [run] = await db<{ id: string }[]>`insert into core.run (campaign_id, kind) values (${ctx.campaign.id}, 'make') returning id`;
  const studio = new Studio(ctx, angle);
  let textCost = 0;
  const started = Date.now();
  try {
    const notes = (await db<{ note: string }[]>`
      select a.note from core.approval a join b3_creative.creative c on c.id = a.subject_id
       where a.subject_type = 'creative' and a.status = 'rejected' and a.note is not null and c.brief_id = ${brief.id}`).map((r) => r.note);

    const write = async (problems: string[], previous?: Copy): Promise<{ copy: Copy; checks: Check[] }> => {
      for (let attempt = 1; ; attempt++) {
        const answer = await writeCopy(ctx, brief, angle, persona, problems, previous);
        textCost += answer.costUsd;
        const checks = checkCopy(ctx, brief, answer.value, angle.layout);
        const failed = checks.filter((c) => !c.passed);
        if (failed.length === 0 || attempt === 3) return { copy: answer.value, checks };
        problems = failed.map((f) => f.reason);
        previous = answer.value;
      }
    };

    let { copy, checks } = await write(notes);
    let made: Made | undefined;
    let corrected = "";
    if (checks.every((c) => c.passed)) {
      for (let round = 1; ; round++) {
        made = await assemble(ctx, brief, angle, copy, studio, variant);
        const opinion = await review(ctx, brief, copy, made);
        textCost += opinion.costUsd;
        const failed = opinion.value.filter((c) => !c.passed);
        failed.push(...(studio.faults.length ? [{ check: PHOTO, passed: false, reason: studio.faults.join(" ") }] : []));
        const report = [...checks, ...opinion.value.filter((c) => c.check !== PHOTO || !studio.faults.length), ...failed.filter((c) => c.check === PHOTO && studio.faults.length > 0).slice(-1)];
        // One correction, and only if there is time for it before the hosting limit.
        if (failed.length === 0 || round === 2 || Date.now() - started > 150_000) { checks = report; break; }
        corrected = failed.map((f) => `${f.check}: ${f.reason}`).join("; ");
        if (isAboutPictures(failed)) studio.newPictures();
        if (isAboutWords(failed)) {
          const next = await write(failed.map((f) => f.reason), copy);
          if (next.checks.some((c) => !c.passed)) { checks = report; break; }
          ({ copy, checks } = next);
        }
      }
    }
    if (corrected) checks.push({ check: "Corrected once", passed: true, reason: corrected });

    const passed = made !== undefined && checks.every((c) => c.passed);
    const paths: string[] = [];
    const hash = createHash("sha256").update(JSON.stringify(copy));
    for (const { name, file } of made?.files ?? []) {
      hash.update(file.bytes);
      paths.push(await files("b3_creative").put(ctx.campaign.key, key + name, file));
    }
    const contentHash = hash.digest("hex");
    const cost = textCost + studio.cost;
    await db.begin(async (tx) => {
      const [saved] = await tx<{ id: string }[]>`
        insert into b3_creative.creative (key, brief_id, copy, asset_paths, qc_status, qc_report, content_hash, cost_usd)
        values (${key}, ${brief.id}, ${tx.json(copy)}, ${paths}, ${passed ? "passed" : "failed"}, ${tx.json(checks)}, ${contentHash}, ${cost}) returning id`;
      if (passed) {
        await tx`insert into core.approval (subject_type, subject_id, content_hash, title, preview) values ('creative', ${saved.id}, ${contentHash},
          ${`${angle.label} (${brief.format}, ${brief.platform})`}, ${tx.json({ hook: brief.hook, text: copy.primary_text, headline: copy.headline, reader: persona.label, open: `/b3_creative/${key}` })})`;
        await tx`insert into core.event (type, campaign_id, summary, data) values ('creative.ready', ${ctx.campaign.id}, ${`New ${brief.format} ad: ${angle.label}`},
          ${tx.json({ creative_key: key, persona: persona.key, angle: angle.key, format: brief.format })})`;
      }
      await tx`update core.run set status = 'done', finished_at = now(), cost_usd = ${cost}, stats = ${tx.json({ creative: key, passed })} where id = ${run.id}`;
    });
    return { key, passed };
  } catch (error) {
    await db`update core.run set status = 'failed', finished_at = now(), cost_usd = ${textCost + studio.cost}, error = ${String(error).slice(0, 500)} where id = ${run.id}`;
    throw error;
  }
}
