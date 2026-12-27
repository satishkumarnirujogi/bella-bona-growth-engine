import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import satori, { type Font } from "satori";
import sharp from "sharp";
import type { ReactNode } from "react";
import type { FileData } from "@/shared/ports";
import type { Scene } from "./layouts";

// Next.js copies these files into the deployed app because each path is spelled out here.
const root = process.cwd();
const font = async (path: string, name: string, weight: Font["weight"], style: Font["style"] = "normal"): Promise<Font> =>
  ({ name, weight, style, data: await readFile(path) });

let fonts: Promise<Font[]> | undefined;
const loadFonts = () => fonts ??= Promise.all([
  font(join(root, "node_modules/@fontsource/figtree/files/figtree-latin-500-normal.woff2"), "Figtree", 500),
  font(join(root, "node_modules/@fontsource/figtree/files/figtree-latin-600-normal.woff2"), "Figtree", 600),
  font(join(root, "node_modules/@fontsource/figtree/files/figtree-latin-700-normal.woff2"), "Figtree", 700),
  font(join(root, "node_modules/@fontsource/figtree/files/figtree-latin-800-normal.woff2"), "Figtree", 800),
  font(join(root, "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2"), "Plex Mono", 400),
  font(join(root, "node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2"), "Plex Mono", 600),
  font(join(root, "node_modules/@fontsource/lora/files/lora-latin-500-normal.woff2"), "Lora", 500),
  font(join(root, "node_modules/@fontsource/lora/files/lora-latin-600-normal.woff2"), "Lora", 600),
  font(join(root, "node_modules/@fontsource/lora/files/lora-latin-500-italic.woff2"), "Lora", 500, "italic"),
  font(join(root, "node_modules/@fontsource/caveat/files/caveat-latin-700-normal.woff2"), "Caveat", 700),
]);

export async function loadLogo(): Promise<Scene["brand"]["logo"]> {
  const svg = await readFile(join(root, "builds/b3_creative/assets/logo.svg"), "utf8");
  return (color) => `data:image/svg+xml;base64,${Buffer.from(svg.replaceAll("currentColor", color)).toString("base64")}`;
}

/** Draws at full text size and shrinks until everything fits. `fits` is false if even the smallest size is too big. */
export async function draw(make: (scale: number) => ReactNode, width: number, height: number): Promise<{ png: Buffer; fits: boolean }> {
  for (let scale = height / width > 1.2 ? 1.16 : 1; ; scale -= 0.07) {
    const boxes: number[] = [];
    let fits = true;
    const svg = await satori(make(scale), {
      width, height, fonts: await loadFonts(),
      onNodeDetected(node) {
        const props = node.props as Record<string, unknown>;
        if ("data-box" in props) boxes.push(node.top + node.height);
        // One pixel of tolerance for rounding. A box is reported before what it holds.
        if ("data-fit" in props && node.top + node.height > boxes[boxes.length - 1] + 1) fits = false;
        if ("data-fit" in props && node.top < 0) fits = false;
        if (node.textContent && (node.left < -1 || node.left + node.width > width + 1)) fits = false;
      },
    });
    if (fits || scale < 0.6) return { png: await sharp(Buffer.from(svg), { unlimited: true }).png({ compressionLevel: 3 }).toBuffer(), fits };
  }
}

export const toJpeg = async (image: Buffer): Promise<FileData> =>
  ({ bytes: await sharp(image).jpeg({ quality: 86, mozjpeg: true }).toBuffer(), mimeType: "image/jpeg" });

/** Crops a photo to the size it is shown at, so that the drawing stays small. The subject is asked for in the lower part, so the top goes first. */
export async function photoUrl(photo: FileData, width: number, height: number): Promise<string> {
  const bytes = await sharp(photo.bytes).resize(Math.round(width), Math.round(height), { fit: "cover", position: "bottom" }).jpeg({ quality: 92 }).toBuffer();
  return `data:image/jpeg;base64,${bytes.toString("base64")}`;
}
