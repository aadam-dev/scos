import { longDate } from "@/lib/dates";
import { exactHours, GRADED, GRADES, WORK_TYPES, type ServiceForm } from "@/lib/service-form";

/** The form's answers, in the order IOU asks for them. */
export function FormFacts({ form, showId = true }: { form: ServiceForm; showId?: boolean }) {
  const facts: [string, string | null][] = [
    ["Student's name", form.student_name],
    ["Student's ID number", showId ? form.student_number : null],
    ["Type of community service", WORK_TYPES[form.work_type]],
    ["Organisation's name", form.organisation],
    ["Supervisor", form.supervisor_name ? `${form.supervisor_name}${form.supervisor_email ? `, ${form.supervisor_email}` : ""}` : "The SC Officer who signs"],
    ["Where", `${form.city}, ${form.country}`],
    ["Dates", `${longDate(form.starts_on)} to ${longDate(form.ends_on)}`],
    ["Total hours worked", `${exactHours(form.minutes)} h`],
  ];
  const graded = form.grade_relation && form.grade_learning && form.grade_quality ? { relation: form.grade_relation, learning: form.grade_learning, quality: form.grade_quality } : null;
  return (
    <div className="grid gap-5">
      <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {facts.flatMap(([label, value]) => (value ? [<div key={label} className="min-w-0"><dt className="text-[0.8125rem] text-ink-3">{label}</dt><dd dir="auto" className="mt-0.5 text-[0.9375rem] break-words text-ink">{value}</dd></div>] : []))}
      </dl>
      <div><h3 className="text-[0.8125rem] text-ink-3">Student&apos;s job description</h3><p dir="auto" className="mt-0.5 max-w-[70ch] text-[0.9375rem] whitespace-pre-wrap text-ink">{form.job_description}</p></div>
      {graded ? (
        <dl className="grid gap-4 border-t border-line pt-5 sm:grid-cols-3">
          {Object.entries(GRADED).map(([k, label]) => <div key={k}><dt className="text-[0.8125rem] text-ink-3">{label}</dt><dd className="mt-0.5 text-[0.9375rem] font-medium text-ink">{GRADES[graded[k as keyof typeof graded]]}</dd></div>)}
          {form.remarks ? <div className="sm:col-span-3"><dt className="text-[0.8125rem] text-ink-3">Additional remarks</dt><dd dir="auto" className="mt-0.5 max-w-[70ch] text-[0.9375rem] whitespace-pre-wrap text-ink">{form.remarks}</dd></div> : null}
        </dl>
      ) : null}
    </div>
  );
}
