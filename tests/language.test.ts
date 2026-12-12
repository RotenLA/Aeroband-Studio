import { expect, test } from 'bun:test';
import { DEFAULT_LANGUAGE, LANGUAGE_FADE_MS, LANGUAGE_KEY, createTranslator } from '../src/lib/language';
import { preferredName } from '../src/lib/i18n/translate';

test('each application launch starts in Chinese', () => {
  expect(DEFAULT_LANGUAGE).toBe('zh');
});

test('language transition has the requested 0.8 second duration', () => {
  expect(LANGUAGE_FADE_MS).toBe(800);
});
test('language selection has its own storage key, separate from presets', () => {
  expect(LANGUAGE_KEY).toBe('aeroband.language.v1');
});
test('brand exceptions are never translated, even if a dictionary entry exists', () => {
  const translate = createTranslator({'Aeroband':'changed', 'Aeroband Studio':'changed'}, {});
  expect(translate('Aeroband', 'en')).toBe('Aeroband');
  expect(translate('Aeroband Studio', 'en')).toBe('Aeroband Studio');
});
test('quoted user names remain intact and source data is never mutated', () => {
  const dictionary = {'清音':'Clean', '已保存':'Saved'};
  const translate = createTranslator(dictionary, {});
  expect(translate('已保存「清音」', 'en')).toBe('Saved「清音」');
  expect(dictionary).toEqual({'清音':'Clean', '已保存':'Saved'});
});
test('hardware name selection uses both languages without changing stored names', () => {
  const names = {zh:'我的音色',en:'My Tone'};
  expect(preferredName(names, 'en')).toBe('My Tone');
  expect(preferredName(names, 'zh')).toBe('我的音色');
  expect(preferredName({zh:'自定义',en:''}, 'en')).toBe('自定义');
  expect(preferredName(undefined, 'en', 'Reported Name')).toBe('Reported Name');
  expect(names).toEqual({zh:'我的音色',en:'My Tone'});
});