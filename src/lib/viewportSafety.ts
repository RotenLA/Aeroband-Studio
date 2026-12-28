/** Page zoom gestures, not ordinary wheel, text editing or application shortcuts. */
export function isZoomKey(e: { ctrlKey: boolean; metaKey: boolean; key: string; code?: string }): boolean {
  return (e.ctrlKey || e.metaKey) && (['+', '=', '-', '_', '0'].includes(e.key) || ['NumpadAdd', 'NumpadSubtract', 'Numpad0'].includes(e.code ?? ''));
}
export function fitPanel(left: number, top: number, width: number, height: number, vw: number, vh: number) {
  const margin = 12;
  return { left: Math.max(margin, Math.min(left, vw - width - margin)), top: Math.max(margin, Math.min(top, vh - height - margin)) };
}