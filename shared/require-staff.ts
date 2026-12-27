import "server-only";
import { headers } from "next/headers";
import { isStaff } from "./staff";

/** Call this first in every server action and route handler that is not public. */
export async function requireStaff(): Promise<void> {
  if (!isStaff((await headers()).get("authorization"))) throw new Error("Not signed in");
}
