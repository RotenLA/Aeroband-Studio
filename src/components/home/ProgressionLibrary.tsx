import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { useLanguage } from '@/components/LanguageProvider';
import { SettingSelect } from '@/components/ui/setting-select';
import { toast } from 'sonner';
import type { Progression, Song } from '@/lib/songbook';
export function ProgressionLibrary<T extends Progression|Song>({kind,value,onChange,schema}:{kind:'track'|'song';value:T;onChange:(v:T)=>void;schema:z.ZodType<T>}){
 const {t}=useLanguage();const [items,setItems]=useState<T[]>([]),[selected,setSelected]=useState(''),[name,setName]=useState(value.name);const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{try{const rows=JSON.parse(localStorage.getItem(`aeroband-${kind}-library-v1`)??'[]');setItems(z.array(schema).parse(rows));}catch{setItems([]);}},[kind]);
 useEffect(()=>{setName(value.name);},[value.name]);
 const store=(rows:T[])=>{try{localStorage.setItem(`aeroband-${kind}-library-v1`,JSON.stringify(rows));setItems(rows);}catch{toast.error(t('保存失败'));}};
 const save=()=>{const result=schema.safeParse({...value,name});if(!result.success){toast.error(t('名称不能为空'));return;}store([...items.filter(x=>x.name!==result.data.name),result.data]);setSelected(result.data.name);onChange(result.data);};
 return <div className="ct-library" data-language-value="">
 <SettingSelect aria-label={t(kind==='song'?'歌曲选择':'和弦预设')} value={selected} onChange={e=>{setSelected(e.target.value);const row=items.find(x=>x.name===e.target.value);if(row)onChange(structuredClone(row));}}><option value="">{t(kind==='song'?'歌曲选择':'和弦预设')}</option>{items.map(x=><option key={x.name} value={x.name}><span data-language-value="">{x.name}</span></option>)}</SettingSelect>
 <input aria-label={t('名称')} value={name} onChange={e=>setName(e.target.value)} maxLength={80}/>
 <button type="button" onClick={save}>{t('保存')}</button><button type="button" disabled={!selected} onClick={()=>{store(items.filter(x=>x.name!==selected));setSelected('');}}>{t('删除')}</button>
 <button type="button" onClick={()=>input.current?.click()}>{t('导入')}</button><button type="button" onClick={()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({...value,name},null,2)],{type:'application/json'}));a.href=url;a.download=`${name||kind}.json`;a.click();URL.revokeObjectURL(url);}}>{t('导出')}</button>
 <input ref={input} hidden type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{const parsed=schema.parse(JSON.parse(await file.text()));onChange(parsed);store([...items.filter(x=>x.name!==parsed.name),parsed]);setSelected(parsed.name);}catch{toast.error(t('文件格式错误'));}e.target.value='';}}/>
 </div>;
}
