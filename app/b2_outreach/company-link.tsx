import { getT } from "@/app/language/server";

/** The company's own page if its website links to one, otherwise a search, because a guessed address could be another company. */
export async function CompanyLink({ page, name }: { page: unknown; name: string }) {
  const t = await getT();
  return typeof page === "string" && page.startsWith("https://www.linkedin.com/")
    ? <a className="button small" href={page} target="_blank" rel="noreferrer" aria-label={t("{name} on LinkedIn", { name })}>LinkedIn</a>
    : <a className="button small" href={`https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(name)}`} target="_blank" rel="noreferrer" title={t("Search on LinkedIn")}>LinkedIn</a>;
}
