import { listCampaigns } from "@/builds/b3_creative/config";
import { savePart } from "@/builds/b3_creative/folder";
import { requireStaff } from "@/shared/require-staff";

/** Saves one file of an exported folder, large ones in parts, because the hosting accepts at most 4.5 MB per request. */
export async function PUT(request: Request, { params }: RouteContext<"/b3_creative/load/[city]/[name]">) {
  await requireStaff();
  const { city, name } = await params;
  const query = new URL(request.url).searchParams;
  try {
    const campaign = (await listCampaigns()).find((c) => c.key === city);
    if (!campaign) throw new Error("This city does not exist");
    await savePart(campaign, name, new Uint8Array(await request.arrayBuffer()), Number(query.get("part") ?? 0), Number(query.get("parts") ?? 1));
    return Response.json({ saved: true });
  } catch (error) {
    console.error("could not save the file", error);
    return Response.json({ error: error instanceof Error ? error.message : "Something went wrong" }, { status: 400 });
  }
}
