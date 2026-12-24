import type { NavGroup } from "@/types";

export const NAV_GROUPS: NavGroup[] = [
  {
    label: "Principal",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: "LayoutDashboard", permission: "dashboard.read" },
    ],
  },
  {
    label: "Gestión comercial",
    items: [
      { label: "Clientes", href: "/clientes", icon: "Users", permission: "clients.read" },
      { label: "Motos", href: "/motos", icon: "Bike", permission: "motorcycles.read" },
      { label: "Ventas", href: "/ventas", icon: "ReceiptText", permission: "sales.read" },
      { label: "Cuotas y cobranzas", href: "/cuotas-cobranzas", icon: "HandCoins", permission: "finance.read" },
      { label: "Proveedores", href: "/proveedores", icon: "Truck", permission: "suppliers.read" },
    ],
  },
  {
    label: "Gestión financiera",
    items: [
      { label: "Ingresos y egresos", href: "/ingresos-egresos", icon: "ArrowLeftRight", permission: "finance.movements.read" },
      { label: "Cuentas por pagar", href: "/cuentas-por-pagar", icon: "FileClock", permission: "finance.payables.read" },
      { label: "Caja y bancos", href: "/caja-bancos", icon: "Landmark", permission: "finance.accounts.read" },
      { label: "Cheques", href: "/cheques", icon: "ScrollText", permission: "finance.checks.read" },
      { label: "Conciliación", href: "/conciliacion", icon: "ArrowLeftRight", permission: "finance.movements.read" },
      { label: "Cambio de monedas", href: "/cambio-monedas", icon: "CircleDollarSign", permission: "finance.read" },
    ],
  },
  {
    label: "Inteligencia empresarial",
    items: [
      { label: "Predicción de flujo de caja", href: "/prediccion-flujo-caja", icon: "TrendingUp", permission: "finance.read" },
      { label: "Reportes", href: "/reportes", icon: "ChartColumn", permission: "finance.read" },
      { label: "Asistente IA", href: "/asistente-ia", icon: "Bot", permission: "dashboard.read" },
      { label: "Notificaciones", href: "/notificaciones", icon: "Bell", permission: "clients.read" },
    ],
  },
  {
    label: "Administración",
    items: [
      { label: "Usuarios", href: "/usuarios", icon: "Shield", permission: "users.read" },
      { label: "Configuración", href: "/configuracion", icon: "Settings", permission: "config.read" },
    ],
  },
];

export const ALL_NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function getNavLabel(pathname: string): string {
  const found = ALL_NAV_ITEMS.find((item) => item.href === pathname);
  return found?.label ?? "SF MOTOS Intelligence";
}

export function getRequiredPermission(pathname: string): string | null {
  const found = ALL_NAV_ITEMS.find((item) => item.href === pathname);
  return found?.permission ?? null;
}
