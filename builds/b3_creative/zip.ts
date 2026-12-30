import { unzipSync } from "fflate";

/** What one file of an ad may weigh, and how much of it fits into one request: the hosting accepts at most 4.5 MB. */
export const MAX_FILE = 10 * 1024 * 1024;
export const PART_SIZE = 4 * 1024 * 1024;

/** Files by name, without their folders. A zip counts as the files inside it. Runs in the browser. */
export async function openFiles(chosen: { name: string; arrayBuffer(): Promise<ArrayBuffer> }[]): Promise<Map<string, Blob>> {
  const found = new Map<string, Blob>();
  for (const file of chosen) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!file.name.toLowerCase().endsWith(".zip")) { found.set(file.name, new Blob([bytes])); continue; }
    for (const [path, content] of Object.entries(unzipSync(bytes))) {
      if (!/[\\/]$/.test(path)) found.set(path.split(/[\\/]/).pop()!, new Blob([new Uint8Array(content)]));
    }
  }
  return found;
}
