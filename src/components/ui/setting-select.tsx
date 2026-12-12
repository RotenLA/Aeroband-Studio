import { Children, isValidElement, type ReactNode } from 'react';
import { Select, SelectContent, SelectGroup, SelectLabel, SelectItem, SelectTrigger, SelectValue } from './select';
import { cn } from '@/lib/utils';

const EMPTY = '__setting_empty__';
type Option = { value?: string | number; disabled?: boolean; label?: string; children?: ReactNode };
type Props = { value: string | number; onChange: (event: { target: { value: string } }) => void; children: ReactNode; className?: string; disabled?: boolean; 'aria-label'?: string };
/** Use the same portal menu as preset selectors, including native option groups. */
export function SettingSelect({ value, onChange, children, className, disabled, 'aria-label': label }: Props) {
  const items = (nodes: ReactNode): ReactNode => Children.map(nodes, node => {
    if (!isValidElement<Option>(node)) return null;
    if (node.type === 'optgroup') return <SelectGroup><SelectLabel>{node.props.label}</SelectLabel>{items(node.props.children)}</SelectGroup>;
    const v = String(node.props.value ?? '');
    return <SelectItem value={v || EMPTY} disabled={node.props.disabled}>{node.props.children}</SelectItem>;
  });
  return <Select value={String(value) || EMPTY} onValueChange={v => onChange({ target: { value: v === EMPTY ? '' : v } })} disabled={disabled}>
    <SelectTrigger aria-label={label} className={cn('setting-select', className)}><SelectValue /></SelectTrigger>
    <SelectContent data-setting-menu="" className="setting-menu">{items(children)}</SelectContent>
  </Select>;
}