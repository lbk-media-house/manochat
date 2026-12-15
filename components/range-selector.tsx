import { RANGE_KEYS, RangeKey } from '@/lib/range';
import { cn } from '@/lib/utils';

export function RangeSelector({ active, basePath = '/', extraParams = {} }: { active: RangeKey; basePath?: string; extraParams?: Record<string, string | undefined> }) {
  return (
    <div className="flex items-center gap-1 text-sm">
      {RANGE_KEYS.map(k => {
        const params = new URLSearchParams();
        Object.entries(extraParams).forEach(([key, val]) => { if (val) params.set(key, val); });
        if (k !== '24h') params.set('range', k);
        const href = params.toString() ? `${basePath}?${params}` : basePath;
        return (
          <a
            key={k}
            href={href}
            className={cn(
              'rounded-lg px-3 py-1.5 no-underline transition-colors',
              active === k
                ? 'bg-secondary text-secondary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            )}
          >{k}</a>
        );
      })}
    </div>
  );
}
