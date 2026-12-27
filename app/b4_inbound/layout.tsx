import "@fontsource-variable/schibsted-grotesk";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import styles from "./styles.module.css";

export const metadata: Metadata = { title: "Essenszuschuss-Rechner", robots: { index: false } };

export default function Layout({ children }: { children: ReactNode }) {
  return <div className={styles.site}>{children}</div>;
}
