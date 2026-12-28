import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/components/LanguageProvider';
import { GAME_H, GAME_W, PixelGame } from '@/lib/pixelGame';
import type { FretMap } from '@/lib/protocol/fretMap';
import type { StringPulse } from '@/lib/protocol/stringEvent';
const SHIP = ['000010000','000111000','000121000','001121100','011121110','111121111','110121011','000101000'];
const BEE = ['010000010','001111100','011212110','112111211','011111110','001010100','010000010'];
function sprite(c: CanvasRenderingContext2D, rows: string[], x: number, y: number, scale = 2) {
  rows.forEach((row, j) => [...row].forEach((p, i) => { if (p === '0') return; c.fillStyle = p === '2' ? '#447652' : '#efbd62'; c.fillRect(Math.round(x + (i - row.length / 2) * scale), Math.round(y + (j - rows.length / 2) * scale), scale, scale); }));
}
function draw(c: CanvasRenderingContext2D, g: PixelGame) {
  c.fillStyle = '#030c08'; c.fillRect(0, 0, GAME_W, GAME_H);
  c.fillStyle = '#143023'; for (let x = 3; x < GAME_W; x += 6) for (let y = 3; y < GAME_H; y += 6) c.fillRect(x, y, 1, 1);
  c.fillStyle = '#476640'; for (let i = 0; i < 38; i++) c.fillRect((i * 79 + 17) % GAME_W, (i * 131 + g.time * .008) % GAME_H, 1, 1);
  g.bees.forEach(b => sprite(c, BEE, b.x, b.y));
  c.fillStyle = '#ffd17a'; g.bullets.forEach(b => c.fillRect(Math.round(b.x) - 1, Math.round(b.y), 3, 9));
  c.fillStyle = '#779656'; g.shots.forEach(b => c.fillRect(Math.round(b.x) - 1, Math.round(b.y), 3, 6));
  if (g.time > g.immuneUntil || Math.floor(g.time / 100) % 2 === 0) sprite(c, SHIP, g.x, 438, 3);
  if (g.time < g.flashUntil) { const y = 430 - (380 - (g.flashUntil - g.time)) * 1.1; c.fillStyle = '#ffa82a'; c.fillRect(8, y, GAME_W - 16, 4); c.fillStyle = '#ffe1a1'; c.fillRect(8, y + 1, GAME_W - 16, 1); }
}
export function PixelGameWindow({ connected, fretMap, pulse, onClose, closing }: { connected: boolean; fretMap: FretMap | null; pulse: StringPulse | null; onClose: () => void; closing: boolean }) {
  const { t } = useLanguage();
  const game = useRef(new PixelGame()); const canvas = useRef<HTMLCanvasElement>(null);
  const [frame, setFrame] = useState(0);
  useEffect(() => { if (!connected) { game.current.pause(); game.current.map(null); setFrame(n => n + 1); } }, [connected]);
  useEffect(() => { if (connected) game.current.map(fretMap); }, [connected, fretMap]);
  const seen = useRef(pulse?.sequence);
  useEffect(() => { if (pulse && pulse.sequence !== seen.current) { seen.current = pulse.sequence; game.current.input(pulse, connected && !closing); } }, [pulse, connected, closing]);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    let id = 0, previous = 0, ui = 0;
    const tick = (now: number) => { const g = game.current; if (!closing) g.step(previous ? now - previous : 0); previous = now; const c = canvas.current?.getContext('2d'); if (c) draw(c, g); if (now - ui > 80) { ui = now; setFrame(n => n + 1); } id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    const hide = () => { if (document.hidden) { game.current.pause(); setFrame(n => n + 1); } };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('visibilitychange', hide); document.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(id); document.removeEventListener('visibilitychange', hide); document.removeEventListener('keydown', key); };
  }, [closing]);
  const g = game.current;
  const action = () => { if (!connected) return; if (g.status === 'running') g.pause(); else { if (g.status === 'over') { game.current = new PixelGame(); game.current.map(fretMap); } game.current.start(connected); } setFrame(frame + 1); };
  return createPortal(<section data-language-value="" className={`fx-window hp-dims pixel-window${closing ? ' closing' : ''}`} role="dialog" aria-label={t('像素小蜜蜂')} aria-modal="true" data-status={g.status} data-fret={g.fret} data-bullets={g.bullets.length} data-special={g.specialAt}>
    <i className="pixel-screw tl" /><i className="pixel-screw tr" /><i className="pixel-screw bl" /><i className="pixel-screw br" />
    <header className="pixel-header"><span>AEROBAND</span><Button variant="ghost" aria-label={t('关闭游戏')} onClick={onClose}>×</Button></header>
    <div className="pixel-screen">
      <div className="pixel-hud"><span>{t('得分')} {String(g.score).padStart(6, '0')}</span><span>{t('波次')} {g.wave}</span><span aria-label={`${t('生命')} ${g.lives}`}>{'▲'.repeat(g.lives)}</span></div>
      <div className="pixel-field"><canvas ref={canvas} width={GAME_W} height={GAME_H} aria-label={t('像素战场')} />
        {(!connected || g.status !== 'running') && <div className="pixel-overlay"><b>{t(!connected ? '请先连接吉他串口' : g.status === 'over' ? '游戏结束' : g.status === 'paused' ? '已暂停' : '像素小蜜蜂')}</b><span>{t(!connected ? '连接后即可开始游戏' : '单指在指板滑动控制移动')}</span></div>}
      </div>
      <div className="pixel-special"><span>{t('大招')}</span><div>{Array.from({ length: 7 }, (_, i) => <i key={i} className={i < Math.ceil((1 - g.cooldown / 5000) * 7) ? 'ready' : ''} />)}</div><b role="status">{g.cooldown ? `${(g.cooldown / 1000).toFixed(1)}s` : t('就绪')}</b></div>
    </div>
    <footer className="pixel-footer"><p>{t('单指滑动 · 拨弦发射 · 下扫大招')}<small>{t('1品左 · 9品中 · 17品右 · 冷却5秒')}</small></p><Button variant="outline" disabled={!connected || closing} onClick={action}>{t(g.status === 'running' ? '暂停游戏' : g.status === 'paused' ? '继续游戏' : g.status === 'over' ? '再来一局' : '开始游戏')}</Button></footer>
  </section>, document.body);
}
