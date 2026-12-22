/**
 * Minimal reader for the editor's JSON (Tiptap / ProseMirror). Used by the reader
 * view, the PDF and the checklist so all three agree on what a section says.
 */

export interface RichNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  content?: RichNode[];
}

export function isRichDoc(value: unknown): value is RichNode {
  return Boolean(value) && typeof value === "object" && (value as RichNode).type === "doc";
}

/** Plain text of a document, with paragraphs separated by blank lines. */
export function plainText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const n = node as RichNode;
  if (n.type === "text") return n.text ?? "";
  if (n.type === "hardBreak") return "\n";
  const inner = (n.content ?? []).map(plainText);
  const block = ["paragraph", "heading", "listItem", "blockquote"].includes(n.type ?? "");
  return block ? `${inner.join("")}\n\n` : inner.join("");
}

export function wordCount(node: unknown): number {
  const text = plainText(node).trim();
  return text ? text.split(/\s+/).length : 0;
}

/** A document made from plain paragraphs (used for seeding and tests). */
export function docFromText(text: string): RichNode {
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return {
    type: "doc",
    content: paragraphs.length
      ? paragraphs.map((p) => ({ type: "paragraph", content: [{ type: "text", text: p }] }))
      : [{ type: "paragraph" }],
  };
}
