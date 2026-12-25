import { CalendarCheck, Camera, FileText, HeartHandshake } from "lucide-react";
import { completeOrientationChecklist } from "@/actions/auth";
import { Alert } from "@/components/ui/alert";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { ButtonLink, PageHeader, Section, TwoColumn } from "@/components/workspace";
import { getProfileOrientationStatus } from "@/lib/data";

export const metadata = { title: "Orientation | SCOS" };

const EXPECTATIONS = [
  "The committee supports IOU locally. IOU, not the committee, decides on service hours.",
  "I log what I do, with proof, and send my records when asked.",
  "I come to meetings, check in, and read the minutes.",
  "My chair and secretary can see my logs and attendance.",
];
const HOW = [
  { icon: <HeartHandshake />, title: "Serve", text: "Run outreach, help students, answer questions about IOU where you live." },
  { icon: <Camera />, title: "Log it", text: "Write down what you did and add a photo. It takes a minute." },
  { icon: <CalendarCheck />, title: "Meet", text: "Check in at meetings. Aim for 60% attendance or more." },
  { icon: <FileText />, title: "Send", text: "Your chair sends the logbook to IOU, and IOU gives the final word." },
];

export default async function OrientationPage({ searchParams }: PageProps<"/orientation">) {
  const [{ message }, status] = await Promise.all([searchParams, getProfileOrientationStatus()]);
  return (
    <>
      <PageHeader title="How the committee works" description="Five minutes, once. Then you know what to do and where it lives in SCOS." />
      {typeof message === "string" ? <Alert className="mt-4">{message}</Alert> : null}
      <TwoColumn
        main={
          <Section id="how" title="A semester in four steps">
            <ol className="grid gap-6 sm:grid-cols-2">
              {HOW.map((s) => (
                <li key={s.title} className="flex gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-brand-soft text-brand [&_svg]:size-5" aria-hidden>{s.icon}</span>
                  <div className="grid content-start gap-0.5">
                    <h3 className="font-medium">{s.title}</h3>
                    <p className="text-[0.875rem] text-ink-2">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="max-w-[65ch] border-t border-line pt-5 text-[0.875rem] text-ink-2">
              A Student Committee is a group of volunteers in one country or region: IOU students, former students and friends. Together you make IOU known, support its students, and carry local questions back to the university.
            </p>
          </Section>
        }
        side={
          <Section id="agree" title={status.completed ? "You've done this" : "Before you start"}>
            <ul className="grid list-disc gap-2 pl-4 text-[0.875rem] text-ink-2 marker:text-ink-3">
              {EXPECTATIONS.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {status.completed ? (
              <ButtonLink href="/academy" variant="secondary" size="sm" className="justify-self-start">Go to the role academy</ButtonLink>
            ) : (
              <form action={completeOrientationChecklist} className="grid gap-4 border-t border-line pt-4">
                <label className="flex items-start gap-2.5 text-sm">
                  <input type="checkbox" name="acknowledged" required className="mt-0.5 size-4 accent-[var(--brand)]" /> I have read this and I agree.
                </label>
                <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Finish orientation</FormSubmitButton>
              </form>
            )}
          </Section>
        }
      />
    </>
  );
}
