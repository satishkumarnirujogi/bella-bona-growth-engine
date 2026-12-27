"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

/** Runs a server action, shows its error and refreshes the page. */
export function useAction() {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [error, setError] = useState<string>();
  const run = (work: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError(undefined);
      const result = await work().catch((e) => ({ error: String(e) }));
      setError(result.error);
      if (!result.error) after?.();
      router.refresh();
    });
  return { busy, error, run };
}
