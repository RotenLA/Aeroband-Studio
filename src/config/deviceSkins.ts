// One visual spec per model. The same spec renders the slot miniature and the
// full-size editor, so both are always the same device at different scales.

export type Body = 'head' | 'cab412' | 'cab212' | 'pedal' | 'pedal-wide';
export type Panel = 'gold' | 'copper' | 'silver' | 'diamond' | 'slate';
export type Grill = 'black' | 'basket' | 'diamond' | 'silver';

export type Skin = {
  body: Body;
  /** enclosure paint (pedals) */
  color?: string;
  /** printed text colour */
  silk: string;
  panel?: Panel;
  grill?: Grill;
  logo: string;
  logoStyle: 'script' | 'block' | 'badge' | 'plate';
  model?: string;
  /** design width × height in px (real-world proportions) */
  w: number;
  h: number;
  knob: number;
  piping?: string;
};

const head = (s: Partial<Skin> & Pick<Skin, 'panel' | 'grill' | 'logo' | 'logoStyle' | 'silk'>): Skin => ({ body: 'head', w: 980, h: 380, knob: 84, ...s });
const cab4 = (s: Partial<Skin> & Pick<Skin, 'grill' | 'logo' | 'logoStyle'>): Skin => ({ body: 'cab412', w: 560, h: 560, knob: 44, silk: '#e9e4d4', ...s });
const cab2 = (s: Partial<Skin> & Pick<Skin, 'grill' | 'logo' | 'logoStyle'>): Skin => ({ body: 'cab212', w: 760, h: 500, knob: 44, silk: '#e9e4d4', ...s });
const pedal = (color: string, logo: string, s: Partial<Skin> = {}): Skin => ({ body: 'pedal', w: 320, h: 500, knob: 66, silk: '#f3efe2', logoStyle: 'block', color, logo, ...s });
const wide = (color: string, logo: string, s: Partial<Skin> = {}): Skin => ({ body: 'pedal-wide', w: 560, h: 480, knob: 64, silk: '#1c1c1c', logoStyle: 'block', color, logo, ...s });

export const SKINS: Record<string, Skin> = {
  marshall_jcm800: head({ panel: 'gold', grill: 'black', logo: 'Brit', logoStyle: 'script', model: '800 Lead', silk: '#1a1408' }),
  vox_ac30: head({ panel: 'copper', grill: 'diamond', logo: 'CLASS A', logoStyle: 'badge', model: '30 Top Boost', silk: '#1b0f07', piping: '#d9c9a3' }),
  fender_twin_reverb: head({ panel: 'silver', grill: 'silver', logo: 'US Clean', logoStyle: 'script', model: '65 Twin', silk: '#15171a' }),
  mesa_boogie: head({ panel: 'diamond', grill: 'black', logo: 'CALI', logoStyle: 'plate', model: 'Dual Recto', silk: '#101010' }),
  diezel_ch4: head({ panel: 'slate', grill: 'black', logo: 'GERMAN', logoStyle: 'block', model: 'Lead 4', silk: '#dfe5ec' }),

  mesa412: cab4({ grill: 'black', logo: 'CALI', logoStyle: 'plate' }),
  marshall412: cab4({ grill: 'basket', logo: 'Brit', logoStyle: 'script', piping: '#cdbf96' }),
  diezel412: cab4({ grill: 'black', logo: 'GERMAN', logoStyle: 'block' }),
  vox212: cab2({ grill: 'diamond', logo: 'CLASS A', logoStyle: 'badge', piping: '#d9c9a3' }),
  marshall212: cab2({ grill: 'basket', logo: 'Brit', logoStyle: 'script', piping: '#cdbf96' }),
  fender_twin_rev_212: cab2({ grill: 'silver', logo: 'US Clean', logoStyle: 'script' }),

  ts808: pedal('#2f8a4c', 'GREEN DRIVE', { model: 'OVERDRIVE' }),
  mxr_dis_plus: pedal('#e8c534', 'DISTORTION+', { silk: '#151515', model: 'YELLOW' }),
  vintage_proco_rat: pedal('#1d1d1e', 'RODENT', { model: 'BLACK' }),
  delay: pedal('#2c5fae', 'DELAY', { model: 'ANALOG ECHO' }),
  chorus: pedal('#79c4d8', 'CHORUS', { silk: '#10242b' }),
  tremolo: pedal('#1f5c4e', 'TREMOLO'),
  autopan: pedal('#d9772b', 'AUTO PAN', { silk: '#1a0d04' }),
  compressor: pedal('#cf5a22', 'COMPRESSOR', { model: 'DYNA' }),
  reverb_t1: wide('#c9ccd0', 'REVERB', { model: 'HALL · PLATE · ROOM', w: 720, h: 440 }),
  reverb_t0: wide('#c9ccd0', 'REVERB', { model: 'HALL · PLATE · ROOM', w: 720, h: 440 }),
  eq_t1: wide('#2a2b2e', 'PARAMETRIC EQ', { silk: '#e9e6dc', knob: 56, w: 940 }),
  eq_t0: wide('#2a2b2e', 'PARAMETRIC EQ', { silk: '#e9e6dc', knob: 56, w: 940 }),
  comp_t0: wide('#cf5a22', 'MULTIBAND COMP', { silk: '#1a0d04', knob: 52, w: 900, h: 520 }),
};

export function getSkin(id: string): Skin {
  return SKINS[id] ?? pedal('#5a5f66', id.toUpperCase());
}
