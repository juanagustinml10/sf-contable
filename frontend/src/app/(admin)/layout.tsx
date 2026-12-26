import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { AdminHeader } from "@/components/layout/admin-header";
import { AdminGuard, AdminPermissionGuard } from "@/components/auth/route-guards";
import { Suspense } from 'react';
import { MobileNavigation } from '@/components/layout/mobile-navigation';
import { SectionTabs } from '@/components/layout/section-tabs';

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminGuard>
      <AdminPermissionGuard>
        <div className="admin-shell min-h-screen bg-white">
          {/* Sidebar escritorio */}
          <div className="hidden lg:fixed lg:inset-y-0 lg:z-30 lg:flex lg:w-[232px] lg:flex-col lg:border-r lg:border-surface-border/60 lg:bg-white">
            <AdminSidebar />
          </div>

          {/* Contenido */}
          <div className="min-w-0 lg:pl-[232px]">
            <AdminHeader />
            <main className="page-container"><Suspense fallback={<p role="status" className="text-sm text-ink-muted">Cargando…</p>}><SectionTabs />{children}</Suspense></main>
            <MobileNavigation />
          </div>
        </div>
      </AdminPermissionGuard>
    </AdminGuard>
  );
}
