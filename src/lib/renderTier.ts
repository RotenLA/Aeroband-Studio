/** Graphics tier: full effects on capable GPUs, a lighter path on integrated/software rendering. */
export type RenderMode = 'auto' | 'high' | 'lite';
const KEY = 'aeroband.renderMode';
const ORDER: RenderMode[] = ['auto', 'high', 'lite'];
export const MODE_LABEL: Record<RenderMode, string> = { auto: '自动', high: '满血', lite: '性能优先' };

let detected: 'high' | 'lite' | null = null;

/** Static GPU check: software rasterizers, major-performance-caveat contexts and integrated Intel GPUs are lite. */
export function classifyRenderer(renderer: string, caveat: boolean): 'high' | 'lite' {
  if (caveat) return 'lite';
  if (/swiftshader|llvmpipe|software|basic render|microsoft basic/i.test(renderer)) return 'lite';
  if (/intel|uhd|iris/i.test(renderer)) return 'lite';
  return 'high';
}

function probeGpu(): 'high' | 'lite' | 'unknown' {
  try {
    const c = document.createElement('canvas');
    const strict = c.getContext('webgl', { failIfMajorPerformanceCaveat: true }) as WebGLRenderingContext | null;
    if (!strict) return 'lite';
    const ext = strict.getExtension('WEBGL_debug_renderer_info');
    const name = String(ext ? strict.getParameter(ext.UNMASKED_RENDERER_WEBGL) : strict.getParameter(strict.RENDERER));
    strict.getExtension('WEBGL_lose_context')?.loseContext();
    // WebKit masks every Apple GPU as "Apple GPU": decide those by measured frame time instead.
    if (/^apple gpu$/i.test(name.trim()) || !name) return 'unknown';
    return classifyRenderer(name, false);
  } catch { return 'unknown'; }
}

/** Average frame time over ~1.5 s of the live home page; slow frames mean lite. */
function probeFrames(): Promise<'high' | 'lite'> {
  return new Promise(resolve => {
    const times: number[] = []; let last = performance.now();
    const step = (t: number) => {
      times.push(t - last); last = t;
      if (times.length < 90) requestAnimationFrame(step);
      else { const s = times.slice(10).sort((a, b) => a - b); resolve((s[Math.floor(s.length * 0.75)] ?? 0) > 24 ? 'lite' : 'high'); }
    };
    requestAnimationFrame(step);
  });
}

export function readMode(): RenderMode {
  try { const v = localStorage.getItem(KEY); return v === 'high' || v === 'lite' ? v : 'auto'; } catch { return 'auto'; }
}
function apply(mode: RenderMode) {
  const tier = mode === 'auto' ? (detected ?? 'high') : mode;
  document.documentElement.classList.toggle('render-lite', tier === 'lite');
  return tier;
}

/** Run detection once on the client and apply the class; returns the effective tier. */
export async function initRenderTier(): Promise<'high' | 'lite'> {
  if (detected === null) {
    const gpu = probeGpu();
    detected = gpu === 'lite' ? 'lite' : gpu === 'high' ? 'high' : await probeFrames();
  }
  return apply(readMode());
}

/** Hidden switch: auto → high → lite → auto. */
export function cycleMode(): { mode: RenderMode; tier: 'high' | 'lite' } {
  const next = ORDER[(ORDER.indexOf(readMode()) + 1) % ORDER.length] ?? 'auto';
  try { if (next === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, next); } catch { /* ignore */ }
  return { mode: next, tier: apply(next) };
}
