import { useEffect, useRef } from 'react';

/** Keyboard behaviour every modal in the app owes its user.
 *
 *  Without it, focus stays on the page behind the dialog: the UX bots' keyboard
 *  player needed 35 Tab presses to reach the OK button of the first dialog in
 *  the game, having walked the whole screen underneath it first.
 *
 *  Attach the returned ref to the dialog box. On open it takes focus; Tab and
 *  Shift+Tab cycle inside it; on close the control that opened it gets focus
 *  back, so a keyboard user does not lose their place. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function useDialogFocus<T extends HTMLElement>(open: boolean) {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!open) return;
    const box = ref.current;
    if (!box) return;

    const opener = document.activeElement as HTMLElement | null;
    const items = () =>
      Array.from(box.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter((e) => e.offsetParent !== null || e === document.activeElement);

    // The first control, or the box itself when it holds only words.
    const first = items()[0];
    if (first) first.focus();
    else { box.setAttribute('tabindex', '-1'); box.focus(); }

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) { e.preventDefault(); return; }
      const at = list.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey
        ? (at <= 0 ? list.length - 1 : at - 1)
        : (at === -1 || at === list.length - 1 ? 0 : at + 1);
      e.preventDefault();
      list[next].focus();
    };

    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      // Only hand focus back if nothing else has claimed it since.
      if (opener && document.body.contains(opener)) opener.focus();
    };
  }, [open]);

  return ref;
}
