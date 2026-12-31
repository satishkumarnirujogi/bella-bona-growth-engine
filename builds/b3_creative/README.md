# Creative engine

Brief in, finished and checked ad out. The page is `/b3_creative`, behind `CONSOLE_PASSWORD`.

1. **Plan** (`batch.ts`, `slots.ts`): spreads a batch over angles, readers and formats, and writes all hooks together so that they differ.
2. **Write** (`write.ts`): one writer per ad, limited to the claims in the brand kit. Rules in `check.ts` run before any money goes into pictures.
3. **Make** (`assemble.ts`, `layouts.tsx`, `render.ts`, `film.ts`): photos and the first film scene come from a model. A second model looks at every photo up close before it is used, and a photo with faults is taken again, up to three times. Words, logo, button and labels are drawn by our own code, so they are always spelled correctly.
4. **Check** (`review.ts`): a second model looks at the finished ad, and a speech recogniser listens to the voice. A rejected ad gets one correction. What still fails is kept and shown as rejected.
5. **Learn** (`results.ts`): ad results come back through the ad key in the link. Winners are varied one thing at a time, the rest of the batch tries new ideas.

An ad that passes asks for approval in the console and sends `creative.ready`. Nothing is published.

## Changing it without code

| You want | Do this |
| --- | --- |
| A new city | Row in `core.campaign`. Until the city is in `served_cities`, ads say that we start there soon |
| A new reader | Row in `core.vocab` with kind `persona`. The next batch uses it |
| Several types of ads in one batch | "Make a batch" > "Add another type": number, reader, format and platform for each |
| A new angle | The form at the bottom of the page, or a row in `b3_creative.angle` |
| Colours, tone, claims, voices, sizes, share of formats, largest batch (`batch`), costs for the estimate (`cost_usd`) | `b3_creative.kit`. A row with a `campaign_id` changes one city |
| Another language | Add it to `labels`, `ctas` and `voices` in the kit |
| No generated film clips (saves 10 cents per video) | `clip_seconds: 0` in the kit |
| What photos look like and may show | `image_style` in the kit, and `look` of an angle |
| Another model | `providers` setting, for example `{"image": {"model": "...", "resolution": "2K"}}`. Uses: text, review, photo_check, image, video, speech, transcription |

A new design is the only thing that needs code: one function in `layouts.tsx`, and a small picture of it in `app/b3_creative/designs/`.

## From a terminal

```
npm run creatives -w builds/b3_creative -- make nuremberg 30
npm run creatives -w builds/b3_creative -- resume nuremberg
npm run creatives -w builds/b3_creative -- export nuremberg <folder>
npm run creatives -w builds/b3_creative -- import nuremberg <folder>
```

`import` loads an exported folder into another database without paying for the ads again. The page can do the same: "Load finished ads" takes the folder as a zip file, or all its files at once, up to 10 MB per file. Set `APP_URL` before `export` to get full links in the list.

The three dots beside the text of an ad open "Edit" and "Delete". "Edit" changes the text above and below an ad (`caption.ts`). Numbers and forbidden wording are checked before saving, at no cost. The words inside the picture or film stay, because they need a new picture. A changed text asks for a new approval.

"Delete" on an ad only hides it (`creative.hidden_at`): it leaves the lists, the export and "What works", and waits under "Deleted ads" to be brought back. Its files, results and costs stay, and an older version does not come back in its place.

Needs `DATABASE_URL_B3_CREATIVE` and `OPENROUTER_API_KEY`, and the two Supabase variables for file storage. Tests: `npm test -w builds/b3_creative`.

## Good to know

- Every ad with generated pictures or voices says so (EU AI Act, article 50), and audio spots say it aloud. Jokes with office roles are marked "Fiktive Szene".
- Films are cut with FFmpeg instead of Remotion, because Remotion needs a paid licence for companies with more than three people.
- The two music tracks were generated with Google Lyria 3 for this project.
- "Simulate a week" invents numbers. They are stored as simulated and disappear from the page as soon as real results are loaded.
