import type { FretMap } from './protocol/fretMap';
import type { StringPulse } from './protocol/stringEvent';
export const GAME_W = 384, GAME_H = 480, SPECIAL_MS = 5000;
export type Dot = { x: number; y: number; born: number };
export type Bee = Dot & { id: number; column: number; row: number };
export const fretPosition = (fret: number) => 24 + (Math.max(1, Math.min(17, fret)) - 1) / 16 * (GAME_W - 48);
/** Simultaneous new contacts in one snapshot have no ordering: strongest, then highest fret wins. */
export function latestFret(previous: FretMap | null, next: FretMap, held: number) {
  let chosen = held, force = -1;
  next.strings.forEach((frets, s) => frets.forEach((value, f) => {
    if (value > 0 && !previous?.strings[s]?.[f] && (value > force || (value === force && f + 1 > chosen))) { chosen = f + 1; force = value; }
  }));
  return chosen;
}
export class TripleClick {
  private clicks: number[] = [];
  hit(now: number) { this.clicks = [...this.clicks.filter(t => now - t <= 700), now]; if (this.clicks.length < 3) return false; this.clicks = []; return true; }
}
/** Silent, independent simulation: active-game time only, no protocol writes. */
export class PixelGame {
  time = 0; score = 0; lives = 3; wave = 1; status: 'ready' | 'running' | 'paused' | 'over' = 'ready';
  fret = 9; x = GAME_W / 2; target = this.x; bullets: Dot[] = []; shots: Dot[] = []; bees: Bee[] = [];
  specialAt = -SPECIAL_MS; flashUntil = 0; immuneUntil = 0;
  private previous: FretMap | null = null; private pending: number[] = []; private lastPulse = -1; private enemyAt = 0;
  constructor() { this.populate(); }
  private populate() { this.bees = Array.from({ length: 28 }, (_, i) => ({ id: i, column: i % 7, row: Math.floor(i / 7), x: 42 + i % 7 * 48, y: 58 + Math.floor(i / 7) * 34, born: this.time })); }
  start(connected: boolean) { if (connected && this.status !== 'over') this.status = 'running'; }
  pause() { if (this.status === 'running') { this.status = 'paused'; this.pending = []; } }
  map(map: FretMap | null) { if (!map) { this.previous = null; return; } this.fret = latestFret(this.previous, map, this.fret); this.previous = map; this.target = fretPosition(this.fret); }
  input(pulse: StringPulse, connected: boolean) {
    if (pulse.sequence === this.lastPulse) return;
    this.lastPulse = pulse.sequence;
    if (!connected || this.status !== 'running') return;
    if (pulse.kind === 'strum' && pulse.action === 0 && this.cooldown === 0) {
      this.specialAt = this.time; this.flashUntil = this.time + 380; this.pending = [];
      this.bullets = this.bullets.filter(b => this.time - b.born > 100);
      this.score += this.bees.length * 10; this.bees = []; this.shots = [];
    } else if (pulse.kind === 'pluck' && pulse.velocity > 0 && this.time - this.specialAt > 100) this.pending.push(this.time);
  }
  get cooldown() { return Math.max(0, SPECIAL_MS - (this.time - this.specialAt)); }
  step(ms: number) {
    if (this.status !== 'running') return;
    const dt = Math.min(50, Math.max(0, ms)); this.time += dt;
    this.x += (this.target - this.x) * (1 - Math.exp(-dt / 65));
    // Defer attacks briefly so a down-strum with accompanying pluck reports cannot also fire.
    this.pending = this.pending.filter(t => { if (this.time - t < 75) return true; this.bullets.push({ x: this.x, y: 426, born: this.time }); return false; });
    this.bullets.forEach(b => { b.y -= dt * .38; }); this.shots.forEach(b => { b.y += dt * (.12 + this.wave * .01); });
    this.bees.forEach(b => { const age = this.time - b.born; b.x = 42 + b.column * 48 + Math.sin(age / 950) * 18; b.y = 58 + b.row * 34 + age * (.002 + this.wave * .0004); });
    for (const bullet of this.bullets) {
      const hit = this.bees.find(b => Math.abs(b.x - bullet.x) < 14 && Math.abs(b.y - bullet.y) < 12);
      if (hit) { this.bees = this.bees.filter(b => b !== hit); bullet.y = -100; this.score += 10; }
    }
    this.bullets = this.bullets.filter(b => b.y > 0);
    if (this.time - this.enemyAt > Math.max(400, 1100 - this.wave * 70) && this.bees.length) {
      const bee = this.bees[Math.floor(this.time / 997) % this.bees.length]; if (bee) this.shots.push({ x: bee.x, y: bee.y + 12, born: this.time }); this.enemyAt = this.time;
    }
    if (this.time > this.immuneUntil && this.shots.some(b => Math.abs(b.x - this.x) < 11 && Math.abs(b.y - 438) < 13)) {
      this.lives--; this.immuneUntil = this.time + 1300; this.shots = []; if (!this.lives) this.status = 'over';
    }
    if (this.bees.some(b => b.y > 411)) { this.lives = 0; this.status = 'over'; }
    this.shots = this.shots.filter(b => b.y < GAME_H);
    if (!this.bees.length && this.time > this.flashUntil) { this.wave++; this.populate(); }
  }
}
