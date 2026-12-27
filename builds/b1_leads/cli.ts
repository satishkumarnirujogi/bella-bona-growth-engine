// Runs the engine from a terminal or a scheduler:
//   npm run leads -w builds/b1_leads -- run nuremberg
//   npm run leads -w builds/b1_leads -- rescore nuremberg
//   npm run leads -w builds/b1_leads -- csv nuremberg > leads.csv
import { db } from "../../shared/db";
import { leadsCsv } from "./csv";
import { rescore, startRun, step } from "./engine";
import { pickProviders } from "./providers";

const [command, campaign] = process.argv.slice(2);
if (!campaign || !["run", "rescore", "csv"].includes(command)) {
  console.error("Usage: run|rescore|csv <campaign key>");
  process.exit(1);
}
const sql = db("b1_leads");
try {
  if (command === "csv") process.stdout.write(await leadsCsv(sql, campaign));
  else if (command === "rescore") console.log(`${await rescore(sql, campaign)} companies scored`);
  else {
    const run = await startRun(sql, campaign);
    for (let done = false; !done; ) {
      const progress = await step(sql, run, pickProviders);
      console.log(`[${progress.phase}] ${progress.message}`);
      done = progress.done;
    }
  }
} finally {
  await sql.end();
}
