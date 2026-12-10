/**
 * In-place expansion: the effects rack and pedal board grow out of their card and shrink back into it
 * (FLIP, transform only). Centre-to-centre with a centred origin, measured on the frame the animation
 * starts, so the window travels in a straight line and never jumps when the animation hands back to CSS.
 */
const SELECTOR = '.fx-window';
let origin: Element | null = null;
const source = new WeakMap<Element, Element>();
const done = new WeakSet<Element>();

/** Transform that makes the window (at its resting box f) cover the card box o, origin at the window centre. */
function cover(f: DOMRect, o: DOMRect) {
  if (!f.width || !f.height || !o.width || !o.height) return 'none';
  const dx = o.left + o.width / 2 - (f.left + f.width / 2);
  const dy = o.top + o.height / 2 - (f.top + f.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${o.width / f.width}, ${o.height / f.height})`;
}

function grow(el: HTMLElement) {
  if (done.has(el)) return;
  done.add(el);
  const src = origin;
  if (!src) return;
  source.set(el, src);
  el.style.transformOrigin = '50% 50%';
  el.style.visibility = 'hidden';
  // Measure after the window's own layout settles, so the start box is exactly the card.
  requestAnimationFrame(() => {
    el.style.visibility = '';
    el.animate([{ transform: cover(el.getBoundingClientRect(), src.getBoundingClientRect()) }, { transform: 'none' }],
      { duration: 320, easing: 'cubic-bezier(.2,.8,.25,1)' });
    Array.from(el.children).forEach((c, i) => (c as HTMLElement).animate(
      [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }],
      { duration: 220, delay: 90 + i * 50, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }));
  });
}

function shrink(el: HTMLElement) {
  const src = source.get(el);
  if (!src) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); return; }
  el.style.transformOrigin = '50% 50%';
  Array.from(el.children).reverse().forEach((c, i) => (c as HTMLElement).animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }],
    { duration: 110, delay: i * 25, easing: 'ease-in', fill: 'forwards' }));
  // The card is hidden (visibility), not removed, so its box is still where the window must land.
  el.animate([{ transform: 'none' }, { transform: cover(el.getBoundingClientRect(), src.getBoundingClientRect()) }],
    { duration: 150, delay: 50, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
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
