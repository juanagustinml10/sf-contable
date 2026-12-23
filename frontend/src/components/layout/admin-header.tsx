"use client";

import { usePathname, useRouter } from "next/navigation";
import { Menu, Bell, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getNavLabel } from "@/lib/navigation";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { AdminSidebar } from "./admin-sidebar";
import { useState } from "react";

export function AdminHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout } = useAdminAuth();
  const title = getNavLabel(pathname);
  const [open, setOpen] = useState(false);

  async function handleLogout() {
    await logout();
    router.replace("/acceso");
  }

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between gap-3 border-b border-surface-border bg-white/95 px-4 backdrop-blur sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="lg:hidden shrink-0" aria-label="Abrir menú">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="p-0 w-[86%] max-w-sm">
            <SheetTitle className="sr-only">Menú de navegación</SheetTitle>
            <AdminSidebar onNavigate={() => setOpen(false)} />
          </SheetContent>
        </Sheet>

        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-ink sm:text-lg">{title}</p>
          <p className="hidden text-xs text-ink-muted sm:block">SF MOTOS Intelligence</p>
        </div>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <button
          type="button"
          className="relative inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-gray-50 hover:text-ink"
          aria-label="Notificaciones"
        >
          <Bell className="h-5 w-5" />
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-brand" />
        </button>

        <div className="hidden h-8 w-px bg-surface-border sm:block" />

        <div className="hidden text-right sm:block">
          <p className="text-sm font-medium leading-4 text-ink">{user?.name ?? "Administrador"}</p>
          <p className="text-[11px] text-ink-muted">{user?.role.name ?? ""}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-ink-muted hover:bg-gray-50 hover:text-ink"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
        >
          <LogOut className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}
