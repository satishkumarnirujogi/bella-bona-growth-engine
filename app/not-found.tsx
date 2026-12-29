import Link from "next/link";
import { getT } from "./language/server";

export default async function NotFound() {
  const t = await getT();
  return <main><h1>{t("Page not found")}</h1><p><Link className="button" href="/">{t("Back to the start page")}</Link></p></main>;
}
