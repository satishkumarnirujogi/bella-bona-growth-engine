import { redirect } from "next/navigation";

/** Approvals moved to the Messages page, where a draft, its reasons and the company stand side by side. */
export default function Page() {
  redirect("/messages");
}
