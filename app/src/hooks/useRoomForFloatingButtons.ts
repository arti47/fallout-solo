import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

/** Is there room for the floating Skill Test / Oracle / Muse buttons?
 *
 *  They are fixed over the page, so on a cramped screen they cover the content
 *  underneath — on a 320px phone, and at 200% text where they sat on top of
 *  the vitals on the character sheet. When this says no, the three dock into a
 *  strip above the tab bar instead (see ToolDock): they are never taken away,
 *  because there is no other route to them.
 *
 *  Some screens have no room whatever their size: the Map pins a square-detail
 *  panel to the bottom of the page, exactly where the buttons float, and that
 *  panel cannot be scrolled out from under them because they sit on top of the
 *  panel itself. Those screens are listed below.
 *
 *  This cannot be a media query. `em` in a media query is measured against the
 *  browser's INITIAL font size, not the root element's, so a larger text
 *  setting is invisible to CSS: at 200% the viewport is still 390px wide. The
 *  width is measured in root-em here instead, where the real root font size
 *  can be read. */
const MIN_ROOT_EM_WIDE = 22;
const MIN_ROOT_EM_TALL = 35;

/** Screens that pin something of their own to the bottom of the page. */
const PINNED_BOTTOM_PANEL = ['/map'];

export function useRoomForFloatingButtons(): boolean {
  const [room, setRoom] = useState(true);
  const { pathname } = useLocation();

  useEffect(() => {
    // A box one rem square — one root font size, whatever the body's font is. Changing the text size does not resize the window
    // and does not resize <html> — the viewport is the same, the words are
    // bigger — so neither a resize event nor a ResizeObserver on the root
    // notices it. This does: its own box is the root font size.
    const ruler = document.createElement('div');
    ruler.setAttribute('aria-hidden', 'true');
    ruler.style.cssText = 'position:fixed;top:0;left:0;width:1rem;height:1rem;pointer-events:none;visibility:hidden';
    document.body.appendChild(ruler);

    const measure = () => {
      const rootPx = ruler.getBoundingClientRect().width ||
        parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setRoom(
        window.innerWidth / rootPx >= MIN_ROOT_EM_WIDE &&
        window.innerHeight / rootPx >= MIN_ROOT_EM_TALL
      );
    };

    measure();
    window.addEventListener('resize', measure);
    const ro = new ResizeObserver(measure);
    ro.observe(ruler);
    return () => {
      window.removeEventListener('resize', measure);
      ro.disconnect();
      ruler.remove();
    };
  }, []);

  return room && !PINNED_BOTTOM_PANEL.some((route) => pathname.endsWith(route));
}
