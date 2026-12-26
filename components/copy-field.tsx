'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      <div className="flex flex-wrap gap-2">
        <Input readOnly value={value} aria-label={label} className="min-w-0 flex-1 basis-48 font-mono" onFocus={event => event.target.select()} />
        <Button type="button" variant="outline" onClick={async () => { await navigator.clipboard.writeText(value); setCopied(true); }}>
          {copied ? <Check /> : <Copy />}{copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
    </div>
  );
}
