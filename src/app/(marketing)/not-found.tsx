import Link from "next/link";
import { ButtonLink } from "@/components/workspace/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-24 sm:px-6">
      <h1 className="text-4xl font-semibold tracking-tight text-ink">Page not found</h1>
      <p className="mt-3 text-ink-2">The address may have a typing mistake, or the page may have moved.</p>
      <div className="mt-8 flex flex-wrap items-center gap-4">
        <ButtonLink href="/committees" size="lg">Find a committee</ButtonLink>
        <Link href="/" className="text-sm font-medium text-brand-strong underline underline-offset-4">Go to the front page</Link>
      </div>
    </div>
  );
}
