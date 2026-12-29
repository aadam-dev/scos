import { SafeForm } from "@/components/ui/safe-form";
import { archiveCommitteeAsset, uploadCommitteeAsset } from "@/actions/public-tools";
import { ASSET_KIND, AssetList } from "@/components/archive/asset-list";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/field";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader, Section, TwoColumn } from "@/components/workspace";
import { requireAdminProfile } from "@/lib/profile";

export const metadata = { title: "Archive | SCOS" };

export default async function ManageArchivePage({ searchParams }: PageProps<"/admin/archive">) {
  await requireAdminProfile();
  const { message, category } = await searchParams;
  return (
    <>
      <PageHeader title="Archive" description="Keep what the next committee will need: project packs, templates, photos and reports." />
      {typeof message === "string" ? <Alert className="mt-4">{message}</Alert> : null}
      <TwoColumn
        main={
          <AssetList
            base="/admin/archive"
            kind={typeof category === "string" && category in ASSET_KIND ? category : undefined}
            actions={(id, title) => (
              <SafeForm action={archiveCommitteeAsset}>
                <input type="hidden" name="id" value={id} />
                <FormSubmitButton size="sm" variant="ghost" pendingLabel="..." aria-label={`Put away ${title}`}>Put away</FormSubmitButton>
              </SafeForm>
            )}
          />
        }
        side={
          <Section id="new" title="Add a file">
            <SafeForm action={uploadCommitteeAsset} className="grid gap-4">
              <Field id="file" label="File" hint="PDF, picture, Word, PowerPoint or zip, up to 20 MB.">
                <Input id="file" name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.zip" />
              </Field>
              <Field id="title" label="Name"><Input id="title" name="title" required placeholder="Awareness Month pack" /></Field>
              <Field id="category" label="Kind">
                <Select id="category" name="category" defaultValue="project">
                  {Object.entries(ASSET_KIND).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </Select>
              </Field>
              <Field id="yearTerm" label="Semester"><Input id="yearTerm" name="yearTerm" placeholder="Fall 2026" /></Field>
              <Field id="description" label="What it is for"><Textarea id="description" name="description" rows={2} /></Field>
              <Field id="tags" label="Words to find it by" hint="Separate them with commas."><Input id="tags" name="tags" placeholder="awareness, flyer" /></Field>
              <FormSubmitButton pendingLabel="Uploading..." className="justify-self-start">Add file</FormSubmitButton>
            </SafeForm>
          </Section>
        }
      />
    </>
  );
}
