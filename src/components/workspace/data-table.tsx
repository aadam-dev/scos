import Link from "@/components/workspace/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * One table for registers and statements, replacing hand-rolled
 * <table>s: soft rows, a quiet sticky header, tabular figures on the right,
 * and on a phone each row becomes a small card of label and value.
 */
export interface Column {
  label: string;
  align?: "left" | "right";
  /** Hide on narrow screens; the phone card still shows it. */
  hideBelow?: "md" | "lg";
  className?: string;
}

export interface TableRow {
  key: string;
  cells: ReactNode[];
  href?: string;
  tone?: "neg" | "warn" | "muted";
}

const hide = { md: "hidden md:table-cell", lg: "hidden lg:table-cell" } as const;

export function DataTable({
  columns,
  rows,
  caption,
  footer,
  empty = "Nothing here yet.",
  minWidth = "40rem",
  className,
}: {
  columns: Column[];
  rows: TableRow[];
  caption: string;
  footer?: ReactNode[];
  empty?: ReactNode;
  minWidth?: string;
  className?: string;
}) {
  if (!rows.length) return <p className="px-1 py-6 text-[0.8125rem] text-ink-3">{empty}</p>;
  return (
    <div className={cn("min-w-0", className)}>
      {/* Wide screens: a real table. */}
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-[0.8125rem]" style={{ minWidth }}>
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-[1] bg-surface">
            <tr>
              {columns.map((c, i) => (
                <th
                  key={c.label + i}
                  scope="col"
                  className={cn(
                    "border-b border-line px-3 pt-1 pb-2.5 text-xs font-normal whitespace-nowrap text-ink-3",
                    c.align === "right" ? "text-right" : "text-left",
                    c.hideBelow && hide[c.hideBelow],
                    c.className,
                  )}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className={cn("group relative transition-colors duration-150", r.href && "hover:bg-surface-2", r.tone === "muted" && "text-ink-3")}>
                {r.cells.map((cell, i) => {
                  const c = columns[i];
                  return (
                    <td
                      key={i}
                      className={cn(
                        "border-b border-line/70 px-3 py-3 align-middle first:rounded-l-[10px] last:rounded-r-[10px]",
                        c?.align === "right" ? "num text-right" : "text-left",
                        i === 0 && "font-medium text-ink",
                        i === 0 && r.tone === "neg" && "text-neg",
                        c?.hideBelow && hide[c.hideBelow],
                        c?.className,
                      )}
                    >
                      {i === 0 && r.href ? (
                        <Link href={r.href} className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-[var(--focus)]">
                          {cell}
                        </Link>
                      ) : (
                        cell
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {footer ? (
            <tfoot>
              <tr>
                {footer.map((f, i) => (
                  <td key={i} className={cn("px-3 pt-3 font-medium text-ink", columns[i]?.align === "right" ? "num text-right" : "text-left", columns[i]?.hideBelow && hide[columns[i].hideBelow!])}>
                    {f}
                  </td>
                ))}
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      {/* Phones: one card per row. */}
      <ul role="list" aria-label={caption} className="grid gap-2 sm:hidden">
        {rows.map((r) => (
          <li key={r.key} className="relative grid gap-1.5 rounded-[14px] bg-surface-2/70 p-3.5 text-[0.8125rem]">
            <div className="font-medium text-ink">
              {r.href ? (
                <Link href={r.href} className="after:absolute after:inset-0">
                  {r.cells[0]}
                </Link>
              ) : (
                r.cells[0]
              )}
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
              {r.cells.slice(1).map((cell, i) => (
                <div key={i} className="contents">
                  <dt className="text-ink-3">{columns[i + 1]?.label}</dt>
                  <dd className={cn("text-right text-ink", columns[i + 1]?.align === "right" && "num")}>{cell}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
        {footer ? (
          <li className="grid grid-cols-2 gap-x-4 px-3.5 text-[0.8125rem] font-medium">
            {footer.map((f, i) => (i === 0 ? <span key={i}>{f}</span> : f ? <span key={i} className="num text-right">{f}</span> : null))}
          </li>
        ) : null}
      </ul>
    </div>
  );
}
