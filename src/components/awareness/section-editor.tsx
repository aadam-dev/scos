"use client";

import { attempt } from "@/lib/attempt";
import { useCallback, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Heading2, Heading3, Italic, Link2, List, ListOrdered, Loader2, Lock, Pencil } from "lucide-react";
import { claimAwarenessSection, releaseAwarenessSection, saveAwarenessSection } from "@/actions/awareness-builder";
import { WButton } from "@/components/workspace";
import { wordCount } from "@/lib/awareness/richtext";
import { useUnsaved } from "@/lib/use-unsaved";
import { cn } from "@/lib/utils";
import { useSectionPresence } from "./presence";
import { RichText } from "./rich-text";

const SAVE_DELAY = 1800;
const HEARTBEAT = 45_000;

type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * One written section of the Awareness report. Reading is open to the whole
 * committee; editing takes a lock so two people never overwrite each other.
 * Text autosaves as you type and the lock is kept fresh while you work; it lapses
 * after two idle minutes so a closed laptop never blocks the team.
 */
export function SectionEditor({
  sectionId,
  sectionKey,
  body,
  hint,
  canEdit,
  holderName,
  meId,
  lockedByMe,
  onEditing,
}: {
  sectionId: string;
  sectionKey: string;
  body: unknown;
  hint: string | null;
  canEdit: boolean;
  /** Someone else holding the lock right now, if anyone. */
  holderName: string | null;
  meId: string;
  lockedByMe: boolean;
  onEditing?: (editing: boolean) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [save, setSave] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const editingRef = useRef(false);
  const latest = useRef<string | null>(null);
  const version = useRef(0);
  const unsavedRef = useUnsaved();
  const presence = useSectionPresence(sectionKey);
  const liveHolder = presence.liveEditor ?? holderName;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: { openOnClick: false, autolink: true, protocols: ["https", "http"] },
        codeBlock: false,
        code: false,
      }),
    ],
    content: body && typeof body === "object" && (body as { type?: string }).type === "doc" ? (body as object) : "",
    editable: false,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: "awareness-prose min-h-24 px-4 py-3 outline-none",
        "aria-label": "Section text",
      },
    },
    onUpdate: ({ editor: e }) => {
      if (!editingRef.current) return;
      dirty.current = true;
      latest.current = JSON.stringify(e.getJSON());
      unsavedRef.current = navigator.onLine ? "saving" : true;
      setSave("idle");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY);
    },
  });

  const inFlight = useRef<Promise<boolean> | null>(null);
  const flush = useCallback(async (): Promise<boolean> => {
    // A save still on its way may yet fail, so nothing counts as saved until it has answered.
    if (inFlight.current) await inFlight.current;
    if (!editor || !dirty.current) return true;
    dirty.current = false;
    setSave("saving");
    const sending = attempt(() => saveAwarenessSection(sectionId, JSON.stringify(editor.getJSON()), version.current));
    inFlight.current = sending.then((r) => r.ok);
    const result = await sending;
    inFlight.current = null;
    if (result.ok) {
      if ("version" in result && result.version !== undefined) version.current = result.version;
      if (!dirty.current) unsavedRef.current = false;
      setSave("saved");
      setError(null);
      return true;
    }
    dirty.current = true;
    unsavedRef.current = true;
    setSave("error");
    setError(result.message);
    return false;
  }, [editor, sectionId, unsavedRef]);

  // Keep showing the latest saved text when not editing (someone else saved).
  useEffect(() => {
    if (!editor || editingRef.current) return;
    const next = body && typeof body === "object" && (body as { type?: string }).type === "doc" ? (body as object) : "";
    editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, body]);

  useEffect(() => {
    if (!editing) return;
    const beat = setInterval(() => {
      if (dirty.current) void flush();
      else void claimAwarenessSection(sectionId).catch(() => undefined);
    }, HEARTBEAT);
    const leave = () => {
      if (dirty.current) void flush();
    };
    window.addEventListener("pagehide", leave);
    // Back on a connection: send what was typed without one.
    window.addEventListener("online", leave);
    return () => {
      clearInterval(beat);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("online", leave);
    };
  }, [editing, flush, sectionId]);

  // Following a link mid-edit saves the last words, then frees the section.
  useEffect(
    () => () => {
      if (!editingRef.current) return;
      if (timer.current) clearTimeout(timer.current);
      const before = inFlight.current;
      void (async () => {
        await before; // if that one failed, its words are still waiting
        const words = dirty.current ? latest.current : null;
        if (words) await attempt(() => saveAwarenessSection(sectionId, words, version.current));
        await releaseAwarenessSection(sectionId);
      })().catch(() => undefined);
    },
    [sectionId],
  );

  async function begin(takeOver = false) {
    setError(null);
    const result = await attempt(() => claimAwarenessSection(sectionId, takeOver));
    if (!result.ok) {
      setBlocked(result.message);
      return;
    }
    setBlocked(null);
    // Start from the newest words, not from a page that has been open for a while.
    if ("version" in result && result.version !== undefined) {
      version.current = result.version;
      const now = result.body as { type?: string } | null | undefined;
      if (!dirty.current) editor?.commands.setContent(now?.type === "doc" ? now : "", { emitUpdate: false });
    }
    editingRef.current = true;
    setEditing(true);
    onEditing?.(true);
    presence.setEditing(true);
    editor?.setEditable(true);
    editor?.commands.focus("end");
  }

  async function finish() {
    if (timer.current) clearTimeout(timer.current);
    const ok = await flush();
    if (!ok) return;
    editingRef.current = false;
    setEditing(false);
    onEditing?.(false);
    presence.setEditing(false);
    editor?.setEditable(false);
    await releaseAwarenessSection(sectionId).catch(() => undefined);
  }

  const editorEmpty = useEditorState({ editor, selector: (s) => s.editor?.isEmpty ?? true });
  // Until the editor mounts (it is client-only), judge by the saved text and show it as is.
  const empty = editor ? editorEmpty : wordCount(body) === 0;

  return (
    <div className="grid gap-2" data-live-hold={editing ? "" : undefined}>
      <div className={cn("rounded-card border bg-surface transition-colors", editing ? "border-brand ring-2 ring-brand/15" : "border-line")}>
        {editing && editor ? <Toolbar editor={editor} /> : null}
        {!editing && empty ? (
          <p className="px-4 py-3 text-[0.8125rem] text-ink-3">{hint ?? "Nothing written yet."}</p>
        ) : null}
        {editor ? (
          <div className={cn(!editing && empty && "hidden")}>
            <EditorContent editor={editor} />
          </div>
        ) : !empty ? (
          <RichText body={body} className="awareness-prose px-4 py-3" />
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[0.8125rem]">
        {editing ? (
          <>
            <WButton size="sm" type="button" onClick={finish}>
              Done
            </WButton>
            <span className="text-ink-3" aria-live="polite">
              {save === "saving" ? (
                <span className="inline-flex items-center gap-1">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> Saving…
                </span>
              ) : save === "saved" ? (
                "Saved"
              ) : save === "error" ? (
                <span className="text-neg">{error}</span>
              ) : (
                "Changes save automatically"
              )}
            </span>
          </>
        ) : liveHolder && !lockedByMe ? (
          <>
            <span className="inline-flex items-center gap-1 text-ink-2">
              <Lock className="size-3.5" aria-hidden /> {liveHolder} is editing
            </span>
            {canEdit ? (
              <button type="button" onClick={() => begin(true)} className="text-ink-3 underline-offset-2 hover:text-ink hover:underline">
                Take over
              </button>
            ) : null}
          </>
        ) : canEdit ? (
          <WButton size="sm" variant="secondary" type="button" onClick={() => begin(lockedByMe)}>
            <Pencil aria-hidden /> {empty ? "Write" : "Edit"}
          </WButton>
        ) : null}
        {blocked ? (
          <span className="text-neg">
            {blocked}{" "}
            <button type="button" onClick={() => begin(true)} className="underline">
              Take over anyway
            </button>
          </span>
        ) : null}
      </div>
      <span hidden data-me={meId} />
    </div>
  );
}

function Toolbar({ editor }: { editor: NonNullable<ReturnType<typeof useEditor>> }) {
  const state = useEditorState({
    editor,
    selector: (s) => ({
      h2: s.editor.isActive("heading", { level: 2 }),
      h3: s.editor.isActive("heading", { level: 3 }),
      bold: s.editor.isActive("bold"),
      italic: s.editor.isActive("italic"),
      bullet: s.editor.isActive("bulletList"),
      ordered: s.editor.isActive("orderedList"),
      link: s.editor.isActive("link"),
    }),
  });
  const tools = [
    { key: "h2", label: "Heading", icon: Heading2, on: state.h2, run: () => editor.chain().focus().toggleHeading({ level: 2 }).run() },
    { key: "h3", label: "Subheading", icon: Heading3, on: state.h3, run: () => editor.chain().focus().toggleHeading({ level: 3 }).run() },
    { key: "bold", label: "Bold", icon: Bold, on: state.bold, run: () => editor.chain().focus().toggleBold().run() },
    { key: "italic", label: "Italic", icon: Italic, on: state.italic, run: () => editor.chain().focus().toggleItalic().run() },
    { key: "bullet", label: "Bulleted list", icon: List, on: state.bullet, run: () => editor.chain().focus().toggleBulletList().run() },
    { key: "ordered", label: "Numbered list", icon: ListOrdered, on: state.ordered, run: () => editor.chain().focus().toggleOrderedList().run() },
    {
      key: "link",
      label: "Link",
      icon: Link2,
      on: state.link,
      run: () => {
        if (editor.isActive("link")) return editor.chain().focus().unsetLink().run();
        const href = window.prompt("Link address (https://…)");
        if (href && /^https?:\/\//i.test(href)) editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
      },
    },
  ];
  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-0.5 border-b border-line px-2 py-1.5">
      {tools.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-label={t.label}
          aria-pressed={t.on}
          title={t.label}
          onMouseDown={(e) => e.preventDefault()}
          onClick={t.run}
          className={cn("grid size-8 place-items-center rounded-control text-ink-2 hover:bg-surface-2 hover:text-ink", t.on && "bg-brand-soft text-ink")}
        >
          <t.icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  );
}
