"use client";

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { ArrowLeftRight, Bell, Bike, Bot, ChartColumn, CircleDollarSign, FileClock, HandCoins, Landmark, Layers, ReceiptText, ScrollText, Settings, Shield, TrendingUp, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { getNavigationSection } from '@/lib/navigation';
import { useAdminAuth } from '@/components/auth/auth-provider';

const icons: Record<string, LucideIcon> = { ArrowLeftRight, Bell, Bike, Bot, ChartColumn, CircleDollarSign, FileClock, HandCoins, Landmark, ReceiptText, ScrollText, Settings, Shield, TrendingUp, Truck, Wallet };

/** Route links styled as segmented tabs, not ARIA tabs controlling local panels. */
export function SectionTabs({ activeQuery }: { activeQuery?: Readonly<Record<string, string>> } = {}) {
  const pathname = usePathname();
  const query = useSearchParams();
  const { can } = useAdminAuth();
  const scroller = useRef<HTMLDivElement>(null);
  const section = getNavigationSection(pathname);
  const items = section?.items.filter(item => !item.permission || can(item.permission)) || [];
  const selected = (item: typeof items[number]) => {
    const [route, search] = item.href.split('?');
    const expected = new URLSearchParams(search);
    if (pathname.startsWith(`${route}/`) && search) return route === '/motos' && expected.get('estado') === 'ALL';
    return (pathname === route || pathname.startsWith(`${route}/`)) && (!search || [...expected.entries()].every(([key, value]) => (activeQuery?.[key] || query.get(key) || (key === 'estado' && pathname === '/motos' ? 'AVAILABLE' : key === 'estado' ? 'PENDING' : '')) === value));
  };
  const activeHref = items.find(selected)?.href;
  useEffect(() => {
    const reveal = () => {
      const container = scroller.current;
      const active = container?.querySelector<HTMLAnchorElement>('[aria-current="page"]');
      if (!container || !active) return;
      const edge = active.getBoundingClientRect().left - container.getBoundingClientRect().left + container.scrollLeft;
      if (edge < container.scrollLeft || edge + active.offsetWidth > container.scrollLeft + container.clientWidth) {
        // Scroll only the strip, never move the page away from its module title.
        container.scrollTo({ left: Math.max(0, edge - (container.clientWidth - active.offsetWidth) / 2), behavior: 'instant' });
      }
    };
    reveal(); window.addEventListener('resize', reveal);
    return () => window.removeEventListener('resize', reveal);
  }, [activeHref, pathname]);
  if (items.length < 2) return null;
  return <nav aria-label={`Opciones de ${section?.label}`} className="module-tabs">
    <div ref={scroller} className="module-tabs__scroll" tabIndex={0} aria-label={`Desplazar accesos de ${section?.label}`}>
      <div className="module-tabs__track">
        {items.map(item => {
          const Icon = icons[item.icon] || Layers;
          return <Link key={item.href} href={item.href} aria-current={selected(item) ? 'page' : undefined} className="module-tabs__link"><Icon aria-hidden="true" size={16} strokeWidth={1.8} /><span>{item.label}</span></Link>;
        })}
      </div>
    </div>
  </nav>;
}
