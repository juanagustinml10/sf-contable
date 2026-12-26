"use client";

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Ellipsis } from 'lucide-react';
import { NAV_SECTIONS, getNavigationSection } from '@/lib/navigation';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { AdminSidebar, navigationIcons } from './admin-sidebar';
import { cn } from '@/lib/utils';

export function MobileNavigation() {
  const { can } = useAdminAuth();
  const active = getNavigationSection(usePathname())?.id;
  const [open, setOpen] = useState(false);
  return <><nav aria-label="Navegación móvil" className="mobile-navigation fixed inset-x-0 bottom-0 z-40 flex items-stretch justify-around border-t border-surface-border bg-white px-1 lg:hidden">{NAV_SECTIONS.slice(0, 4).map(s => {
    const destination = s.items.find(i => !i.permission || can(i.permission)); if (!destination) return null;
    const Icon = navigationIcons[s.icon as keyof typeof navigationIcons];
    return <Link key={s.id} href={destination.href} aria-current={active === s.id ? 'page' : undefined} className={cn('flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', active === s.id ? 'text-brand' : 'text-ink-muted')}><Icon className="h-5 w-5" /><span>{s.id === 'sales' ? 'Ventas' : s.label}</span></Link>;
  })}<button onClick={() => setOpen(true)} className={cn('flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-medium', ['finance', 'settings', 'reports'].includes(active || '') ? 'text-brand' : 'text-ink-muted')} aria-label="Más secciones"><Ellipsis className="h-5 w-5" />Más</button></nav><Sheet open={open} onOpenChange={setOpen}><SheetContent side="left" className="w-[88%] max-w-xs p-0"><SheetTitle className="sr-only">Más secciones</SheetTitle><AdminSidebar onNavigate={() => setOpen(false)} /></SheetContent></Sheet></>;
}
