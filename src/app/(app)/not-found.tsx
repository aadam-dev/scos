import Link from "@/components/workspace/link";

export default function NotFound() {
  return (
    <div className="rounded-card border border-line bg-surface p-6 text-center">
      <h2 className="text-lg font-semibold text-ink">Page not found</h2>
      <p className="mt-1 text-sm text-ink-2">It may have been removed, or it is not yours to open.</p>
      <Link className="mt-4 inline-flex text-sm font-semibold text-brand-strong" href="/dashboard">
        Go to Home
      </Link>
    </div>
  );
}
