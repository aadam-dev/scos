import { createAnnouncement } from "@/actions/announcements";
import { ActionForm } from "@/components/ui/action-form";
import { EmptyState } from "@/components/ui/empty-state";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { StatusChip } from "@/components/ui/status-chip";
import { Textarea } from "@/components/ui/textarea";
import { safeRows } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { Announcement } from "@/lib/types";

export const metadata = { title: "Announcements - SCOS" };

export default async function AnnouncementsPage() {
  const profile = await requireProfile();
  const isOfficer = profile.platform_role === "officer";
  const canPost = profile.role === "chair" || profile.role === "secretary";
  const supabase = await createClient();

  const items = await safeRows<Announcement>(() =>
    supabase
      .from("announcements")
      .select("*")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(40),
  );

  return (
    <div className="space-y-6 animate-in">
      <div>
        <h1 className="heading-3 text-ink-900">Announcements</h1>
        <p className="body-small mt-1 text-ink-600">News from your committee and from the SC officers.</p>
      </div>

      {canPost ? (
        <section className="workspace-card max-w-xl p-5">
          <h2 className="text-base font-semibold text-ink-900">Post an announcement</h2>
          <ActionForm action={createAnnouncement} className="mt-4 grid gap-3">
            {isOfficer ? (
              <div>
                <Label htmlFor="scope">Audience</Label>
                <Select id="scope" name="scope" defaultValue="committee">
                  <option value="committee">My committee</option>
                  <option value="global">All committees</option>
                </Select>
              </div>
            ) : (
              <input type="hidden" name="scope" value="committee" />
            )}
            <div>
              <Label htmlFor="title">Title</Label>
              <Input id="title" name="title" required />
            </div>
            <div>
              <Label htmlFor="body">Message</Label>
              <Textarea id="body" name="body" rows={4} required />
            </div>
            <div>
              <FormSubmitButton pendingLabel="Posting...">Post</FormSubmitButton>
            </div>
          </ActionForm>
        </section>
      ) : null}

      {items.length === 0 ? (
        <EmptyState
          title="No announcements yet"
          description="When your chair or an SC officer posts an update, it will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <article key={item.id} className="workspace-card space-y-2 p-5">
              <StatusChip
                label={item.scope === "global" ? "All committees" : "Committee"}
                tone={item.scope === "global" ? "brass" : "brand"}
              />
              <h2 className="text-lg font-semibold text-ink-900">{item.title}</h2>
              <p className="whitespace-pre-wrap text-sm text-ink-600">{item.body}</p>
              <p className="text-xs text-ink-500">
                {new Date(item.published_at ?? item.created_at).toLocaleString("en-GB")}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
