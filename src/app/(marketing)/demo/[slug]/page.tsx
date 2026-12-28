import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { FilmPlayer } from "@/components/demo/film";
import { DemoPlayer } from "@/components/demo/player";
import { DEMO_ROLES, USE_CASES, findUseCase } from "@/content/demo/use-cases";
import { filmBySlug } from "@/content/films";

export const dynamicParams = false;
export const generateStaticParams = () => USE_CASES.map((u) => ({ slug: u.slug }));

export async function generateMetadata({ params }: PageProps<"/demo/[slug]">): Promise<Metadata> {
  const useCase = findUseCase((await params).slug);
  return useCase ? { title: `${useCase.title} | Try SCOS`, description: useCase.why } : {};
}

export default async function UseCasePage({ params }: PageProps<"/demo/[slug]">) {
  const useCase = findUseCase((await params).slug);
  if (!useCase) notFound();
  const film = filmBySlug(useCase.film);
  const role = DEMO_ROLES.find((r) => r.key === useCase.role)!;
  return (
    <div className="bg-bg text-ink">
      <div className="mx-auto max-w-4xl px-3 pt-8 pb-16 sm:px-6 sm:pt-12">
        <div className="px-1">
          <Link href="/demo#try" className="inline-flex min-h-9 items-center gap-1.5 text-sm text-ink-2 hover:text-ink"><ArrowLeft className="size-4" aria-hidden /> All exercises</Link>
          <h1 className="mt-2 font-display text-[clamp(2rem,5vw,3rem)] leading-[1.08] text-balance">{useCase.title}</h1>
          <p className="mt-3 max-w-[60ch] text-[1.0625rem] text-ink-2">{useCase.why}</p>
          <p className="mt-2 text-sm text-ink-3">{role.label} · about {useCase.minutes === 1 ? "a minute" : `${useCase.minutes} minutes`}</p>
        </div>
        <div className="mt-6"><DemoPlayer useCase={useCase} /></div>
        {film ? (
          <section aria-labelledby="film-title" className="mt-14 px-1">
            <h2 id="film-title" className="mb-4 font-display text-[1.75rem] leading-tight">See it in SCOS</h2>
            <FilmPlayer film={film} />
          </section>
        ) : null}
      </div>
    </div>
  );
}
