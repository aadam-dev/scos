import { useEffect, useRef, type FormEvent } from "react";

/** true: ask before a refresh or a link. "saving": it saves itself when a link is followed, so only a refresh needs asking. */
type Unsaved = boolean | "saving";
const open = new Set<{ current: Unsaved }>();
const LOSE = "Leave this page? What you typed hasn't been saved and will be lost.";

function onRefresh(e: BeforeUnloadEvent) {
  if ([...open].some((r) => r.current)) e.preventDefault();
}

function onLink(e: MouseEvent) {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const link = e.target instanceof Element ? e.target.closest("a") : null;
  if (!link?.href || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
  const to = new URL(link.href, location.href);
  // Another site or a phone number: the browser asks for itself, or the page stays.
  if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
  const kept = [...open].filter((r) => r.current === true);
  if (!kept.length) return;
  if (window.confirm(LOSE)) for (const r of kept) r.current = false;
  else {
    e.preventDefault();
    e.stopPropagation();
  }
}

/** Asks before a refresh, a closed tab or a link throws away what was typed. Set it to false once it is saved. */
export function useUnsaved() {
  const unsaved = useRef<Unsaved>(false);
  useEffect(() => {
    if (!open.size) {
      window.addEventListener("beforeunload", onRefresh);
      document.addEventListener("click", onLink, true);
    }
    open.add(unsaved);
    return () => {
      open.delete(unsaved);
      if (!open.size) {
        window.removeEventListener("beforeunload", onRefresh);
        document.removeEventListener("click", onLink, true);
      }
    };
  }, []);
  return unsaved;
}

const WORDS = new Set(["text", "email", "tel", "url", "number"]);
/** Whether this change put words in a form. Ticks and choices are quick to make again. */
export function typedWords(e: FormEvent<HTMLElement>) {
  const el = e.target;
  // A box with no name is a search or saves by itself.
  if ((el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) && !el.name) return false;
  if (el instanceof HTMLTextAreaElement) return el.value !== el.defaultValue;
  return el instanceof HTMLInputElement && WORDS.has(el.type) && el.value !== el.defaultValue;
}
