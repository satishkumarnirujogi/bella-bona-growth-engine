// Runs the engine from a terminal or a scheduler. Needs DATABASE_URL_B3_CREATIVE and OPENROUTER_API_KEY.
//   npm run creatives -w builds/b3_creative -- make nuremberg 30        a new batch
//   npm run creatives -w builds/b3_creative -- resume nuremberg         finishes briefs that have no ad yet
//   npm run creatives -w builds/b3_creative -- export nuremberg <dir>   ads, texts and quality reports as one folder
//   npm run creatives -w builds/b3_creative -- import nuremberg <dir>   loads such a folder into another database
import { resolve } from "node:path";
process.chdir(resolve(import.meta.dirname, "../..")); // files are found from the root of the repository, as in the app

const { openBriefs, planBatch } = await import("./batch");
const { listCampaigns, sql } = await import("./config");
const { exportFolder, importFolder } = await import("./folder");
const { makeCreative } = await import("./make");

const [command, campaignKey, argument] = process.argv.slice(2);
const campaign = (await listCampaigns()).find((c) => c.key === campaignKey);
try {
  if (!campaign) throw new Error("Usage: make|resume|export|import <campaign key> [count or folder]");
  if (command === "make" || command === "resume") {
    const briefs = command === "make" ? (await planBatch(campaign.id, [{ count: Number(argument) }])).briefs : await openBriefs(campaign.id);
    console.log(`${briefs.length} briefs`);
    const work = async () => {
      for (let id = briefs.shift(); id; id = briefs.shift()) {
        const began = Date.now();
        await makeCreative(id).then(
          ({ key, passed }) => console.log(`${passed ? "passed" : "FAILED CHECK"}  ${key}  ${Math.round((Date.now() - began) / 1000)} s`),
          (error) => { console.error(`error  ${id}  ${error}`); process.exitCode = 1; },
        );
      }
    };
    await Promise.all([work(), work(), work()]);
  } else if (command === "export" && argument) console.log(`${await exportFolder(campaign, argument)} ads exported`);
  else if (command === "import" && argument) console.log(`${await importFolder(campaign, argument)} ads imported`);
  else throw new Error("Usage: make|resume|export|import <campaign key> [count or folder]");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql().end();
}
