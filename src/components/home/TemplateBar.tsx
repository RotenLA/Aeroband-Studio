import { useEffect, useState } from 'react';
import { Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
type Entry<T> = { id: string; name: string; value: T };
/** Offline desktop templates: independent libraries, immutable snapshots, no hardware writes on save. */
export function TemplateBar<T>({ storageKey, label, value, defaults, validate, onLoad }: { storageKey: string; label: string; value: T; defaults: () => T; validate: (v: unknown) => v is T; onLoad: (v: T) => void }) {
  const [entries,setEntries] = useState<Entry<T>[]>([]);
  const [active,setActive] = useState('current');
  const [name,setName] = useState('');
  useEffect(() => { try { const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Entry<unknown>[]; if(Array.isArray(stored)) setEntries(stored.filter((e): e is Entry<T> => typeof e.id === 'string' && typeof e.name === 'string' && validate(e.value))); } catch {} },[storageKey,validate]);
  const persist = (next: Entry<T>[]) => { try { localStorage.setItem(storageKey,JSON.stringify(next)); setEntries(next); return true; } catch { toast.error('模板保存失败，存储空间不足'); return false; } };
  const load = (id: string) => { const item = entries.find(e=>e.id===id); if(id==='current') {setActive(id);return;} const next = id==='default' ? defaults() : item?.value; if(!next) return; onLoad(structuredClone(next)); setActive(id); setName(item?.name ?? ''); };
  const save = () => { const title=name.trim(); if(!title) return; const existing = entries.find(e=>e.name===title); const id=existing?.id ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`; const entry={id,name:title,value:structuredClone(value)}; if(persist([...entries.filter(e=>e.id!==id),entry])) setActive(id); };
  return <div className="template-bar" aria-label={label}>
    <select className="hp-select" aria-label={label} value={active} onChange={e=>load(e.target.value)}><option value="current">{label} · 当前</option><option value="default">标准初始配置</option>{entries.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select>
    <input className="store-input" aria-label={`${label}名称`} value={name} maxLength={32} placeholder="模板名称" onChange={e=>setName(e.target.value)} />
    <Button size="icon" variant="ghost" title="保存当前模板" aria-label={`保存${label}`} disabled={!name.trim()} onClick={save}><Save size={15}/></Button>
    <Button size="icon" variant="ghost" title="删除模板" aria-label={`删除${label}`} disabled={!entries.some(e=>e.id===active)} onClick={()=>{if(persist(entries.filter(e=>e.id!==active))) {setActive('current');setName('');}}}><Trash2 size={15}/></Button>
  </div>;
}
