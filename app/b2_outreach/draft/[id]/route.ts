import { draftSequence } from "@/builds/b2_outreach/draft";
import { requireStaff } from "@/shared/require-staff";

export const maxDuration = 120;

/** Drafts one lead, or with ?missing=1 only the steps its sequence lacks. A route and not a server action, because the browser runs server actions one after the other. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff("outreach.draft");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Bad request", { status: 400 });
  try {
    return Response.json(await draftSequence(id, {}, new URL(request.url).searchParams.has("missing")));
  } catch (error) {
    console.error(`lead ${id}: drafting failed`, error);
    return Response.json({ error: error instanceof Error ? error.message : "Drafting failed" }, { status: 500 });
  }
}
