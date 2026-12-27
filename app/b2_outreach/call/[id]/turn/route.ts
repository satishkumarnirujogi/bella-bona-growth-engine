import { takeTurn } from "@/builds/b2_outreach/call";
import { requireStaff } from "@/shared/require-staff";

export const maxDuration = 60;

/** Body: a recording, plain text, or nothing for the opening. Answers with one JSON object per line. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  await requireStaff();
  const { id } = await params;
  const lines = Number(new URL(request.url).searchParams.get("lines"));
  const type = request.headers.get("content-type") ?? "";
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(lines) || lines < 0) return new Response("Bad request", { status: 400 });
  const input = bytes.length === 0 ? null : type.startsWith("audio/") ? { bytes, mimeType: type } : new TextDecoder().decode(bytes).slice(0, 2000);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (part: object) => controller.enqueue(encoder.encode(JSON.stringify(part) + "\n"));
      try {
        for await (const part of takeTurn(id, lines, input)) send(part);
      } catch (error) {
        console.error(`call ${id}: turn failed`, error);
        try { send({ type: "error", message: error instanceof Error ? error.message : "Something went wrong" }); } catch { return; } // the browser left
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
