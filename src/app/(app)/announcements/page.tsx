import { Megaphone } from "lucide-react";
import { createAnnouncement } from "@/actions/announcements";
import { ActionForm } from "@/components/ui/action-form";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, PageHeader, Section, StatusChip, TwoColumn } from "@/components/workspace";
import { ShareButton } from "@/components/share/share-button";
import { shareText } from "@/lib/share-text";
import { whenText } from "@/lib/dates";
import { safeRows } from "@/lib/ops";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import type { Announcement } from "@/lib/types";

export const metadata = { title: "Announcements | SCOS" };

export default async function AnnouncementsPage() {
  const profile = await requireProfile();
  const officer = profile.platform_role === "officer";
  const canPost = profile.role === "chair" || profile.role === "secretary";
  const supabase = await createClient();
  const items = await safeRows<Announcement>(() => supabase.from("announcements").select("*").order("published_at", { ascending: false, nullsFirst: false }).limit(40));

  const list = (
    <Section id="news" title="Latest">
      {items.length ? (
        <ul role="list" className="grid divide-y divide-line">
          {items.map((a) => (
            <li key={a.id} className="grid gap-1.5 py-5 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                <StatusChip label={a.scope === "global" ? "From IOU, to everyone" : "Our committee"} tone={a.scope === "global" ? "brand" : "neutral"} />
                <span>{whenText(a.published_at ?? a.created_at)}</span>
                {canPost && a.scope !== "global" ? <span className="ml-auto"><ShareButton label={a.title} text={shareText({ title: a.title, body: a.body })} /></span> : null}
              </div>
              <h3 className="text-[1.0625rem] font-medium tracking-[-0.01em]">{a.title}</h3>
              <p className="max-w-[65ch] whitespace-pre-wrap text-[0.9375rem] text-ink-2">{a.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Megaphone />} title="No announcements yet">News from your chair or your IOU officer shows here, and you&apos;ll be told when there is some.</EmptyState>
      )}
    </Section>
  );

  return (
    <>
      <PageHeader title="Announcements" description="News from your committee and from the IOU Student Committee officers." />
      {canPost ? (
        <TwoColumn
          main={list}
          side={
            <Section id="post" title="Tell everyone" description="Each person is notified the way they chose.">
              <ActionForm action={createAnnouncement} className="grid gap-4">
                {officer ? (
                  <Field id="scope" label="Who is it for?">
                    <Select id="scope" name="scope" defaultValue="committee">
                      <option value="committee">My committee</option>
                      <option value="global">Every committee</option>
                    </Select>
                  </Field>
                ) : (
                  <input type="hidden" name="scope" value="committee" />
                )}
                <Field id="title" label="Headline">
                  <Input id="title" name="title" required />
                </Field>
                <Field id="body" label="Message">
                  <Textarea id="body" name="body" rows={5} required />
                </Field>
                <FormSubmitButton pendingLabel="Posting..." className="justify-self-start">Post announcement</FormSubmitButton>
              </ActionForm>
            </Section>
          }
        />
      ) : (
        list
      )}
    </>
  );
}
