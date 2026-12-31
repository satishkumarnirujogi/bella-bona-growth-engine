// Starts the built app and knocks on every door: npm run build && npm run smoke (needs the scratch database from npm run db:local)
// It finds all pages and routes by itself, so a new one is tested without a change here.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { globSync } from "node:fs";

const PORT = process.env.PORT ?? "3123", base = `http://localhost:${PORT}`, PASSWORD = "smoke-test";
const env = { ...process.env, PORT, CONSOLE_PASSWORD: PASSWORD };
for (const b of ["b0_console", "b1_leads", "b2_outreach", "b3_creative", "b4_inbound"]) env[`DATABASE_URL_${b.toUpperCase()}`] ??= `postgresql://${b}:local@localhost:5432/bb_scratch`;
const app = spawn("node", ["node_modules/next/dist/bin/next", "start"], { env, stdio: ["ignore", "ignore", "inherit"] });
const login = (password) => ({ authorization: `Basic ${Buffer.from(`smoke:${password}`).toString("base64")}` });
const ask = (path, headers = {}, method = "GET") => fetch(base + path, { method, headers, redirect: "manual" });

try {
  for (let i = 0; ; i++) {
    try { await ask("/b4_inbound"); break; } catch (error) { if (i === 60) throw error; await new Promise((r) => setTimeout(r, 500)); }
  }
  const id = "00000000-0000-0000-0000-000000000000";
  const doors = globSync("app/**/{page.tsx,route.ts}").map((file) => ({
    path: `/${file.replaceAll("\\", "/").replace(/^app\/|(page\.tsx|route\.ts)$/g, "").replace(/\[[^\]]+\]/g, id).replace(/\/$/, "")}`,
    methods: file.endsWith("page.tsx") ? ["GET"] : ["GET", "POST", "PUT", "DELETE"],
  }));
  // Public on purpose. The inbox shows a sign-in link instead of data, which is tested below.
  const open = (path) => path === "/b4_inbound" || path === `/b4_inbound/${id}` || path.startsWith("/b4_inbound/memo/") || path === "/b4_inbound/privacy" || path === "/b4_inbound/inbox";
  let tried = 0;
  const refused = (status, what) => assert.ok(status === 401 || status === 405, `${what} answered ${status}`); // 405: this door does not exist
  for (const { path, methods } of doors.filter((d) => !open(d.path))) for (const method of methods) {
    refused((await ask(path, {}, method)).status, `${method} ${path} without a login`);
    refused((await ask(path, { ...login("wrong"), "x-real-ip": `10.0.0.${tried % 250}` }, method)).status, `${method} ${path} with a wrong password`);
    tried++;
  }
  console.log(`ok   ${tried} staff doors refuse a missing and a wrong login`);

  for (const headers of [{}, { ...login("wrong"), "x-real-ip": "10.0.1.1" }]) {
    const inbox = await (await ask("/b4_inbound/inbox", headers)).text();
    assert.match(inbox, /signin/); assert.doesNotMatch(inbox, /<table/, "the inbox shows no data without a login");
  }
  console.log("ok   the inbox shows only a sign-in link");

  assert.equal((await ask("/b1_leads/run", { ...login(PASSWORD), "sec-fetch-site": "cross-site" }, "POST")).status, 403);
  console.log("ok   another website cannot use a signed-in browser");

  for (let i = 0; i < 20; i++) await ask("/", { ...login("wrong"), "x-real-ip": "10.0.2.1" });
  assert.equal((await ask("/b4_inbound/signin", { ...login(PASSWORD), "x-real-ip": "10.0.2.1" })).status, 429);
  console.log("ok   guessing the password is stopped after 20 tries");

  for (const path of ["/", "/messages", "/b0_console/companies", "/b1_leads", "/b2_outreach", "/b3_creative", "/costs", "/b4_inbound/inbox"]) {
    assert.equal((await ask(path, login(PASSWORD))).status, 200, `${path} opens for staff`);
  }
  const calculator = await ask("/b4_inbound/sample");
  assert.equal(calculator.status, 200);
  for (const header of ["content-security-policy", "x-content-type-options", "x-frame-options", "referrer-policy"]) assert.ok(calculator.headers.get(header), header);
  console.log("ok   the app starts, the main pages open and carry the security headers");
} finally {
  app.kill();
}
