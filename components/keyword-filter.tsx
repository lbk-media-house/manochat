'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';

export function KeywordFilter({ options, selected }: {
  options: {id:string; term:string}[];
  selected?:string;
}) {
  const items = [{label:'Todas as palavras', value:''}, ...options.map(o=>({label:o.term,value:o.id}))];
  return <Select key={selected ?? ''} items={items} name="keyword" defaultValue={selected ?? ''}>
    <SelectTrigger aria-label="Palavra-chave" className="max-w-full">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      {items.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
    </SelectContent>
  </Select>;
}
