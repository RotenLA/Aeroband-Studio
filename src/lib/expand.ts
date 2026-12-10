/**
 * In-place expansion: every floating card / window grows out of the element that opened it
 * and shrinks back into it on close (FLIP with transform only, so it stays on the compositor).
 */
const SELECTOR = '.float-card, .fx-window';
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
  el.animate([{ transform: fromTransform(el, o), opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(.2,.8,.25,1)' });
}

function shrink(el: HTMLElement) {
  const raw = el.dataset['from'];
  if (!raw) { el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }); return; }
  const v = JSON.parse(raw) as { l: number; t: number; w: number; h: number };
  el.style.transformOrigin = '0 0';
  el.animate([{ transform: 'none', opacity: 1 }, { transform: fromTransform(el, new DOMRect(v.l, v.t, v.w, v.h)), opacity: 0 }], { duration: 190, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
}

export function installExpand(): () => void {
  const down = (e: PointerEvent) => {
    const t = e.target instanceof Element ? e.target : null;
    const src = t?.closest('[data-expand-from]') ?? t?.closest('button');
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
