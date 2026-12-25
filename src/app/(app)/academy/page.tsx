import { AcademyQuiz } from "@/components/academy/academy-quiz";
import { Alert } from "@/components/ui/alert";
import { PageHeader, Section, StatusChip } from "@/components/workspace";
import { roles } from "@/content/academy/roles";
import { requireProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Role academy | SCOS" };

export default async function AcademyPage({ searchParams }: PageProps<"/academy">) {
  const [{ message }, profile, supabase] = await Promise.all([searchParams, requireProfile(), createClient()]);
  const { data } = await supabase.from("profiles").select("academy_quiz_passed_at, academy_quiz_score").eq("id", profile.id).single();
  const passed = Boolean(data?.academy_quiz_passed_at);
  return (
    <>
      <PageHeader title="Role academy" description="What each person on the committee does. Read the eight roles, then take the short quiz." />
      {typeof message === "string" ? <Alert className="mt-4">{message}</Alert> : null}
      <Section id="roles" title="The eight roles" bodyClassName="p-2 sm:p-2">
        {roles.map((r) => (
          <details key={r.slug} className="group rounded-[14px] transition-colors open:bg-surface-2">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-[14px] px-4 py-2.5 hover:bg-surface-2">
              <span className="grid min-w-0 flex-1">
                <span className="text-sm font-medium">{r.title}</span>
                <span className="truncate text-xs text-ink-3 group-open:hidden">{r.purpose}</span>
              </span>
              <span className="text-xl leading-none font-light text-ink-3 transition-transform duration-200 group-open:rotate-45" aria-hidden>+</span>
            </summary>
            <div className="grid gap-4 px-4 pb-5 text-[0.875rem] text-ink-2">
              <p className="max-w-[65ch]">{r.purpose}</p>
              <div className="grid gap-4 sm:grid-cols-3">
                {[["Each week", r.weeklyWork], ["In SCOS", r.touchesScos], ["Easy to get wrong", r.commonMistakes]].map(([title, items]) => (
                  <div key={title as string} className="grid content-start gap-1.5">
                    <h3 className="text-[0.8125rem] font-medium text-ink">{title as string}</h3>
                    <ul className="grid list-disc gap-1 pl-4 marker:text-ink-3">
                      {(items as string[]).map((t) => (
                        <li key={t}>{t}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </details>
        ))}
      </Section>
      <Section id="quiz" title="The quiz" actions={passed ? <StatusChip label={`Passed${data?.academy_quiz_score != null ? ` with ${data.academy_quiz_score}%` : ""}`} tone="pos" /> : undefined}>
        <AcademyQuiz alreadyPassed={passed} />
      </Section>
    </>
  );
}
