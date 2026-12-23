"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Bike,
  ReceiptText,
  HandCoins,
  Truck,
  ArrowLeftRight,
  FileClock,
  Landmark,
  ScrollText,
  CircleDollarSign,
  TrendingUp,
  ChartColumn,
  Bot,
  Bell,
  Shield,
  Settings,
  LogOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV_GROUPS } from "@/lib/navigation";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { Brand } from "./brand";

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
  Bike,
  ReceiptText,
  HandCoins,
  Truck,
  ArrowLeftRight,
  FileClock,
  Landmark,
  ScrollText,
  CircleDollarSign,
  TrendingUp,
  ChartColumn,
  Bot,
  Bell,
  Shield,
  Settings,
};

type AdminSidebarProps = {
  onNavigate?: () => void;
  className?: string;
};

export function AdminSidebar({ onNavigate, className }: AdminSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, can, logout } = useAdminAuth();

  async function handleLogout() {
    await logout();
    onNavigate?.();
    router.replace("/acceso");
  }

  return (
    <aside className={cn("flex h-full w-full flex-col bg-white", className)}>
      <div className="flex h-16 items-center border-b border-surface-border px-5">
        <Brand />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4">
        <div className="space-y-5">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => !item.permission || can(item.permission));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label}>
                <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-subtle">
                  {group.label}
                </p>
                <ul className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = ICONS[item.icon] ?? LayoutDashboard;
                    const active = pathname === item.href;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={onNavigate}
                          className={cn(
                            "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
                            active
                              ? "bg-brand-soft text-brand font-medium"
                              : "text-ink-muted hover:bg-gray-50 hover:text-ink"
                          )}
                        >
                          <Icon className={cn("h-4 w-4 shrink-0", active ? "text-brand" : "text-ink-subtle")} />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </nav>

      <div className="border-t border-surface-border p-3">
        {user && (
          <div className="mb-2 rounded-lg bg-surface-alt px-3 py-2.5">
            <p className="truncate text-sm font-medium text-ink">{user.name}</p>
            <p className="truncate text-xs text-ink-muted">{user.role.name}</p>
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink-muted transition-colors hover:bg-gray-50 hover:text-ink"
        >
          <LogOut className="h-4 w-4 text-ink-subtle" />
          <span>Cerrar sesión</span>
        </button>
        <p className="px-3 pt-3 text-[11px] text-ink-subtle">Etapa 3 · Clientes y proveedores</p>
      </div>
    </aside>
  );
}
