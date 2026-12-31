import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Build } from "./db";
import type { FileData } from "./ports";

// One private bucket. Nothing in it has a public address; people see files through short-lived links.
const BUCKET = "files";
const MAX_BYTES = 50 * 1024 * 1024; // the most Supabase's free plan accepts per file
const LOCAL_DIR = ".files";
const PART = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/** Saves and opens files of one build. Store the returned path in your table, never a link. */
export function files(build: Build) {
  // A build reaches its own files. The console reaches all, to show them for approval and to erase them.
  function own(path: string): string {
    const parts = path.split("/");
    if (parts.length !== 3 || !parts.every((part) => PART.test(part))) throw new Error(`Not a file path: ${path}`);
    if (build !== "b0_console" && parts[0] !== build) throw new Error(`${build} cannot use ${path}`);
    return path;
  }

  return {
    /** Saves a file and returns its path. The same name replaces the earlier file, so a step may run twice. */
    async put(campaignKey: string, name: string, file: FileData): Promise<string> {
      const path = own(`${build}/${campaignKey}/${name}`);
      if (file.bytes.byteLength > MAX_BYTES) throw new Error(`${path} is larger than 50 MB`);
      const remote = connection();
      if (remote) {
        await remote(`object/${BUCKET}/${path}`, {
          method: "POST",
          headers: { "content-type": file.mimeType, "x-upsert": "true" },
          body: new Blob([new Uint8Array(file.bytes)], { type: file.mimeType }),
        });
      } else {
        await mkdir(dirname(join(LOCAL_DIR, path)), { recursive: true });
        await writeFile(join(LOCAL_DIR, path), file.bytes);
        await writeFile(join(LOCAL_DIR, `${path}.type`), file.mimeType);
      }
      return path;
    },

    async get(path: string): Promise<FileData> {
      own(path);
      const remote = connection();
      if (!remote) return readLocal(path);
      const response = await remote(`object/authenticated/${BUCKET}/${path}`);
      return {
        bytes: new Uint8Array(await response.arrayBuffer()),
        mimeType: response.headers.get("content-type") ?? "application/octet-stream",
      };
    },

    /** A link for an <audio>, <img> or <video> tag. Make a new one on each page load. */
    async link(path: string, seconds = 3600): Promise<string> {
      own(path);
      const remote = connection();
      if (!remote) {
        const file = await readLocal(path);
        return `data:${file.mimeType};base64,${Buffer.from(file.bytes).toString("base64")}`;
      }
      const response = await remote(`object/sign/${BUCKET}/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ expiresIn: seconds }),
      });
      const { signedURL } = (await response.json()) as { signedURL: string };
      return `${process.env.SUPABASE_URL}/storage/v1${signedURL}`;
    },

    async remove(path: string): Promise<void> {
      own(path);
      const remote = connection();
      if (remote) {
        await remote(`object/${BUCKET}`, {
          method: "DELETE",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ prefixes: [path] }),
        });
      } else {
        await rm(join(LOCAL_DIR, path), { force: true });
        await rm(join(LOCAL_DIR, `${path}.type`), { force: true });
      }
    },
  };
}

async function readLocal(path: string): Promise<FileData> {
  const [bytes, mimeType] = await Promise.all([
    readFile(join(LOCAL_DIR, path)),
    readFile(join(LOCAL_DIR, `${path}.type`), "utf8"),
  ]);
  return { bytes: new Uint8Array(bytes), mimeType };
}

/** Supabase Storage, or null on a developer's machine without keys, where files go to .files/ instead. */
function connection() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url && !key && !process.env.VERCEL) return null;
  if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY must both be set (see .env.example)");

  return async (path: string, init: RequestInit = {}): Promise<Response> => {
    const headers = new Headers(init.headers);
    headers.set("apikey", key);
    // Older service_role keys are JWTs and also go here. The newer sb_secret_ keys must not.
    if (!key.startsWith("sb_")) headers.set("authorization", `Bearer ${key}`);
    const response = await fetch(`${url}/storage/v1/${path}`, { ...init, headers, signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Storage ${response.status} for ${path}: ${await response.text()}`);
    return response;
  };
}
