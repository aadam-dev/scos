import { ArrowRight } from "lucide-react";
import { signInAsPersona } from "@/actions/demo-auth";
import { DEMO_PERSONAS } from "@/lib/demo-personas";

export function DemoSignIn() {
  return (
    <div className="mt-8 border-t border-line pt-6">
      <p className="text-sm font-medium text-ink">Try it as a demo person</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-3">
        Made-up people and records. These buttons go away before real members join.
      </p>
      <ul className="mt-4 grid gap-2">
        {DEMO_PERSONAS.map((persona) => (
          <li key={persona.key}>
            <form action={signInAsPersona}>
              <input type="hidden" name="persona" value={persona.key} />
              <button data-visit="scos.persona" data-visit-detail={persona.key} className="group flex w-full items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-3.5 py-3 text-left transition duration-200 hover:border-brand hover:bg-brand-tint">
                <span>
                  <span className="block text-sm font-medium text-ink">
                    {persona.name}
                    <span className="font-normal text-ink-2"> · {persona.title}</span>
                  </span>
                  <span className="mt-0.5 block text-xs text-ink-3">{persona.sees}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-ink-3 transition duration-200 group-hover:translate-x-0.5 group-hover:text-brand" />
              </button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
