import { useEffect, useState } from 'react';

/** Keeps the last open value mounted for the exit animation, so windows fade out the same way they fade in. */
export const EXIT_MS = 280;
export function usePresence<T>(value: T | null | false | undefined): { shown: T | null; closing: boolean } {
  const live = value === false || value === undefined ? null : value;
  const [shown, setShown] = useState<T | null>(live);
  useEffect(() => {
    if (live !== null) { setShown(live); return; }
    const t = window.setTimeout(() => setShown(null), EXIT_MS);
    return () => window.clearTimeout(t);
  }, [live]);
  return { shown: live ?? shown, closing: live === null && shown !== null };
}
