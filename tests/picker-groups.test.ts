import { test, expect } from 'bun:test';
import { PICKER_GROUPS, groupOptions } from '../src/config/pickerGroups';

test('toolbar groups and counts: Stomps 3, AMPs 5, Cabinets 6, Others 7', () => {
  expect(PICKER_GROUPS.map(g => [g.name, groupOptions(g).length])).toEqual([['Stomps',3],['AMPs',5],['Cabinets',6],['Others',7]]);
});
test('Others is sorted by name', () => {
  const others = PICKER_GROUPS.find(g => g.id === 'others');
  const labels = others ? groupOptions(others).map(o => o.label) : [];
  expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
  expect(labels[0]).toBe('AutoPan');
});
