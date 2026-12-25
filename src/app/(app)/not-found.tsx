import Link from "next/link";

export default function NotFound() {
  return (
    <div className="rounded-card border border-line bg-surface p-6 text-center">
      <h2 className="text-lg font-semibold text-ink">Page not found</h2>
      <p className="mt-1 text-sm text-ink-2">The page you requested is not available.</p>
      <Link className="mt-4 inline-flex text-sm font-semibold text-brand-strong" href="/">
        Return to dashboard
      </Link>
    </div>
  );
}
