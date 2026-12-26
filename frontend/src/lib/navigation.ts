import type { NavItem } from "@/types";

export type NavigationSection = { id: string; label: string; icon: string; items: NavItem[]; routes: string[] };

// Routes keep their original authorization. Grouping never grants access to a child.
export const NAV_SECTIONS: NavigationSection[] = [
  { id: "home", label: "Inicio", icon: "House", routes: ["/dashboard"], items: [{ label: "Inicio", href: "/dashboard", icon: "House", permission: "dashboard.read" }] },
  { id: "clients", label: "Clientes", icon: "Users", routes: ["/clientes"], items: [{ label: "Clientes", href: "/clientes", icon: "Users", permission: "clients.read" }] },
  { id: "motorcycles", label: "Motos", icon: "Bike", routes: ["/motos", "/proveedores"], items: [
    { label: "Disponibles", href: "/motos?estado=AVAILABLE", icon: "Bike", permission: "motorcycles.read" },
    { label: "Vendidas", href: "/motos?estado=SOLD", icon: "Bike", permission: "motorcycles.read" },
    { label: "Todas las motos", href: "/motos?estado=ALL", icon: "Bike", permission: "motorcycles.read" },
    { label: "Compras y proveedores", href: "/proveedores", icon: "Truck", permission: "suppliers.read" },
  ] },
  { id: "sales", label: "Ventas y cobranzas", icon: "ReceiptText", routes: ["/ventas", "/cuotas-cobranzas", "/historial-pagos"], items: [
    { label: "Ventas", href: "/ventas", icon: "ReceiptText", permission: "sales.read" },
    { label: "Cuotas pendientes", href: "/cuotas-cobranzas?estado=PENDING", icon: "HandCoins", permission: "finance.read" },
    { label: "Cuotas vencidas", href: "/cuotas-cobranzas?estado=OVERDUE", icon: "HandCoins", permission: "finance.read" },
    { label: "Historial de pagos", href: "/historial-pagos", icon: "ReceiptText", permission: "sales.read" },
  ] },
  { id: "finance", label: "Finanzas", icon: "Wallet", routes: ["/caja-bancos", "/ingresos-egresos", "/cuentas-por-pagar", "/cheques", "/cambio-monedas", "/arqueos", "/conciliacion"], items: [
    { label: "Caja y bancos", href: "/caja-bancos", icon: "Landmark", permission: "finance.accounts.read" },
    { label: "Ingresos y gastos", href: "/ingresos-egresos", icon: "ArrowLeftRight", permission: "finance.movements.read" },
    { label: "Deudas de la agencia", href: "/cuentas-por-pagar", icon: "FileClock", permission: "finance.payables.read" },
    { label: "Cheques", href: "/cheques", icon: "ScrollText", permission: "finance.checks.read" },
    { label: "Arqueos", href: "/arqueos", icon: "Wallet", permission: "finance.cash_audits.read" },
    { label: "Cambio de monedas", href: "/cambio-monedas", icon: "CircleDollarSign", permission: "finance.exchanges.read" },
    { label: "Revisar operaciones anteriores", href: "/conciliacion", icon: "ArrowLeftRight", permission: "finance.movements.read" },
  ] },
  { id: "reports", label: "Reportes", icon: "ChartColumn", routes: ["/reportes", "/prediccion-flujo-caja"], items: [
    { label: "Resumen", href: "/reportes", icon: "ChartColumn", permission: "finance.read" },
    { label: "Previsión de dinero", href: "/prediccion-flujo-caja", icon: "TrendingUp", permission: "finance.read" },
  ] },
  { id: "settings", label: "Configuración", icon: "Settings", routes: ["/configuracion", "/usuarios", "/asistente-ia", "/notificaciones"], items: [
    { label: "General", href: "/configuracion", icon: "Settings", permission: "config.read" },
    { label: "Usuarios y permisos", href: "/usuarios", icon: "Shield", permission: "users.read" },
    { label: "Asistente", href: "/asistente-ia", icon: "Bot", permission: "dashboard.read" },
    { label: "Notificaciones", href: "/notificaciones", icon: "Bell", permission: "clients.read" },
  ] },
];

export const ALL_NAV_ITEMS = NAV_SECTIONS.flatMap(g => g.items);
export const NAV_GROUPS = [{ label: "Tu agencia", items: NAV_SECTIONS.map(s => ({ ...s.items[0], label: s.label, icon: s.icon })) }];
export const getNavigationSection = (pathname: string) => NAV_SECTIONS.find(s => s.routes.some(route => pathname === route || pathname.startsWith(`${route}/`)));
export function getNavLabel(pathname: string) { return getNavigationSection(pathname)?.label || "SF MOTOS"; }
export function getRequiredPermission(pathname: string): string | null {
  const item = ALL_NAV_ITEMS.find(item => { const route = item.href.split("?")[0]; return pathname === route || pathname.startsWith(`${route}/`); });
  return item?.permission || null;
}
