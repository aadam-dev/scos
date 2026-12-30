import { clock, type Film } from "@/content/films";
import { cn } from "@/lib/utils";

/** A captioned recording. The words are in the picture, and below it for anyone who would rather read. */
export function FilmPlayer({ film, className, transcript = true }: { film: Film; className?: string; transcript?: boolean }) {
  return (
    <figure className={cn("grid min-w-0 gap-3", className)}>
      <video data-visit="scos.film" data-visit-detail={film.slug} className="aspect-[1600/1050] w-full rounded-[18px] border border-line bg-surface shadow-[0_24px_60px_-36px_oklch(0.2_0.04_265)]" controls playsInline muted preload="none" poster={`/films/${film.slug}.jpg`} aria-label={`${film.title}, a video with captions and no sound`}>
        <source src={`/films/${film.slug}.mp4`} type="video/mp4" />
        <track kind="captions" src={`/films/${film.slug}.vtt`} srcLang="en" label="English" />
      </video>
      <figcaption className="text-sm text-ink-3">
        <span className="num">{clock(film.seconds)}</span>, captions, no sound. The records and figures are examples.
        {transcript ? (
          <details className="mt-1">
            <summary className="w-fit cursor-pointer text-ink-2 underline underline-offset-2 hover:text-ink">Read it instead</summary>
            <ol className="mt-2 max-w-[68ch] list-decimal space-y-1 pl-5 text-ink-2">{film.cues.map((c) => <li key={c.at}>{c.text}</li>)}</ol>
          </details>
        ) : null}
      </figcaption>
    </figure>
  );
}
