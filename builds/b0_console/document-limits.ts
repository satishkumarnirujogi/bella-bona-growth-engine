/** Vercel accepts at most 4.5 MB per request. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Characters of all documents together, about 12 pages. The agent reads them on every turn, so more would make it slow. */
export const MAX_TEXT = 30_000;
export const MAX_INSTRUCTIONS = 3_000;
