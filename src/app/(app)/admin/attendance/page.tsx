import { SafeForm } from "@/components/ui/safe-form";
import { CalendarCheck } from "lucide-react";
import { updateAttendanceStatus } from "@/actions/meetings";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { DataTable, EmptyState, PageHeader, Section, TwoColumn } from "@/components/workspace";
import { getCommitteeMembers, getMeetings } from "@/lib/data";
import { shortDate } from "@/lib/dates";
import { pct } from "@/lib/standing";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Attendance | SCOS" };

export default async function AttendancePage({ searchParams }: PageProps<"/admin/attendance">) {
  const [members, meetings, params, supabase] = await Promise.all([getCommitteeMembers(), getMeetings(), searchParams, createClient()]);
  // Attendance is only meaningful once a meeting has been held.
  const held = meetings.filter((m) => m.closed_at);
  const { data: marks } = held.length ? await supabase.from("attendance").select("meeting_id, status").in("meeting_id", held.map((m) => m.id)) : { data: [] };
  const count = (id: string, status: string) => (marks ?? []).filter((a) => a.meeting_id === id && a.status === status).length;

  return (
    <>
      <PageHeader title="Attendance" description="Who came to each meeting. Correct a mark here when someone was missed." />
      {typeof params.message === "string" ? <Alert className="mt-4">{params.message}</Alert> : null}
      <TwoColumn
        main={
          <Section id="register" title="Meetings held">
            {held.length ? (
              <DataTable
                caption="Attendance at each meeting"
                minWidth="30rem"
                columns={[{ label: "Meeting" }, { label: "Date" }, { label: "Present", align: "right" }, { label: "Excused", align: "right" }, { label: "Rate", align: "right" }]}
                rows={held.map((m) => {
                  const present = count(m.id, "present");
                  const all = present + count(m.id, "absent");
                  return { key: m.id, href: `/meetings/${m.id}`, cells: [m.title, shortDate(m.scheduled_at), present, count(m.id, "excused"), all ? `${pct(present, all)}%` : "No record"] };
                })}
              />
            ) : (
              <EmptyState icon={<CalendarCheck />} title="No meetings held yet">Once a meeting is closed, its attendance shows here.</EmptyState>
            )}
          </Section>
        }
        side={
          <Section id="correct" title="Correct a mark" description="The reason is kept on the record.">
            <SafeForm action={updateAttendanceStatus} className="grid gap-4">
              <Field id="meetingId" label="Meeting">
                <Select id="meetingId" name="meetingId" required>
                  {meetings.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}, {shortDate(m.scheduled_at)}</option>
                  ))}
                </Select>
              </Field>
              <Field id="memberId" label="Member">
                <Select id="memberId" name="memberId" required>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>{m.full_name}</option>
                  ))}
                </Select>
              </Field>
              <Field id="status" label="Mark as">
                <Select id="status" name="status" defaultValue="present">
                  <option value="present">Present</option>
                  <option value="absent">Absent</option>
                  <option value="excused">Excused</option>
                </Select>
              </Field>
              <Field id="reason" label="Reason" hint="Needed when changing a mark already made.">
                <Input id="reason" name="reason" maxLength={300} placeholder="Came late, phone had no data" />
              </Field>
              <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Save mark</FormSubmitButton>
            </SafeForm>
          </Section>
        }
      />
    </>
  );
}
