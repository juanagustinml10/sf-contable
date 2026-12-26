"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bell, Menu, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getNavLabel } from "@/lib/navigation";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { Sheet, SheetContent, SheetTrigger, SheetTitle } from "@/components/ui/sheet";
import { AdminSidebar } from "./admin-sidebar";
import { Brand } from "./brand";

export function AdminHeader() {
  const { user, can, logout } = useAdminAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  return <header className="flex h-16 items-center justify-between gap-3 border-b border-surface-border/60 bg-white px-4 sm:px-7">
    <div className="flex min-w-0 items-center gap-2"><Sheet open={open} onOpenChange={setOpen}><SheetTrigger asChild><Button variant="ghost" size="icon" className="shrink-0 lg:hidden" aria-label="Abrir menú"><Menu className="h-5 w-5" /></Button></SheetTrigger><SheetContent side="left" className="w-[88%] max-w-xs p-0"><SheetTitle className="sr-only">Menú de navegación</SheetTitle><AdminSidebar onNavigate={() => setOpen(false)} /></SheetContent></Sheet><div className="lg:hidden"><Brand compact showTagline={false} /></div><span className="hidden text-sm text-ink-muted lg:block">SF MOTOS <span className="mx-2 text-gray-300">/</span> {getNavLabel(pathname)}</span></div>
    <div className="flex items-center gap-1 sm:gap-3">{can('clients.read') && <Link href="/notificaciones" aria-label="Notificaciones" className="flex h-11 w-11 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-alt"><Bell className="h-[18px] w-[18px]" /></Link>}<span className="hidden max-w-40 truncate text-sm text-ink-muted sm:block">{user?.name}</span><Button variant="ghost" size="icon" aria-label="Cerrar sesión" onClick={async () => { await logout(); router.replace('/acceso'); }}><LogOut className="h-[18px] w-[18px]" /></Button></div>
  </header>;
}
