import { BRAND_NAMES, LANGUAGE_FADE_MS, type Language } from '../language';
import { translateText } from './translate';

const ATTRIBUTES = ['aria-label', 'title', 'placeholder', 'data-tip', 'alt'];
const SKIP = 'script,style,textarea,[contenteditable=true],[data-language-value],[data-no-translate],.pdl-display,.mode-badge,.occ-mode,.fx-preview-name';
type Original = { source: string; shown: string };

/** Legacy text boundary: edits text values, never React nodes, controls, or user data. */
export class LanguageSurface {
  private texts = new WeakMap<Text, Original>();
  private attributes = new WeakMap<Element, Map<string, Original>>();
  private observer: MutationObserver;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private animations: Animation[] = [];
  private language: Language;
  constructor(private root: HTMLElement, language: Language) {
    this.language = language;
    this.observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'characterData' && record.target instanceof Text) this.text(record.target);
        else if (record.type === 'attributes' && record.target instanceof Element) this.element(record.target);
        else for (const node of record.addedNodes) this.walk(node);
      }
    });
    this.walk(root);
    this.observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  }
  private skip(element: Element | null) { return !element || !!element.closest(SKIP); }
  private text(node: Text) {
    if (this.skip(node.parentElement) || !node.data.trim() || BRAND_NAMES.has(node.data.trim())) return;
    const old = this.texts.get(node);
    const source = old && node.data === old.shown ? old.source : node.data;
    const shown = translateText(source, this.language);
    this.texts.set(node, { source, shown });
    if (node.data !== shown) node.data = shown;
  }
  private element(element: Element) {
    if (this.skip(element)) return;
    let originals = this.attributes.get(element);
    if (!originals) { originals = new Map(); this.attributes.set(element, originals); }
    for (const attribute of ATTRIBUTES) {
      const current = element.getAttribute(attribute);
      if (current === null) continue;
      const old = originals.get(attribute);
      const source = old && current === old.shown ? old.source : current;
      const shown = translateText(source, this.language);
      originals.set(attribute, { source, shown });
      if (current !== shown) element.setAttribute(attribute, shown);
    }
  }
  private walk(node: Node) {
    if (node instanceof Text) { this.text(node); return; }
    if (!(node instanceof Element) || this.skip(node)) return;
    this.element(node);
    for (const child of node.childNodes) this.walk(child);
  }
  private stopAnimation() {
    this.timers.forEach(clearTimeout); this.timers = [];
    this.animations.forEach(animation => animation.cancel()); this.animations = [];
  }
  switch(language: Language, changed: () => void) {
    this.stopAnimation();
    const apply = () => { this.language = language; changed(); this.walk(this.root); document.documentElement.lang = language === 'en' ? 'en' : 'zh-CN'; };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { apply(); return; }
    // Color alpha fades the glyphs only; neither the wall nor hardware graphics fade.
    const parents = new Set<HTMLElement>();
    const walker = document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (parent instanceof HTMLElement && node.textContent?.trim() && !parent.closest('script,style,[data-no-translate]') && !BRAND_NAMES.has(node.textContent.trim())) parents.add(parent);
      node = walker.nextNode();
    }
    for (const parent of parents) {
      if (!parent.animate || parent.getClientRects().length === 0) continue;
      const color = getComputedStyle(parent).color;
      this.animations.push(parent.animate([{color}, {color: 'transparent'}, {color}], {duration: LANGUAGE_FADE_MS, easing: 'ease-in-out'}));
    }
    this.timers.push(setTimeout(apply, LANGUAGE_FADE_MS / 2));
    this.timers.push(setTimeout(() => this.stopAnimation(), LANGUAGE_FADE_MS));
  }
  destroy() { this.stopAnimation(); this.observer.disconnect(); }
}