"use client";
import { useState } from "react";
import { useT } from "@/app/language/client";
import css from "./copy.module.css";

/** An email address or phone number with a button that copies it. If the browser refuses, the text is still there to select. */
export function Copy({ value }: { value: string }) {
  const t = useT();
  const [state, setState] = useState<"" | "done" | "failed">("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setState("done"); } catch { setState("failed"); }
    setTimeout(() => setState(""), 2000);
  };
  return (
    <span className={css.copy}>
      <span className={css.value}>{value}</span>
      <button type="button" onClick={copy} aria-label={t("Copy {value}", { value })}>{state === "done" ? t("Copied") : state === "failed" ? t("Select it by hand") : t("Copy")}</button>
    </span>
  );
}
