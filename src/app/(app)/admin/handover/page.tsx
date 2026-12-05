import Link from "next/link";
import { PageEnter } from "@/components/layout/page-enter";
import { requireAdminProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/ui/action-form";
import { runTermRollover } from "@/actions/term";

export default async function HandoverPage() {
  const profile = await requireAdminProfile();
  const supabase = await createClient();
  const committeeId = profile.committee_id!;

  const [{ count: members }, { count: assets }, { data: planning }, { data: roster }] =
    await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("committee_id", committeeId),
      supabase.from("committee_assets").select("id", { count: "exact", head: true }).eq("committee_id", committeeId),
      supabase.from("planning_items").select("id, title, status").eq("committee_id", committeeId).limit(10),
      supabase
        .from("profiles")
        .select("id, full_name, role, position")
        .eq("committee_id", committeeId)
        .eq("membership_status", "active")
        .order("full_name"),
    ]);

  return (
    <PageEnter>
      <h1 className="text-3xl font-semibold tracking-tight">Handover pack</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        One screen for the incoming chair: roles, open tasks, archive size. Export still lives in
        Reports. Use term rollover when the semester ends.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Active profiles</p>
          <p className="mt-2 text-3xl tabular-nums">{members ?? 0}</p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Archive assets</p>
          <p className="mt-2 text-3xl tabular-nums">{assets ?? 0}</p>
        </div>
        <div className="rounded-[16px] border border-border bg-card p-4">
          <p className="text-sm text-muted-foreground">Planning items sampled</p>
          <p className="mt-2 text-3xl tabular-nums">{planning?.length ?? 0}</p>
        </div>
      </div>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Open planning</h2>
        <ul className="mt-4 divide-y divide-border rounded-[16px] border border-border bg-card">
          {(planning ?? []).length === 0 ? (
            <li className="p-4 text-sm text-muted-foreground">No open planning items.</li>
          ) : (
            (planning ?? []).map((p) => (
              <li key={p.id} className="flex justify-between p-4 text-sm">
                <span>{p.title}</span>
                <span className="text-muted-foreground">{p.status}</span>
              </li>
            ))
          )}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="text-lg font-semibold">Term rollover</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Promote the incoming chair and secretary. History stays; an audit log row is written.
        </p>
        <ActionForm action={runTermRollover} className="mt-4 max-w-xl space-y-3 rounded-[16px] border border-border bg-card p-4">
          <label className="block text-sm">
            Term label
            <input
              name="termLabel"
              required
              placeholder="2026 Spring"
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            New chair
            <select name="newChairId" className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2">
              <option value="">Keep current</option>
              {(roster ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.role})
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            New secretary
            <select
              name="newSecretaryId"
              className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2"
            >
              <option value="">Keep current</option>
              {(roster ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.role})
                </option>
              ))}
            </select>
          </label>
          <Button type="submit">Roll term</Button>
        </ActionForm>
      </section>

      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/reports">
          <Button>Open reports / exports</Button>
        </Link>
        <Link href="/api/exports/certificate">
          <Button variant="outline">My certificate PDF</Button>
        </Link>
        <Link href="/admin/members">
          <Button variant="outline">Manage roster</Button>
        </Link>
      </div>
    </PageEnter>
  );
}
