import "@fontsource-variable/figtree";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LanguageProvider } from "./language/client";
import { getLang } from "./language/server";
import { Shell } from "./shell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Growth engine",
  robots: { index: false },
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang}>
      <body><LanguageProvider lang={lang}><Shell>{children}</Shell></LanguageProvider></body>
    </html>
  );
}
