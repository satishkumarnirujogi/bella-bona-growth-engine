import "server-only";
import { cookies } from "next/headers";
import { COOKIE, isLang, translator, type Lang } from "./index";

/** The language picked with the switch, if any. */
export async function chosenLang(): Promise<Lang | undefined> {
  const value = (await cookies()).get(COOKIE)?.value;
  return isLang(value) ? value : undefined;
}
export const getLang = async (): Promise<Lang> => (await chosenLang()) ?? "en";
export const getT = async () => translator(await getLang());
