import { createPortal } from 'react-dom';
import { useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';

/** Where the three always-available tools live when the screen is too cramped
 *  for them to float.
 *
 *  Skill Test, the Oracle and the Muse are round buttons floating over the
 *  bottom corners. On a 320px phone, and at a large text setting, they sat on
 *  top of the controls underneath them — so they used to hide themselves. That
 *  removed all three features with no other way in: the UX bots' large-text
 *  and small-phone players both stalled looking for "Make a Skill Test".
 *
 *  So instead of disappearing they dock: a strip of three ordinary buttons in
 *  the normal flow, just above the tab bar, where they cover nothing. */
export const TOOL_DOCK_ID = 'tool-dock';

/** The strip's element, published to the tools the moment it is mounted. The
 *  tools render in the same pass as the strip, so on the first render there is
 *  nothing to portal into yet; they subscribe and portal in once there is. */
let dock: HTMLElement | null = null;
const waiting = new Set<() => void>();
const subscribe = (fn: () => void) => { waiting.add(fn); return () => { waiting.delete(fn); }; };
const current = () => dock;
const hold = (el: HTMLElement | null) => { dock = el; for (const fn of waiting) fn(); };

/** The strip itself. Layout renders it only when the tools are docked. */
export function ToolDockBar() {
  return (
    <div
      id={TOOL_DOCK_ID}
      ref={hold}
      data-ux="chrome"
      className="shrink-0 border-t border-[#14FF00]/40 bg-black flex items-stretch gap-1 px-1 py-1"
    />
  );
}

/** A tool's own button: floating where there is room, in the strip where there
 *  is not. */
export function ToolTrigger({ docked, children }: { docked: boolean; children: ReactNode }) {
  const bar = useSyncExternalStore(subscribe, current, () => null);
  if (!docked) return <>{children}</>;
  return bar ? createPortal(children, bar) : null;
}

/** The look of a docked button: one third of the strip, tall enough to tap,
 *  and it says what it is — a voice-control player has to be able to name it. */
export const dockedClass =
  'flex-1 min-w-0 min-h-11 px-1 flex items-center justify-center gap-1.5 ' +
  'bg-black border rounded-sm text-[11px] uppercase tracking-wide truncate';
