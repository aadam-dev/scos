import { SafeForm } from "@/components/ui/safe-form";
import { CalendarCheck, Camera, FilePenLine, FileText, Gauge, HeartHandshake, LifeBuoy, Megaphone, Trophy, Users, Wallet } from "lucide-react";
import Link from "@/components/workspace/link";
import type { ReactNode } from "react";
import { completeOrientationChecklist } from "@/actions/auth";
import { Alert } from "@/components/ui/alert";
import { FormSubmitButton } from "@/components/ui/form-submit-button";
import { DutyList } from "@/components/academy/duty-list";
import { jobsFor } from "@/content/duties";
import { ButtonLink, PageHeader, Section, TwoColumn } from "@/components/workspace";
import { getProfileOrientationStatus } from "@/lib/data";
import { getCurrentProfile } from "@/lib/profile";

export const metadata = { title: "Orientation | SCOS" };

interface Orientation {
  title: string;
  description: string;
  heading: string;
  steps: { icon: ReactNode; title: string; text: string; href?: string }[];
  about: string;
  agree: string[];
  next: { href: string; label: string };
}

const MEMBER: Orientation = {
  title: "How the committee works",
  description: "Five minutes, once. Then you know what to do and where it lives in SCOS.",
  heading: "A semester in four steps",
  steps: [
    { icon: <HeartHandshake />, title: "Serve", text: "Run outreach, help students, answer questions about IOU where you live." },
    { icon: <Camera />, title: "Log it", text: "Meetings and events you attend are added for you. Log the rest, with a photo." },
    { icon: <CalendarCheck />, title: "Meet", text: "Check in at meetings. Aim for 60% attendance or more." },
    { icon: <FileText />, title: "Send", text: "Send your hours to be signed, upload the signed form to IOU, and IOU gives the final word." },
  ],
  about:
    "A Student Committee is a group of volunteers in one country or region: IOU students, former students and friends. Together you make IOU known, support its students, and carry local questions back to the university.",
  agree: [
    "The committee supports IOU locally. IOU, not the committee, decides on service hours.",
    "I log what I do, with proof, and I send my own form to IOU.",
    "I come to meetings, check in, and read the minutes.",
    "My chair and secretary can see my logs and attendance.",
  ],
  next: { href: "/your-role", label: "See your role" },
};

const OFFICER: Orientation = {
  title: "How you look after the committees",
  description: "Five minutes, once. What an SC Officer does in SCOS, and where to find it.",
  heading: "Your work in eight parts",
  steps: [
    { icon: <Gauge />, title: "See how they are doing", text: "The officer desk shows every committee, which ones need you, and why.", href: "/officer" },
    { icon: <Megaphone />, title: "Write once", text: "Send one message to every committee. See who opened it and remind the rest.", href: "/officer/messages" },
    { icon: <FilePenLine />, title: "Sign students' hours", text: "Check the work on each supervisor form, grade it and sign. Students upload it to IOU.", href: "/officer/forms" },
    { icon: <LifeBuoy />, title: "Answer them", text: "Students' issues, speakers and ideas arrive in one list, urgent ones first.", href: "/officer/requests" },
    { icon: <Wallet />, title: "Decide on budgets", text: "Approve a budget, lower a line, or decline it. The committee sees your reason.", href: "/officer/funding" },
    { icon: <Trophy />, title: "Run Awareness Month", text: "Read the reports, choose the judges, and publish the top 10.", href: "/officer/awareness" },
    { icon: <Users />, title: "Meet the reps", text: "Plan the All Rep meetings and show the check-in code on the screen.", href: "/officer/all-rep" },
    { icon: <FileText />, title: "Report the semester", text: "Download one document covering every committee, ready to share with IOU.", href: "/officer/report" },
  ],
  about:
    "Chairs run their own committees: they plan, meet and check their members' logs. You support them, answer what they can't, and keep the whole programme in view.",
  agree: [
    "I can see every committee's records. I use them only for this work and keep them private.",
    "IOU decides on service hours and prizes. SCOS keeps the record.",
    "I give a reason when I return, lower or decline something.",
    "What I change or export is kept in the audit trail with my name.",
  ],
  next: { href: "/officer", label: "Go to the officer desk" },
};

export default async function OrientationPage({ searchParams }: PageProps<"/orientation">) {
  const [{ message }, status, profile] = await Promise.all([searchParams, getProfileOrientationStatus(), getCurrentProfile()]);
  const o = profile?.platform_role === "officer" ? OFFICER : MEMBER;
  const jobs = jobsFor(profile ?? {});
  return (
    <>
      <PageHeader title={o.title} description={o.description} />
      {typeof message === "string" ? <Alert className="mt-4">{message}</Alert> : null}
      <TwoColumn
        main={
          <>
          <Section id="how" title={o.heading}>
            <ol className="grid gap-6 sm:grid-cols-2">
              {o.steps.map((s) => (
                <li key={s.title} className="flex gap-3.5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-brand-soft text-brand [&_svg]:size-5" aria-hidden>{s.icon}</span>
                  <div className="grid content-start gap-0.5">
                    <h3 className="font-medium">
                      {/* The other pages open only once this one is finished. */}
                      {s.href && status.completed ? <Link href={s.href} className="text-brand hover:underline">{s.title}</Link> : s.title}
                    </h3>
                    <p className="text-[0.875rem] text-ink-2">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
            <p className="max-w-[65ch] border-t border-line pt-5 text-[0.875rem] text-ink-2">
              {o.about}
            </p>
          </Section>
          {/* Links wait until orientation is done: the other pages open only then. */}
          {jobs.map((job) => (
            <DutyList key={job.key} job={job} links={status.completed} />
          ))}
          </>
        }
        side={
          <Section id="agree" title={status.completed ? "You've done this" : "Before you start"}>
            <ul className="grid list-disc gap-2 pl-4 text-[0.875rem] text-ink-2 marker:text-ink-3">
              {o.agree.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
            {status.completed ? (
              <ButtonLink href={o.next.href} variant="secondary" size="sm" className="justify-self-start">{o.next.label}</ButtonLink>
            ) : (
              <SafeForm action={completeOrientationChecklist} className="grid gap-4 border-t border-line pt-4">
                <label className="flex items-start gap-2.5 text-sm">
                  <input type="checkbox" name="acknowledged" required className="mt-0.5 size-4 accent-[var(--brand)]" /> I have read what is mine to do, and I agree.
                </label>
                <FormSubmitButton pendingLabel="Saving..." className="justify-self-start">Finish orientation</FormSubmitButton>
              </SafeForm>
            )}
          </Section>
        }
      />
    </>
  );
}
