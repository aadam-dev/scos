import { redirect } from "next/navigation";

/** The committee report moved into the Awareness app, where every member contributes. */
export default function AdminAwarenessPage() {
  redirect("/awareness/report");
}
