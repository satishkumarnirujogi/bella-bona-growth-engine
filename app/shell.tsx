"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import type { Text } from "./language";
import { LanguageSwitch, useT } from "./language/client";
import { Logo } from "./logo";
import css from "./shell.module.css";

const PAGES = [
  ["/", "Today"],
  ["/b0_console", "Approvals"],
  ["/b0_console/companies", "Companies"],
  ["/b1_leads", "Lead engine"],
  ["/b2_outreach", "Outreach"],
  ["/b2_outreach/linkedin", "Connection notes"],
  ["/b3_creative", "Creative engine"],
  ["/b4_inbound/inbox", "Lead magnet inbox"],
  ["/b0_console/do-not-contact", "Do-not-contact list"],
  ["/b0_console/settings", "Settings"],
] as const satisfies readonly (readonly [string, Text])[];

const inside = (path: string, page: string) => path === page || page !== "/" && path.startsWith(`${page}/`);

/** The frame of every staff page. The public lead magnet has its own look and its own language links. */
export function Shell({ children }: { children: ReactNode }) {
  const t = useT();
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  // On a phone the menu scrolls sideways, so bring the current page into view.
  useEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (nav.current && link) nav.current.scrollLeft = link.offsetLeft - (nav.current.clientWidth - link.offsetWidth) / 2;
  }, [path]);
  if (inside(path, "/b4_inbound") && !inside(path, "/b4_inbound/inbox")) return children;
  // The longest match wins, so a company page marks "Companies" and not "Approvals".
  const current = PAGES.map(([page]) => page).filter((page) => inside(path, page)).sort((a, b) => b.length - a.length)[0];
  return (
    <div className={`app ${css.shell}`}>
      <header className={css.side}>
        <Link href="/" className={css.home} aria-label={t("Back to the start page")}><Logo className={css.logo} /></Link>
        <nav ref={nav} className={css.nav} aria-label={t("Pages")}>
          {PAGES.map(([page, label]) => <Link key={page} href={page} aria-current={page === current ? "page" : undefined}>{t(label)}</Link>)}
        </nav>
        <div className={css.language}><LanguageSwitch /></div>
      </header>
      {children}
    </div>
  );
}
