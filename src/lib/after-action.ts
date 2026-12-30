/**
 * After a press, the control that was pressed is often gone (an answered invitation) or was switched off
 * while it saved. Both drop a keyboard user at the top of the page and say nothing to a screen reader.
 * This puts them back where they were, and says the result when the form that would have shown it has gone.
 */
export function keepPlace(form: HTMLFormElement) {
  const pressed = document.activeElement instanceof HTMLElement && form.contains(document.activeElement) ? document.activeElement : null;
  const around = form.closest<HTMLElement>("section") ?? document.getElementById("main");
  return (message?: string) => {
    let said = false;
    for (const wait of [150, 700, 1800]) {
      setTimeout(() => {
        if (message && !said && !form.isConnected) {
          said = true;
          say(message);
        }
        if (!pressed || (document.activeElement && document.activeElement !== document.body)) return;
        if (pressed.isConnected) pressed.focus({ preventScroll: true });
        else land(around?.isConnected ? around : document.getElementById("main"));
      }, wait);
    }
  };
}

export function say(message: string) {
  const region = document.getElementById("said");
  if (region) region.textContent = message;
}

/** Focus somewhere that isn't a control, so the next Tab carries on from there. */
export function land(place: HTMLElement | null) {
  if (!place) return;
  if (!place.hasAttribute("tabindex")) place.tabIndex = -1;
  place.focus({ preventScroll: true });
}
