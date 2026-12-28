import { redirect } from "next/navigation";

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  redirect(`/messages?view=ready&id=${encodeURIComponent((await params).id)}`);
}
