// Runs the engine from a terminal or a scheduler:
//   npm run leads -w builds/b1_leads -- run nuremberg
//   npm run leads -w builds/b1_leads -- rescore nuremberg
//   npm run leads -w builds/b1_leads -- hiring nuremberg     (new job ads on the career pages only)
//   npm run leads -w builds/b1_leads -- emails nuremberg     (general addresses, from the pages already saved)
//   npm run leads -w builds/b1_leads -- csv nuremberg > leads.csv
import { db } from "../../shared/db";
import { leadsCsv } from "./csv";
import { findEmails, refreshHiring, rescore, startRun, step } from "./engine";
import { pickProviders } from "./providers";

const [command, campaign] = process.argv.slice(2);
if (!campaign || !["run", "rescore", "hiring", "emails", "csv"].includes(command)) {
  console.error("Usage: run|rescore|hiring|emails|csv <campaign key>");
  process.exit(1);
}
const sql = db("b1_leads");
try {
  if (command === "csv") process.stdout.write(await leadsCsv(sql, campaign));
  else if (command === "rescore") console.log(`${await rescore(sql, campaign)} companies scored`);
  else if (command === "hiring") console.log(`${await refreshHiring(sql, campaign, pickProviders, console.log)} job ads found`);
  else if (command === "emails") console.log(`${await findEmails(sql, campaign, console.log)} addresses found`);
  else {
    const run = await startRun(sql, campaign);
    for (let done = false, failures = 0; !done; ) {
      try {
        const progress = await step(sql, run, pickProviders);
        console.log(`[${progress.phase}] ${progress.message}`);
        done = progress.done;
        failures = 0;
      } catch (error) {
        if (++failures === 4) throw error;
        console.log(`[problem] ${String(error).slice(0, 300)}, trying again`);
        await new Promise((r) => setTimeout(r, failures * 15_000));
      }
    }
  }
} finally {
  await sql.end();
}
