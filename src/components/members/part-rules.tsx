import { Section } from "@/components/workspace";
import { PART_RULES } from "@/lib/taking-part";

/** The rules, wherever someone is judged by them. */
export function PartRules() {
  return (
    <Section id="rules" title="The rules" description="The same for every member of every committee.">
      <dl className="grid gap-3.5 text-[0.8125rem]">
        {PART_RULES.map((r) => (
          <div key={r.label} className="grid gap-0.5">
            <dt className="font-medium text-ink">{r.label}</dt>
            <dd className="text-ink-2">{r.text}</dd>
          </div>
        ))}
      </dl>
      <p className="border-t border-line pt-3 text-[0.8125rem] text-ink-3">SCOS never removes or penalises anyone. It only shows who might need a call.</p>
    </Section>
  );
}
