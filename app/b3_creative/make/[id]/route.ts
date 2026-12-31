import { makeCreative } from "@/builds/b3_creative/make";
import { requireStaff } from "@/shared/require-staff";

export const maxDuration = 300;

/** Makes the ad of one brief. A route and not a server action, because the browser runs server actions one after the other. */
export async function POST(_request: Request, { params }: RouteContext<"/b3_creative/make/[id]">) {
  await requireStaff("creative.make");
  try {
    return Response.json(await makeCreative((await params).id));
  } catch (error) {
    console.error("could not make the creative", error);
    return Response.json({ error: error instanceof Error ? error.message : "Something went wrong" }, { status: 500 });
  }
}
