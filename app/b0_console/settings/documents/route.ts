import { addDocument, DocumentProblem } from "@/builds/b0_console/documents";
import { MAX_FILE_BYTES } from "@/builds/b0_console/document-limits";
import { requireStaff } from "@/shared/require-staff";

/** Takes the file as the plain body. A route and not a server action, because those stop at 1 MB. */
export async function PUT(request: Request) {
  await requireStaff("console.settings.documents");
  const name = (new URL(request.url).searchParams.get("name") ?? "").replace(/\s+/g, " ").trim().slice(-120);
  if (!name) return new Response("Bad request", { status: 400 });
  try {
    if (Number(request.headers.get("content-length")) > MAX_FILE_BYTES) throw new DocumentProblem("The file is larger than 4 MB");
    await addDocument(name, new Uint8Array(await request.arrayBuffer()));
    return Response.json({});
  } catch (error) {
    if (error instanceof DocumentProblem) return Response.json({ error: error.message }, { status: 422 });
    console.error("document not saved", error);
    return Response.json({ error: "The document could not be saved" }, { status: 500 });
  }
}
