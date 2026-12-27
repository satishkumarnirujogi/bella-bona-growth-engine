"use client";
import styles from "../../styles.module.css";

export function PrintButton({ label }: { label: string }) {
  return <button type="button" className={`${styles.primary} ${styles.print}`} onClick={() => window.print()}>{label}</button>;
}
