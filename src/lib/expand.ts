/**
 * In-place expansion: the effects rack and pedal board grow out of their card and shrink back into it
 * (FLIP, transform only). The start transform is applied inline before the window's first paint, so the
 * first frame already sits exactly on the card however long that frame takes to render; the animation
 * then starts on the next frames and travels centre-to-centre in a straight line to transform: none.
 */
const SELECTOR = '.fx-window';
let origin: Element | null = null;
const source = new WeakMap<Element, Element>();
const done = new WeakSet<Element>();
const EASE_OUT = 'cubic-bezier(.22,.7,.25,1)';

/** Transform that makes the window (at its resting box f) cover the card box o, origin at the window centre. */
export function cover(f: DOMRect, o: DOMRect) {
  if (!f.width || !f.height || !o.width || !o.height) return 'none';
  const dx = o.left + o.width / 2 - (f.left + f.width / 2);
  const dy = o.top + o.height / 2 - (f.top + f.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${o.width / f.width}, ${o.height / f.height})`;
}

const kids = (el: HTMLElement) => Array.from(el.children) as HTMLElement[];

function grow(el: HTMLElement) {
  if (done.has(el)) return;
  done.add(el);
  const src = origin;
  if (!src) return;
  source.set(el, src);
  el.style.transformOrigin = '50% 50%';
  const start = cover(el.getBoundingClientRect(), src.getBoundingClientRect());
  // Runs inside the MutationObserver microtask, i.e. before the browser paints the new window.
  el.style.transform = start;
  kids(el).forEach(c => { c.style.opacity = '0'; });
  // Two frames: the heavy first render is on screen (at the card) before any time is counted.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!el.isConnected || el.classList.contains('closing')) return;
    el.animate([{ transform: start }, { transform: 'none' }], { duration: 300, easing: EASE_OUT });
    el.style.transform = '';
    kids(el).forEach((c, i) => {
      c.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 200, delay: 80 + i * 40, easing: EASE_OUT, fill: 'backwards' });
      c.style.opacity = '';
    });
  }));
}

function shrink(el: HTMLElement) {
  const src = source.get(el);
  el.getAnimations().forEach(a => a.finish());
  el.style.transform = '';
  kids(el).forEach(c => { c.getAnimations().forEach(a => a.finish()); c.style.opacity = ''; });
  if (!src) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); return; }
  el.style.transformOrigin = '50% 50%';
  kids(el).reverse().forEach((c, i) => c.animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }],
    { duration: 110, delay: i * 25, easing: 'ease-in', fill: 'forwards' }));
  // The card is hidden (visibility), not removed, so its box is still where the window must land.
  el.animate([{ transform: 'none' }, { transform: cover(el.getBoundingClientRect(), src.getBoundingClientRect()) }],
    { duration: 170, delay: 50, easing: 'cubic-bezier(.45,0,.55,1)', fill: 'forwards' });
}

export function installExpand(): () => void {
  const down = (e: PointerEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    const src = t?.closest('[data-expand-from]');
    if (src && !src.closest(SELECTOR)) origin = src;
  };
  const scan = (n: Node) => {
    if (!(n instanceof HTMLElement)) return;
    if (n.matches(SELECTOR)) grow(n);
    n.querySelectorAll<HTMLElement>(SELECTOR).forEach(grow);
  };
  const mo = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(scan);
      else if (m.target instanceof HTMLElement && m.target.matches(SELECTOR) && m.target.classList.contains('closing') && !m.oldValue?.includes('closing')) shrink(m.target);
    }
  });
  document.addEventListener('pointerdown', down, true);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  return () => { document.removeEventListener('pointerdown', down, true); mo.disconnect(); };
}
