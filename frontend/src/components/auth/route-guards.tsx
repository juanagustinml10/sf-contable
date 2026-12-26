"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAdminAuth, useClientAuth } from "./auth-provider";
import { ALL_NAV_ITEMS, getRequiredPermission } from "@/lib/navigation";

export function LoadingScreen() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA]">
      <div className="flex flex-col items-center gap-3 text-sm text-ink-muted">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-gray-300 border-t-brand" />
        <span>Verificando sesión…</span>
      </div>
    </div>
  );
}

export function AdminGuard({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/acceso");
    }
  }, [loading, user, router]);

  if (loading || !user) return <LoadingScreen />;
  return <>{children}</>;
}

export function AdminPermissionGuard({ children }: { children: React.ReactNode }) {
  const { can } = useAdminAuth();
  const pathname = usePathname();
  const router = useRouter();
  const required = getRequiredPermission(pathname);
  const fallback = ALL_NAV_ITEMS.find(item => !item.permission || can(item.permission))?.href;

  useEffect(() => {
    if (required && !can(required)) {
      if (fallback && fallback.split('?')[0] !== pathname) router.replace(fallback);
    }
  }, [can, required, router, fallback, pathname]);

  if (required && !can(required)) return fallback ? <LoadingScreen /> : <div className="p-6 text-sm text-ink-muted">Tu usuario no tiene acceso a estas herramientas. Pedile al administrador que revise tus permisos.</div>;
  return <>{children}</>;
}

export function ClientGuard({ children }: { children: React.ReactNode }) {
  const { client, loading } = useClientAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !client) {
      router.replace("/acceso?modo=cliente");
    }
  }, [loading, client, router]);

  if (loading || !client) return <LoadingScreen />;
  return <>{children}</>;
}
