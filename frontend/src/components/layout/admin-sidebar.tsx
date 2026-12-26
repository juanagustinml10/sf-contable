"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { House, Users, Bike, ReceiptText, Wallet, ChartColumn, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_SECTIONS, getNavigationSection } from "@/lib/navigation";
import { roleLabel } from "@/lib/display-labels";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { Brand } from "./brand";

export const navigationIcons = { House, Users, Bike, ReceiptText, Wallet, ChartColumn, Settings };

export function AdminSidebar({ onNavigate, className }: { onNavigate?: () => void; className?: string }) {
  const pathname = usePathname();
  const { user, can } = useAdminAuth();
  const active = getNavigationSection(pathname)?.id;
  return <aside className={cn("flex h-full w-full flex-col bg-white", className)}>
    <div className="flex h-24 items-center px-6"><Brand /></div>
    <nav aria-label="Navegación principal" className="flex-1 space-y-1 overflow-y-auto px-3 py-5">
      {NAV_SECTIONS.map(section => {
        const destination = section.items.find(i => !i.permission || can(i.permission));
        if (!destination) return null;
        const Icon = navigationIcons[section.icon as keyof typeof navigationIcons];
        return <Link key={section.id} href={destination.href} onClick={onNavigate} aria-current={active === section.id ? "page" : undefined} className={cn("flex min-h-12 items-center gap-3 rounded-xl px-4 text-sm transition-colors", active === section.id ? "bg-brand-soft font-semibold text-brand" : "text-ink-muted hover:bg-surface-alt hover:text-ink")}><Icon className="h-[18px] w-[18px] shrink-0" /><span>{section.label}</span></Link>;
      })}
    </nav>
    <div className="px-5 py-6"><p className="truncate text-sm font-medium">{user?.name}</p><p className="truncate text-xs text-ink-muted">{roleLabel(user?.role.name)}</p></div>
  </aside>;
}
