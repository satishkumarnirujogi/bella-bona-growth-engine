import "server-only";
import postgres, { type Sql } from "postgres";

export const BUILDS = ["b0_console", "b1_leads", "b2_outreach", "b3_creative", "b4_inbound"] as const;
export type Build = (typeof BUILDS)[number];

// Kept on globalThis so that hot reloads in development reuse the same connections.
const store = globalThis as typeof globalThis & { buildClients?: Map<Build, Sql> };
const clients = (store.buildClients ??= new Map());

/** The connection of one build. It has only that build's rights, so always pass your own name. */
export function db(build: Build): Sql {
  let sql = clients.get(build);
  if (!sql) {
    const name = `DATABASE_URL_${build.toUpperCase()}`;
    const url = process.env[name];
    if (!url) throw new Error(`${name} is not set (see .env.example)`);
    // Supabase's transaction pooler does not support prepared statements.
    // Before version 2.10 that pooler also hangs when a connection carries more than one query at a
    // time, so each connection takes one (see "Supavisor" in the README of postgres).
    sql = postgres(url, { prepare: false, max: 3, max_pipeline: 1, idle_timeout: 20, connect_timeout: 10 });
    clients.set(build, sql);
  }
  return sql;
}
