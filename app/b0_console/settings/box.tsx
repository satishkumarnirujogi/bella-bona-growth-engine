"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "@/app/language/client";
import type { Text } from "@/app/language";
import css from "./settings.module.css";

const icon = { width: 16, height: 16, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** A text field of one fixed size that scrolls inside. The corner button opens the same field large, so nothing has to be copied back. */
export function Box({ label, link = false, tall = false, ...field }: { label: Text; link?: boolean; tall?: boolean } & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const t = useT();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(String(field.defaultValue ?? ""));
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open) return;
    area.current?.focus();
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("keydown", close);
    return () => removeEventListener("keydown", close);
  }, [open]);
  return (
    <div className={css.box}>
      {open && <div className={css.shade} onClick={() => setOpen(false)} />}
      <div className={open ? css.large : css.small} data-tall={tall || undefined} {...(open && { role: "dialog", "aria-modal": true, "aria-labelledby": `${id}-label` })}>
        <div className={css.head}>
          <label id={`${id}-label`} htmlFor={id}>{t(label)}</label>
          {link && /^https:\/\/\S+$/.test(text.trim()) && (
            <a href={text.trim()} target="_blank" rel="noreferrer" aria-label={t("Open the source page")} title={t("Open the source page")}>
              <svg {...icon}><path d="M6.5 3H3v10h10V9.5M9.5 2.5h4v4M13 3 7.5 8.5" /></svg>
            </a>
          )}
        </div>
        <textarea {...field} id={id} ref={area} onChange={(e) => setText(e.target.value)} />
        <button type="button" className={css.corner} onClick={() => setOpen(!open)} aria-label={open ? t("Close the large view") : t("Open large")} title={open ? t("Close the large view") : t("Open large")}>
          <svg {...icon}><path d={open ? "M4 4l8 8M12 4l-8 8" : "M9.5 2.5h4v4M13 3 9.5 6.5M6.5 13.5h-4v-4M3 13l3.5-3.5"} /></svg>
        </button>
      </div>
    </div>
  );
}
