import { useLanguage } from '@/components/LanguageProvider';
import { ACCIDENTALS, CHORD_ATTRS, LETTERS, type Chord } from '@/lib/chords';
import { naturalAcc, type MusicKey, type Notation } from '@/lib/musicKey';
import { cn } from '@/lib/utils';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Root / accidental / attribute rows for a degree chord; chord notation lists the key's letters from its tonic. */
export function DegreePicker({ draft, musicKey, notation, onChange }: { draft: Chord; musicKey: MusicKey; notation: Notation; onChange: (c: Chord) => void }) {
  const { t } = useLanguage();
  const letterOf = (degree: number) => (musicKey.letter + degree) % 7;
  const natural = naturalAcc(musicKey, letterOf(draft.letter));
  const shownAcc = notation === 'chord' ? natural + draft.acc : draft.acc;
  return <>
    <h3 className="hp-section-title">{t('根音')}</h3>
    <div className="chord-grid g7">{ROMAN.map((r, i) => <button type="button" key={r} className={cn('chord-opt', draft.letter === i && 'on')} onClick={() => onChange({ ...draft, letter: i })}>{notation === 'chord' ? LETTERS[letterOf(i)] : r}</button>)}</div>
    <h3 className="hp-section-title">{t('升降号')}</h3>
    <div className="chord-grid g5">{ACCIDENTALS.map(a => <button type="button" key={a.id} className={cn('chord-opt', shownAcc === a.id && 'on')} aria-label={a.text || t('还原')} onClick={() => { const acc = notation === 'chord' ? a.id - natural : a.id; if (acc >= -2 && acc <= 2) onChange({ ...draft, acc }); }}>{a.label}</button>)}</div>
    <h3 className="hp-section-title">{t('属性')}</h3>
    <div className="chord-grid g5">{CHORD_ATTRS.map((a, i) => <button type="button" key={a} className={cn('chord-opt', draft.attr === i && 'on')} onClick={() => onChange({ ...draft, attr: i })}>{a}</button>)}</div>
  </>;
}
