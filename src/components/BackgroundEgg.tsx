import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';

type Bg = { src: string; dim: number };

function load(key: string): Bg | null {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as Bg : null; } catch { return null; }
}

/** Downscale so the picture fits browser storage and stays fast to paint. */
function shrink(file: File): Promise<string> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1920 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = fail;
    img.src = URL.createObjectURL(file);
  });
}

/** Hidden extra: ten quick clicks on empty stage space open the wallpaper card.
 *  Home and effects keep separate pictures under their own storage keys. */
export function useBackgroundEgg(key = 'xmos.userBg.v1', stageClass = 'modulation-stage') {
  const [bg, setBg] = useState<Bg | null>(null);
  const [open, setOpen] = useState(false);
  const taps = useRef<number[]>([]);
  useEffect(() => { setBg(load(key)); }, [key]);
  const save = (v: Bg | null) => {
    setBg(v);
    try { v ? localStorage.setItem(key, JSON.stringify(v)) : localStorage.removeItem(key); } catch { /* storage full */ }
  };
  const onShellClick = (e: React.MouseEvent) => {
    const t = e.target as HTMLElement;
    if (!t.classList.contains(stageClass)) return;
    const now = Date.now();
    taps.current = [...taps.current.filter(x => now - x < 2500), now];
    if (taps.current.length >= 10) { taps.current = []; setOpen(true); }
  };
  const style = bg ? { ['--user-bg' as string]: `linear-gradient(rgba(0,0,0,${bg.dim / 100}),rgba(0,0,0,${bg.dim / 100})),url(${bg.src})` } : undefined;
  return { bg, open, setOpen, save, onShellClick, style };
}

export function BackgroundCard({ bg, save, onClose }: { bg: Bg | null; save: (v: Bg | null) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [dim, setDim] = useState(bg?.dim ?? 50);
  const pick = async (f?: File) => { if (f) save({ src: await shrink(f), dim }); };
  return <div className="float-card bg-card" role="dialog" aria-label="自定义背景" onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <div className="float-card-head"><span>自定义背景</span><button className="float-close" aria-label="关闭背景" onClick={onClose}>×</button></div>
    <input ref={input} type="file" accept="image/*" hidden onChange={e => void pick(e.target.files?.[0])}/>
    <Button size="sm" onClick={() => input.current?.click()}>选择图片</Button>
    <label className="store-field"><span>暗度 {dim}%</span>
      <input type="range" min={0} max={90} value={dim} onChange={e => { const d = +e.target.value; setDim(d); if (bg) save({ ...bg, dim: d }); }}/></label>
    <Button size="sm" variant="outline" disabled={!bg} onClick={() => save(null)}>恢复默认背景</Button>
  </div>;
}
