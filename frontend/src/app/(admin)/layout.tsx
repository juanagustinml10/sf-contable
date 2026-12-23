import { AdminSidebar } from "@/components/layout/admin-sidebar";
import { AdminHeader } from "@/components/layout/admin-header";
import { AdminGuard, AdminPermissionGuard } from "@/components/auth/route-guards";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminGuard>
      <AdminPermissionGuard>
        <div className="min-h-screen bg-[#F7F8FA]">
          {/* Sidebar escritorio */}
          <div className="hidden lg:fixed lg:inset-y-0 lg:z-30 lg:flex lg:w-[280px] lg:flex-col lg:border-r lg:border-surface-border lg:bg-white">
            <AdminSidebar />
          </div>

          {/* Contenido */}
          <div className="lg:pl-[280px]">
            <AdminHeader />
            <main className="page-container">{children}</main>
          </div>
        </div>
      </AdminPermissionGuard>
    </AdminGuard>
  );
}
