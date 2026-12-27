import { ButtonLink, PageHeader, Section } from "@/components/workspace";
import { getCommitteeSettings } from "@/lib/data";
import { longDate } from "@/lib/dates";
import { requireAdminProfile } from "@/lib/profile";

export const metadata = { title: "Committee profile | SCOS" };

export default async function CommitteeProfilePage() {
  const [profile, c] = await Promise.all([requireAdminProfile(), getCommitteeSettings()]);
  const facts: [string, string | null | undefined][] = [
    ["Name", c?.name],
    ["Where we are", c?.location],
    ["Chair", c?.chair_name],
    ["Secretary", c?.secretary_name],
    ["Semester starts", c?.semester_start ? longDate(c.semester_start) : null],
    ["Semester ends", c?.semester_end ? longDate(c.semester_end) : null],
  ];
  return (
    <>
      <PageHeader title="Committee profile" description="These details are printed on every report and certificate." actions={<>{profile.role === "chair" ? <ButtonLink href="/officer/audit" variant="secondary">Audit trail</ButtonLink> : null}<ButtonLink href="/admin/handover" variant="secondary">Hand over</ButtonLink></>} />
      <Section id="details" title="On our reports" description="Your IOU officer changes the name and place. Semester dates move when you close one and start the next." className="max-w-3xl">
        <dl className="grid divide-y divide-line">
          {facts.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <dt className="text-[0.8125rem] text-ink-3">{label}</dt>
              <dd className="text-sm">{value ?? <span className="text-ink-3">Not set</span>}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  );
}
