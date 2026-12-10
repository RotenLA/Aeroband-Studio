/**
 * In-place expansion: every floating card / window grows out of the element that opened it
 * and shrinks back into it on close (FLIP with transform only, so it stays on the compositor).
 */
// Only the effects rack and pedal board expand in place; other windows just fade.
const SELECTOR = '.fx-window';
let origin: DOMRect | null = null;
const done = new WeakSet<Element>();

function fromTransform(el: HTMLElement, o: DOMRect) {
  const f = el.getBoundingClientRect();
  if (!f.width || !f.height) return 'none';
  return `translate(${o.left - f.left}px, ${o.top - f.top}px) scale(${o.width / f.width}, ${o.height / f.height})`;
}

function grow(el: HTMLElement) {
  if (done.has(el)) return;
  done.add(el);
  const o = origin;
  el.dataset['from'] = o ? JSON.stringify({ l: o.left, t: o.top, w: o.width, h: o.height }) : '';
  if (!o) return;
  el.style.transformOrigin = '0 0';
  el.animate([{ transform: fromTransform(el, o) }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.25,1)' });
  // Contents slide out of the card after the shell starts growing, instead of appearing stretched.
  Array.from(el.children).forEach((c, i) => (c as HTMLElement).animate(
    [{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }],
    { duration: 220, delay: 90 + i * 50, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'backwards' }));
}

function shrink(el: HTMLElement) {
  const raw = el.dataset['from'];
  if (!raw) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); return; }
  const v = JSON.parse(raw) as { l: number; t: number; w: number; h: number };
  el.style.transformOrigin = '0 0';
  // Contents retract first, then the shell folds back into its card.
  Array.from(el.children).reverse().forEach((c, i) => (c as HTMLElement).animate(
    [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-8px)' }],
    { duration: 110, delay: i * 25, easing: 'ease-in', fill: 'forwards' }));
  el.animate([{ transform: 'none' }, { transform: fromTransform(el, new DOMRect(v.l, v.t, v.w, v.h)) }], { duration: 230, delay: 50, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
}

export function installExpand(): () => void {
  const down = (e: PointerEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    const src = t?.closest('[data-expand-from]');
    if (src && !src.closest(SELECTOR)) origin = src.getBoundingClientRect();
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
