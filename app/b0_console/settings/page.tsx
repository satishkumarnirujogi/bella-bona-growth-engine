import Link from "next/link";
import { getT } from "@/app/language/server";
import { loadDocuments } from "@/builds/b0_console/documents";
import { loadSettings } from "@/builds/b0_console/settings";
import { SettingsForm } from "./form";

export const dynamic = "force-dynamic";

export default async function Page() {
  const [t, settings, documents] = await Promise.all([getT(), loadSettings(), loadDocuments()]);
  return (
    <main>
      <p><Link href="/b0_console">{t("Approvals")}</Link> · <Link href="/b2_outreach">{t("Outreach")}</Link></p>
      <h1>{t("Settings")}</h1>
      <p>{t("What you save here is used from the next call. It applies to every city.")}</p>
      <SettingsForm settings={settings} documents={documents} />
    </main>
  );
}
