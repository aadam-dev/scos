import type { ReactNode } from "react";
import type { RichNode } from "@/lib/awareness/richtext";

/** Renders stored section text (Tiptap JSON) without loading the editor. */
export function RichText({ body, className }: { body: unknown; className?: string }) {
  const doc = body as RichNode | null;
  if (!doc || doc.type !== "doc" || !doc.content?.length) return null;
  return <div className={className ?? "awareness-prose"}>{blocks(doc.content)}</div>;
}

function inline(nodes: RichNode[] | undefined, key: string): ReactNode[] {
  return (nodes ?? []).map((n, i) => {
    const k = `${key}.${i}`;
    if (n.type === "hardBreak") return <br key={k} />;
    if (n.type !== "text") return <span key={k}>{inline(n.content, k)}</span>;
    let out: ReactNode = n.text;
    for (const m of n.marks ?? []) {
      if (m.type === "bold") out = <strong>{out}</strong>;
      else if (m.type === "italic") out = <em>{out}</em>;
      else if (m.type === "underline") out = <u>{out}</u>;
      else if (m.type === "strike") out = <s>{out}</s>;
      else if (m.type === "link") {
        const href = String(m.attrs?.href ?? "");
        if (/^https?:\/\//i.test(href)) {
          out = (
            <a href={href} target="_blank" rel="noopener noreferrer nofollow">
              {out}
            </a>
          );
        }
      }
    }
    return <span key={k}>{out}</span>;
  });
}

function blocks(nodes: RichNode[], key = "b"): ReactNode[] {
  return nodes.map((n, i) => {
    const k = `${key}.${i}`;
    switch (n.type) {
      case "heading":
        return Number(n.attrs?.level) <= 2 ? <h3 key={k}>{inline(n.content, k)}</h3> : <h4 key={k}>{inline(n.content, k)}</h4>;
      case "bulletList":
        return <ul key={k}>{(n.content ?? []).map((li, j) => <li key={`${k}.${j}`}>{blocks(li.content ?? [], `${k}.${j}`)}</li>)}</ul>;
      case "orderedList":
        return <ol key={k}>{(n.content ?? []).map((li, j) => <li key={`${k}.${j}`}>{blocks(li.content ?? [], `${k}.${j}`)}</li>)}</ol>;
      case "blockquote":
        return <blockquote key={k}>{blocks(n.content ?? [], k)}</blockquote>;
      case "horizontalRule":
        return <hr key={k} />;
      default:
        return <p key={k}>{inline(n.content, k)}</p>;
    }
  });
}
