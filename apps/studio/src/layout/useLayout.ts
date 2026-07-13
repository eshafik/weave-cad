/**
 * Which shell to render.
 *
 * Not "is the screen small" -- the shells are genuinely different products, not
 * one product with things hidden. A phone gets a task-focused, one-pane-at-a-time
 * app with a tab bar; a desktop gets the full CAD chrome with everything visible
 * at once. Shrinking the desktop layout until it fits a phone is how you get an
 * app nobody can use on either.
 */
import { useEffect, useState } from 'react';

export type Layout = 'mobile' | 'tablet' | 'desktop';

const MOBILE_MAX = 767;
const TABLET_MAX = 1099;

function current(): Layout {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w <= MOBILE_MAX) return 'mobile';
  if (w <= TABLET_MAX) return 'tablet';
  return 'desktop';
}

export function useLayout(): Layout {
  const [layout, setLayout] = useState<Layout>(current);

  useEffect(() => {
    const onResize = () => setLayout(current());
    window.addEventListener('resize', onResize);
    // Rotating a tablet changes the layout, and orientationchange fires before
    // innerWidth settles on some devices, so listen to both.
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);

  return layout;
}

/** True on a device where the primary input is a finger, not a mouse. */
export function useTouch(): boolean {
  const [touch, setTouch] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(pointer: coarse)');
    const onChange = () => setTouch(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return touch;
}

/** Respect the OS setting. A classroom deployment will be asked about this. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return reduced;
}
