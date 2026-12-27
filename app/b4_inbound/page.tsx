import { redirect } from "next/navigation";
import { getCampaign } from "@/builds/b4_inbound/config";

/** /b4_inbound opens the first real city and keeps the campaign parameters of the link. */
export default async function Page({ searchParams }: PageProps<"/b4_inbound">) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (typeof value === "string") query.set(key, value);
  }
  const campaign = await getCampaign();
  if (!campaign) throw new Error("No active campaign");
  redirect(`/b4_inbound/${campaign.key}${query.size ? `?${query}` : ""}`);
}
