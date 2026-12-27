import { files } from "@/shared/files";
import { requireStaff } from "@/shared/require-staff";

/** Opens a stored picture, film or sound. Sends the browser to a short-lived link, so big files do not pass through the app. */
export async function GET(_request: Request, { params }: RouteContext<"/b3_creative/file/[...path]">) {
  await requireStaff();
  const path = (await params).path.join("/");
  try {
    const link = await files("b3_creative").link(path);
    if (!link.startsWith("data:")) return new Response(null, { status: 302, headers: { location: link, "cache-control": "private, max-age=3000" } });
    const { bytes, mimeType } = await files("b3_creative").get(path);
    return new Response(new Uint8Array(bytes), { headers: { "content-type": mimeType, "cache-control": "private, max-age=3000" } });
  } catch (error) {
    console.error("could not open the file", error);
    return new Response("This file does not exist", { status: 404 });
  }
}
