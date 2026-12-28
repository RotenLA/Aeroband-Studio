import { useEffect } from 'react';
import { fitPanel, isZoomKey } from '@/lib/viewportSafety';

/** Fixed portals are measured after layout, including mode/language changes and resizes. */
export function useViewportSafety() {
  useEffect(() => {
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) e.preventDefault(); };
    const key = (e: KeyboardEvent) => { if (isZoomKey(e)) e.preventDefault(); };
    const gesture = (e: Event) => e.preventDefault();
    let frame = 0;
    const watched = new Set<HTMLElement>();
    const update = () => {
      frame = 0;
      // Our own measurement writes must not schedule a second measurement forever.
      mutation.disconnect();
      for (const el of watched) if (!el.isConnected) { resize.unobserve(el); watched.delete(el); }
      document.querySelectorAll<HTMLElement>('.float-card').forEach(el => {
        if (!watched.has(el)) { watched.add(el); resize.observe(el); }
        if (getComputedStyle(el).position !== 'fixed' || getComputedStyle(el).transform !== 'none') return;
        const rect = el.getBoundingClientRect();
        // Remove the old cap synchronously: measuring the capped box only sees
        // its truncated height and wrongly chooses scrolling instead of moving.
        el.style.maxHeight = 'none';
        const full = el.getBoundingClientRect();
        const pos = fitPanel(rect.left, rect.top, full.width, full.height, window.innerWidth, window.innerHeight);
        if (Math.abs(pos.left - rect.left) > .5) { el.style.left = `${pos.left}px`; el.style.right = 'auto'; }
        if (Math.abs(pos.top - rect.top) > .5) { el.style.top = `${pos.top}px`; el.style.bottom = 'auto'; }
        const max = full.height > window.innerHeight - 24 ? `${Math.max(0, window.innerHeight - 24)}px` : 'none';
        if (el.style.maxHeight !== max) el.style.maxHeight = max;
      });
      mutation.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule);
    const mutation = new MutationObserver(schedule);
    mutation.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    window.addEventListener('resize', schedule);
    document.addEventListener('wheel', wheel, { passive: false, capture: true });
    document.addEventListener('keydown', key, true);
    document.addEventListener('gesturestart', gesture, { passive: false });
    document.addEventListener('gesturechange', gesture, { passive: false });
    schedule();
    return () => {
      cancelAnimationFrame(frame); resize.disconnect(); mutation.disconnect();
      window.removeEventListener('resize', schedule);
      document.removeEventListener('wheel', wheel, true); document.removeEventListener('keydown', key, true);
      document.removeEventListener('gesturestart', gesture); document.removeEventListener('gesturechange', gesture);
    };
  }, []);
}