import "server-only";
import { headers } from "next/headers";
import { after } from "next/server";
import { db } from "./db";
import { isStaff, staffName } from "./staff";

/**
 * Call this first in every server action and route handler that is not public.
 * With a name such as "outreach.sendMail" it also notes who did it in b0_console.activity. Pass only fixed names, never content.
 */
export async function requireStaff(action?: string): Promise<void> {
  const authorization = (await headers()).get("authorization");
  if (!isStaff(authorization)) throw new Error("Not signed in");
  if (action) after(() => note(staffName(authorization), action));
}

/** A failed note never stops the work. */
async function note(who: string, action: string): Promise<void> {
  try {
    await db("b0_console")`with old as (delete from b0_console.activity where at < now() - interval '180 days')
      insert into b0_console.activity (who, action) values (${who}, ${action})`;
  } catch (error) {
    console.error("activity not noted", action, (error as { code?: string }).code ?? "unknown");
  }
}
