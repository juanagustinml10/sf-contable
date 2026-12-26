"use client";

import Link from 'next/link';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { getNavigationSection } from '@/lib/navigation';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { cn } from '@/lib/utils';

export function SectionTabs() {
  const pathname = usePathname();
  const query = useSearchParams();
  const router = useRouter();
  const { can } = useAdminAuth();
  const section = getNavigationSection(pathname);
  const items = section?.items.filter(i => !i.permission || can(i.permission)) || [];
  if (items.length < 2) return null;
  const selected = (item: typeof items[number]) => {
    const [route, search] = item.href.split('?');
    const selectedQuery = new URLSearchParams(search);
    return pathname === route && (!search || [...selectedQuery.entries()].every(([k, v]) => (query.get(k) || (k === 'estado' && pathname === '/motos' ? 'AVAILABLE' : k === 'estado' ? 'PENDING' : '')) === v));
  };
  return <nav aria-label={`Opciones de ${section?.label}`} className="mb-6 max-w-full"><div className="md:hidden"><label htmlFor="section-choice" className="sr-only">Sección de {section?.label}</label><select id="section-choice" className="h-12 w-full rounded-xl border-0 bg-surface-alt px-4 text-sm font-medium" value={items.find(selected)?.href || ''} onChange={e => { if (e.target.value) router.push(e.target.value); }}><option value="" disabled>{section?.label}</option>{items.map(i => <option key={i.href} value={i.href}>{i.label}</option>)}</select></div><div className="section-tabs hidden max-w-full flex-wrap gap-1 rounded-2xl bg-surface-alt p-1.5 md:flex">{items.map(item => {
    const isActive = selected(item);
    return <Link key={item.href} href={item.href} aria-current={isActive ? 'page' : undefined} className={cn('flex min-h-10 items-center rounded-xl px-3 py-2 text-xs font-medium transition-colors sm:text-sm', isActive ? 'bg-white text-ink shadow-sm' : 'text-ink-muted hover:bg-white/70 hover:text-ink')}>{item.label}</Link>;
  })}</div></nav>;
}
