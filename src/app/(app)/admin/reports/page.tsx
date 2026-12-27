import { ButtonLink, DataTable, PageHeader, Section } from "@/components/workspace";
import { getCommitteeMembers } from "@/lib/data";
import { shortDate } from "@/lib/dates";

export const metadata = { title: "Committee reports | SCOS" };

export default async function CommitteeReportsPage() {
  const members = await getCommitteeMembers();
  return (
    <>
      <PageHeader
        title="Committee reports"
        description="The whole logbook for IOU, or one member's service report."
        actions={<ButtonLink href="/api/exports/committee-logbook" prefetch={false}>Download logbook</ButtonLink>}
      />
      <Section id="members" title="Service reports" description="A PDF on letterhead for each member">
        <DataTable
          caption="Service report for each member"
          minWidth="28rem"
          empty="No members yet."
          columns={[{ label: "Member" }, { label: "Joined", hideBelow: "lg" }, { label: "Report", align: "right" }]}
          rows={members.map((m) => ({
            key: m.id,
            cells: [
              m.full_name,
              m.joined_date ? shortDate(m.joined_date) : "Not set",
              <ButtonLink key="r" href={`/api/reports/${m.id}`} prefetch={false} variant="secondary" size="sm" aria-label={`Download the report for ${m.full_name}`}>
                Download PDF
              </ButtonLink>,
            ],
          }))}
        />
      </Section>
    </>
  );
}
