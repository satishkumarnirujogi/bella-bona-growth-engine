import "server-only";
import { createHash } from "node:crypto";
import { CAPTION, checkLengths, checkText, type Check } from "./check";
import { brandFacts, loadContext, sql } from "./config";
import { listAds } from "./gallery";

const EDITED = "Text around the ad";

/** Saves the text above and below an ad as a person wrote it. The picture or film stays as it is.
    The approval belongs to one exact version, so a changed text asks for a new one. */
export async function editCaption(key: string, text: string, headline: string): Promise<void> {
  const [ad] = await listAds({ key });
  if (!ad) throw new Error("This ad does not exist");
  const next = { primary_text: text.trim(), headline: headline.trim() };
  if (next.primary_text === ad.copy.primary_text && next.headline === ad.copy.headline) return;

  const ctx = await loadContext(ad.campaign_id);
  const wrong = [
    ...checkText([next.primary_text, next.headline], brandFacts(ctx), ctx.kit.allowed_numbers),
    checkLengths([{ name: "The text", text: next.primary_text, max: CAPTION.text }, { name: "The headline", text: next.headline, max: CAPTION.headline }]),
  ].find((c) => !c.passed);
  if (wrong) throw new Error(`Not saved. ${wrong.reason}`);

  const report: Check[] = [...ad.qc_report.filter((c) => c.check !== EDITED), { check: EDITED, passed: true, reason: "Written by a person. Numbers and forbidden wording were checked, the rest was not." }];
  await sql().begin(async (tx) => {
    const [row] = await tx<{ id: string; content_hash: string | null }[]>`select id, content_hash from b3_creative.creative where key = ${key} for update`;
    const hash = createHash("sha256").update(`${row.content_hash}${JSON.stringify(next)}`).digest("hex");
    await tx`update b3_creative.creative set copy = copy || ${tx.json(next)}, qc_report = ${tx.json(report)}, content_hash = ${hash} where id = ${row.id}`;
    if (ad.qc_status === "passed") await tx`insert into core.approval (subject_type, subject_id, content_hash, title, preview) values ('creative', ${row.id}, ${hash},
      ${`${ad.angle_label} (${ad.format}, ${ad.platform})`}, ${tx.json({ hook: ad.hook, text: next.primary_text, headline: next.headline, reader: ad.persona_label, open: `/b3_creative/${key}` })})`;
  });
}
