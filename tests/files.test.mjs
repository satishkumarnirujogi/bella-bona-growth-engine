// Without keys this uses a temporary folder. With SUPABASE_URL and SUPABASE_SECRET_KEY it uses the real bucket
// and removes its files afterwards.   node --conditions=react-server --test tests/files.test.mjs
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { files } from "../shared/files.ts";

process.chdir(await mkdtemp(join(tmpdir(), "files-")));
const outreach = files("b2_outreach");
const file = (text, mimeType = "audio/mpeg") => ({ bytes: new TextEncoder().encode(text), mimeType });

test("saves, replaces, opens, links and removes a file", async () => {
  const path = await outreach.put("sample", "selftest.mp3", file("first"));
  assert.equal(path, "b2_outreach/sample/selftest.mp3");
  await outreach.put("sample", "selftest.mp3", file("second"));
  try {
    const saved = await outreach.get(path);
    assert.equal(new TextDecoder().decode(saved.bytes), "second");
    assert.equal(saved.mimeType, "audio/mpeg");
    const linked = await fetch(await files("b0_console").link(path, 60));
    assert.equal(await linked.text(), "second");
  } finally {
    await outreach.remove(path);
  }
  await assert.rejects(outreach.get(path));
});

test("refuses other builds' files, odd names and oversized files", async () => {
  await assert.rejects(files("b3_creative").get("b2_outreach/sample/call.mp3"), /cannot use/);
  await assert.rejects(outreach.put("sample", "../x.mp3", file("x")), /Not a file path/);
  await assert.rejects(outreach.put("..", "x.mp3", file("x")), /Not a file path/);
  await assert.rejects(outreach.put("sample", "big.mp3", { bytes: new Uint8Array(50 * 1024 * 1024 + 1), mimeType: "audio/mpeg" }), /50 MB/);
});
