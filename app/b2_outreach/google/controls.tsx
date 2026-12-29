"use client";
import { useState } from "react";
import { useT } from "@/app/language/client";
import { disconnectGoogle, saveGoogleClient } from "../actions";
import css from "../outreach.module.css";
import { useAction } from "../use-action";

export function GoogleCalendar({ ready, connected, callback, account, problem }: {
  ready: boolean; connected: boolean; callback: string; account: string | null; problem: string | null;
}) {
  const t = useT();
  const { busy, error, run } = useAction();
  const [copied, setCopied] = useState(false);
  if (connected) return (
    <>
      <div className={css.bar}><button disabled={busy} onClick={() => run(disconnectGoogle)}>{t("Disconnect")}</button></div>
      {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
    </>
  );
  const open = (href: string) => <a className="button small" href={href} target="_blank" rel="noreferrer">{t("Open")}</a>;
  return (
    <>
      {ready && <p><a className="button primary" href="/b2_outreach/google/connect">{t("Connect Google account")}</a></p>}
      {problem && <p role="alert" className={css.error}>{t.stored(problem)}</p>}
      <details open={!ready || undefined}>
        <summary className="button small">{ready ? t("Change the Google setup") : t("Set up once, then connect with one click")}</summary>
        <ol>
          <li>{t("In Google Cloud, create a project and enable the Google Calendar API.")} {open("https://console.cloud.google.com/apis/library/calendar-json.googleapis.com")}</li>
          <li>{t("Set up the sign-in page: choose External, and add {account} as a test user.", { account: account ?? t("your Gmail address") })} {open("https://console.cloud.google.com/auth/audience")}</li>
          <li>{t("Create a client of the type Web application, and add this address under Authorized redirect URIs:")} {open("https://console.cloud.google.com/auth/clients")}
            <br /><code className={css.wrap}>{callback}</code> <button type="button" onClick={() => navigator.clipboard.writeText(callback).then(() => setCopied(true), () => {})}>{copied ? t("Copied") : t("Copy")}</button></li>
          <li>{t("Paste the client ID and the client secret here.")}</li>
        </ol>
        <p>{t("While your Google project is in testing, Google ends the access after seven days. Then connect again with one click.")}</p>
        <form className={css.edit} onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          run(() => saveGoogleClient(String(data.get("client_id")), String(data.get("client_secret"))));
        }}>
          <label>{t("Client ID")} <input name="client_id" required autoComplete="off" placeholder="….apps.googleusercontent.com" /></label>
          <label>{t("Client secret")} <input name="client_secret" type="password" required autoComplete="new-password" /></label>
          <p>{t("The secret is stored encrypted and is never shown again.")}</p>
          <div className={css.bar}><button disabled={busy}>{busy ? t("Saving…") : t("Save")}</button></div>
          {error && <p role="alert" className={css.error}>{t.stored(error)}</p>}
        </form>
      </details>
    </>
  );
}
