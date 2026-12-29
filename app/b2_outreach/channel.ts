import type { getT } from "@/app/language/server";

/** The name of a step's channel, as people read it. */
export const channelName = (t: Awaited<ReturnType<typeof getT>>, channel: string) =>
  channel === "phone" ? t("AI call") : t.stored(channel === "linkedin" ? "LinkedIn" : "Email");
