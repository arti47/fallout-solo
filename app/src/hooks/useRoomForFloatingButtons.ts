import { useEffect, useState } from 'react';

/** Is there room for the floating Skill Test / Oracle / Muse buttons?
 *
 *  They are fixed over the page, so on a cramped screen they cover the content
 *  underneath — on a 320px phone, and at 200% text where they sat on top of the
 *  vitals on the character sheet.
 *
 *  This cannot be a media query. `em` in a media query is measured against the
 *  browser's INITIAL font size, not the root element's, so a larger text
 *  setting is invisible to CSS: at 200% the viewport is still 390px wide. The
 *  width is measured in root-em here instead, where the real root font size
 *  can be read. */
const MIN_ROOT_EM_WIDE = 22;
const MIN_ROOT_EM_TALL = 35;

export function useRoomForFloatingButtons(): boolean {
  const [room, setRoom] = useState(true);

  useEffect(() => {
    const measure = () => {
      const rootPx = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      setRoom(
        window.innerWidth / rootPx >= MIN_ROOT_EM_WIDE &&
        window.innerHeight / rootPx >= MIN_ROOT_EM_TALL
      );
    };
    measure();
    window.addEventListener('resize', measure);
    // A text-size change fires no resize event — the viewport is the same, the
    // words are bigger — so watch the root box as well, which does change.
    const ro = new ResizeObserver(measure);
    ro.observe(document.documentElement);
    return () => { window.removeEventListener('resize', measure); ro.disconnect(); };
  }, []);

  return room;
}
