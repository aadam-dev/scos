/** SCOS's own mark: a committee around its table, with the chair in gold. Also drawn in public/brand/scos-mark.svg. */
export function ScosMark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={className}>
      <rect width="64" height="64" rx="15" fill="#123a86" />
      <circle cx="32" cy="32" r="7.5" fill="none" stroke="#fff" strokeWidth="4.5" />
      <g fill="#fff">
        <circle cx="32" cy="12.5" r="5.6" />
        <circle cx="48.9" cy="22.25" r="5.6" />
        <circle cx="48.9" cy="41.75" r="5.6" />
        <circle cx="32" cy="51.5" r="5.6" />
        <circle cx="15.1" cy="41.75" r="5.6" />
      </g>
      <circle cx="15.1" cy="22.25" r="5.6" fill="#f2b84b" />
    </svg>
  );
}
