import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { ChevronLeft, ChevronRight, FileDown, FileUp, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { useLanguage } from '@/components/LanguageProvider';
type Entry<T> = { id: string; name: string; value: T };
const DEFAULT_ID = 'default';
const newId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;
function download(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}
const safe = (s: string) => s.replace(/[\\/:*?"<>|]/g, '_');
/** Offline templates with the same controls as the effects preset bar: prev/next, select, save dialog, delete, import, export current/all. */
export function TemplateBar<T>({ storageKey, label, value, defaults, validate, onLoad }: { storageKey: string; label: string; value: T; defaults: () => T; validate: (v: unknown) => v is T; onLoad: (v: T) => void }) {
  const { t } = useLanguage();
  const [entries, setEntries] = useState<Entry<T>[]>([]);
  const [active, setActive] = useState('');
  const [name, setName] = useState('');
  const [saveOpen, setSaveOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { try { const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Entry<unknown>[]; if (Array.isArray(stored)) setEntries(stored.filter((e): e is Entry<T> => typeof e.id === 'string' && typeof e.name === 'string' && validate(e.value))); } catch { /* empty library */ } }, [storageKey, validate]);
  const persist = (next: Entry<T>[]) => { try { localStorage.setItem(storageKey, JSON.stringify(next)); setEntries(next); return true; } catch { toast.error('模板保存失败，存储空间不足'); return false; } };
  const options = [{ id: DEFAULT_ID, name: '标准初始配置' }, ...entries];
  const select = (id: string) => { const next = id === DEFAULT_ID ? defaults() : entries.find(e => e.id === id)?.value; if (!next) return; onLoad(structuredClone(next)); setActive(id); };
  const step = (d: number) => { const i = options.findIndex(o => o.id === active); const o = options[(i + d + options.length) % options.length]; if (o) select(o.id); };
  const save = () => {
    const title = name.trim(); if (!title) return;
    const id = entries.find(e => e.name === title)?.id ?? newId();
    if (persist([...entries.filter(e => e.id !== id), { id, name: title, value: structuredClone(value) }])) { setActive(id); setSaveOpen(false); toast.success(`已保存「${title}」`); }
  };
  const current = entries.find(e => e.id === active);
  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    try {
      const data: unknown = JSON.parse(await file.text());
      const list = (Array.isArray(data) ? data : [data]) as { name?: unknown; value?: unknown }[];
      const incoming = list.filter(it => typeof it?.name === 'string' && it.name.trim() && validate(it.value)) as { name: string; value: T }[];
      if (!incoming.length || incoming.length !== list.length) { toast.error('文件格式不正确，未导入'); return; }
      const map = new Map(entries.map(x => [x.name, x]));
      incoming.forEach(it => map.set(it.name.trim(), { id: map.get(it.name.trim())?.id ?? newId(), name: it.name.trim(), value: it.value }));
      const next = [...map.values()];
      if (!persist(next)) return;
      const first = incoming.length === 1 ? next.find(x => x.name === incoming[0]?.name.trim()) : undefined;
      if (first) select(first.id);
      toast.success(`已导入 ${incoming.length} 个${label}`);
    } catch { toast.error('读取文件失败'); }
  };
  return <div className="studio-presets template-bar" aria-label={label}>
    <Button variant="ghost" size="icon" aria-label={`上一个${label}`} title={`上一个${label}`} onClick={() => step(-1)}><ChevronLeft /></Button>
    <Select value={active} onValueChange={select}><SelectTrigger aria-label={label} className="preset-select"><SelectValue placeholder={`选择${label}`} /></SelectTrigger><SelectContent>{options.map((o, i) => <SelectItem key={o.id} value={o.id}><span data-language-value="">{String(i + 1).padStart(2, '0')} {o.id === DEFAULT_ID ? t(o.name) : o.name}</span></SelectItem>)}</SelectContent></Select>
    <Button variant="ghost" size="icon" aria-label={`下一个${label}`} title={`下一个${label}`} onClick={() => step(1)}><ChevronRight /></Button>
    <Dialog open={saveOpen} onOpenChange={o => { setSaveOpen(o); if (o) setName(current?.name ?? ''); }}><DialogTrigger asChild><Button variant="ghost" size="sm" title={`保存${label}`} aria-label={`保存${label}`}><Save /><span className="preset-action-label">保存</span></Button></DialogTrigger><DialogContent><DialogHeader><DialogTitle>保存{label}</DialogTitle></DialogHeader><Input aria-label={`${label}名称`} value={name} maxLength={32} onChange={e => setName(e.target.value)} placeholder={`${label}名称`} onKeyDown={e => { if (e.key === 'Enter') save(); }} /><Button disabled={!name.trim()} onClick={save}><Save />保存</Button></DialogContent></Dialog>
    <Button variant="ghost" size="sm" disabled={!current} title={`删除${label}`} aria-label={`删除${label}`} onClick={() => { if (persist(entries.filter(e => e.id !== active))) setActive(''); }}><Trash2 /><span className="preset-action-label">删除</span></Button>
    <Button variant="ghost" size="sm" title={`导入${label}`} aria-label={`导入${label}`} onClick={() => fileRef.current?.click()}><FileUp /><span className="preset-action-label">导入</span></Button>
    <Button variant="ghost" size="sm" disabled={!current} title={`导出当前${label}`} aria-label={`导出当前${label}`} onClick={() => { if (current) download(`${safe(label)}-${safe(current.name)}.json`, { name: current.name, value: current.value }); }}><FileDown /><span className="preset-action-label">导出当前</span></Button>
    <Button variant="ghost" size="sm" disabled={!entries.length} title={`导出全部${label}`} aria-label={`导出全部${label}`} onClick={() => download(`${safe(label)}-全部.json`, entries.map(e => ({ name: e.name, value: e.value })))}><FileDown /><span className="preset-action-label">导出全部</span></Button>
    <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={e => { void importFile(e); }} />
  </div>;
}
