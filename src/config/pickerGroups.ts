import { EFFECT_PAGES, TILE1_ALGO_PAGES } from './effects';

/** Toolbar picker groups. Each group lists UI chain categories; firmware IDs are untouched. */
export type PickerGroup = { id: string; name: string; categories: number[] };
export type PickerOption = { pageId: string; category: number; label: string };

const OTHER_CATEGORIES = [3, 4, 5, 6, 7, 9, 10];
export const PICKER_GROUPS: PickerGroup[] = [
  { id: 'stomps', name: 'Stomps', categories: [8] },
  { id: 'amps', name: 'AMPs', categories: [1] },
  { id: 'cabinets', name: 'Cabinets', categories: [2] },
  { id: 'others', name: 'Others', categories: OTHER_CATEGORIES },
];

const label = (pageId: string) => (EFFECT_PAGES.find(p => p.id === pageId)?.title ?? pageId).replace(/\s*\(Chain\)$/, '');

/** Sub-picker entries of a group; Others is sorted A–Z, model groups keep their declared order. */
export function groupOptions(group: PickerGroup): PickerOption[] {
  const opts = group.categories.flatMap(category => (TILE1_ALGO_PAGES[category] ?? []).map(pageId => ({ pageId, category, label: label(pageId) })));
  return group.id === 'others' ? opts.sort((a, b) => a.label.localeCompare(b.label)) : opts;
}

export const groupOfCategory = (category: number) => PICKER_GROUPS.find(g => g.categories.includes(category));
