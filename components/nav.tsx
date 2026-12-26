'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { ChartLine, LayoutDashboard, KeyRound, Activity, Settings, Plus, LogOut, ShieldBan, Menu, MessagesSquare, X, SunMoon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const items = [
  { href: '/', label: 'Visão geral', Icon: LayoutDashboard },
  { href: '/metrics', label: 'Métricas', Icon: ChartLine },
  { href: '/keywords', label: 'Palavras-chave', Icon: KeyRound },
  { href: '/events', label: 'Eventos', Icon: Activity },
  { href: '/inbox', label: 'Conversas', Icon: MessagesSquare },
  { href: '/moderation', label: 'Moderação', Icon: ShieldBan },
  { href: '/settings', label: 'Configurações', Icon: Settings }
];

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  return (
    <nav className="bg-card border-border border-b">
      <div className="mx-auto flex flex-wrap gap-3 py-4 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="contents">
          <Link href="/" className="no-underline">
            <span className="text-2xl font-semibold tracking-tight">Mano<span className="text-brand-ink">Chat</span></span>
          </Link>
          <div id="menu" className={cn('order-last w-full flex-wrap items-center gap-1 xl:flex xl:order-none xl:w-auto',open ? 'flex':'hidden')}>
            {items.map(({ href, label, Icon }) => {
              const active = href === '/' ? path === '/' : path.startsWith(href);
              return (
                <Link
                  key={href} onClick={()=>setOpen(false)} aria-current={active ? 'page' : undefined}
                  href={href}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm no-underline transition-colors',
                    active
                      ? 'bg-secondary text-secondary-foreground'
                      : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                  )}
                >
                  <Icon className="size-4" />
                  {label}
                </Link>
              );
            })}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button nativeButton={false} render={<Link href="/keywords/new" />} size="sm" className="hidden md:inline-flex" title="Nova palavra"><Plus /> <span className="xl:sr-only">Nova palavra</span></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Alternar tema" onClick={()=> {
            const dark = document.documentElement.classList.toggle('dark');
            document.cookie = 'theme='+(dark ? 'dark':'light')+'; Path=/; Max-Age=31536000; SameSite=Lax';
          }}><SunMoon/></Button>
          <Button className="xl:hidden" variant="outline" size="icon-sm" aria-label="Menu" aria-controls="menu" aria-expanded={open} onClick={()=>setOpen(!open)}>{open ? <X/>:<Menu/>}</Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Sair" className="text-muted-foreground"
            onClick={() => signOut({ callbackUrl: '/login' })}
          >
            <LogOut /><span className="hidden sm:inline xl:hidden">Sair</span>
          </Button>
        </div>
      </div>
    </nav>
  );
}
