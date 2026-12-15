import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';

export function StatCard({
  label, value, hint, Icon, accent
}: {
  label: string;
  value: string | number;
  hint?: string;
  Icon?: LucideIcon;
  accent?: 'default' | 'success' | 'danger' | 'warning';
}) {
  const accentClass = {
    default: 'text-muted-foreground',
    success: 'text-accent-foreground',
    danger: 'text-destructive',
    warning: 'text-primary'
  }[accent ?? 'default'];
  return (
    <Card className="gap-0 p-4 lg:p-5 last:col-span-2 lg:last:col-span-1">
      <div className="flex flex-wrap items-center justify-between gap-y-3">
        <div className="text-muted-foreground text-xs uppercase tracking-wide">{label}</div>
        {Icon && <Icon className={`hidden sm:block size-4 ${accentClass}`} />}
      </div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="text-muted-foreground mt-1 text-xs">{hint}</div>}
    </Card>
  );
}
