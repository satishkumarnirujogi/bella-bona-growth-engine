import { finishCall, saveRecording } from "@/builds/b2_outreach/call";
import { requireStaff } from "@/shared/require-staff";

export const maxDuration = 120;

/** Files the result in the CRM and stores the recording, if one was sent. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff("outreach.call.finish");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Bad request", { status: 400 });
  const mimeType = (request.headers.get("content-type") ?? "").split(";")[0];
  const bytes = new Uint8Array(await request.arrayBuffer());
  let warning: string | undefined, refused = false;
  if (bytes.length && /^audio\/(webm|mp4)$/.test(mimeType)) {
    try {
      refused = !(await saveRecording(id, { bytes, mimeType }));
    } catch (error) { // the CRM update matters more than the file
      console.error(`call ${id}: recording not stored`, error);
      warning = "The recording could not be stored on the server. Download it below before you leave this page.";
    }
  }
  try {
    await finishCall(id);
  } catch (error) {
    console.error(`call ${id}: could not be filed`, error);
    return new Response("The call result could not be written to the CRM", { status: 500 });
  }
  return Response.json({ warning, refused });
}
