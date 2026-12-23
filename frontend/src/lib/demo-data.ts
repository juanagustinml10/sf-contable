import type { DemoDeadline, DemoInstallment, DemoMovement } from "@/types";

// DATOS DE DEMOSTRACIÓN (Etapa 1)
// Estos valores son ilustrativos para la interfaz inicial.
// En Etapa 2+ se reemplazarán por datos reales desde el backend.

export const DEMO_STATS = {
  monthlyIncome: {
    label: "Ingresos del mes",
    value: 18450000,
    change: "+12,5%",
    trend: "up" as const,
    note: "vs. mes anterior",
  },
  netProfit: {
    label: "Ganancia neta",
    value: 4280000,
    change: "+8,2%",
    trend: "up" as const,
    note: "estimada del período",
  },
  pendingCollection: {
    label: "Pendiente de cobro",
    value: 6750000,
    change: "32 clientes",
    trend: "neutral" as const,
    note: "cartera activa",
  },
  overdueInstallments: {
    label: "Cuotas vencidas",
    value: 850000,
    change: "8 cuotas",
    trend: "down" as const,
    note: "requieren seguimiento",
  },
};

export const DEMO_CASH_FLOW = [
  { month: "Jul", ingresos: 11200000, egresos: 8600000 },
  { month: "Ago", ingresos: 12800000, egresos: 9400000 },
  { month: "Sep", ingresos: 11900000, egresos: 9800000 },
  { month: "Oct", ingresos: 14500000, egresos: 10200000 },
  { month: "Nov", ingresos: 16300000, egresos: 12100000 },
  { month: "Dic", ingresos: 18450000, egresos: 14170000 },
];

export const DEMO_BALANCES = [
  { name: "Caja principal (ARS)", amount: 2350000, currency: "ARS" as const },
  { name: "Banco Nación (ARS)", amount: 8920000, currency: "ARS" as const },
  { name: "Banco Galicia (ARS)", amount: 3150000, currency: "ARS" as const },
  { name: "Caja dólares (USD)", amount: 4200, currency: "USD" as const },
];

export const DEMO_UPCOMING_INSTALLMENTS: DemoInstallment[] = [
  { id: "c1", client: "Martín Gómez", motorcycle: "Honda Wave 110", dueDate: "2026-12-23", amount: 85000, status: "due_soon" },
  { id: "c2", client: "Lucía Fernández", motorcycle: "Yamaha FZ 150", dueDate: "2026-12-24", amount: 120000, status: "pending" },
  { id: "c3", client: "Carlos Pérez", motorcycle: "Corven Energy 110", dueDate: "2026-12-26", amount: 75000, status: "pending" },
  { id: "c4", client: "Ana Rodríguez", motorcycle: "Gilera Smash 110", dueDate: "2026-12-20", amount: 68000, status: "overdue" },
  { id: "c5", client: "Jorge López", motorcycle: "Motomel Skua 150", dueDate: "2026-12-28", amount: 110000, status: "pending" },
];

export const DEMO_DEADLINES: DemoDeadline[] = [
  { id: "v1", description: "Proveedor Honda - factura #1842", dueDate: "2026-12-24", amount: 3200000, type: "provider" },
  { id: "v2", description: "Alquiler local", dueDate: "2026-12-28", amount: 650000, type: "service" },
  { id: "v3", description: "Servicios e impuestos", dueDate: "2026-12-30", amount: 185000, type: "tax" },
  { id: "v4", description: "Proveedor Yamaha - repuestos", dueDate: "2027-01-05", amount: 940000, type: "provider" },
];

export const DEMO_RECENT_MOVEMENTS: DemoMovement[] = [
  { id: "m1", date: "2026-12-22", description: "Cobro cuota #3 - Martín Gómez", category: "Cobranza", type: "income", amount: 85000, account: "Caja principal" },
  { id: "m2", date: "2026-12-22", description: "Venta contado - Zanella ZB 110", category: "Venta", type: "income", amount: 1450000, account: "Banco Nación" },
  { id: "m3", date: "2026-12-21", description: "Pago proveedor Corven", category: "Proveedor", type: "expense", amount: 2100000, account: "Banco Nación" },
  { id: "m4", date: "2026-12-21", description: "Gastos de limpieza y mantenimiento", category: "Gasto operativo", type: "expense", amount: 45000, account: "Caja principal" },
  { id: "m5", date: "2026-12-20", description: "Anticipo venta - Gilera VC 150", category: "Venta", type: "income", amount: 500000, account: "Caja principal" },
];

export const DEMO_MOTORCYCLE_SUMMARY = {
  available: 24,
  soldThisMonth: 11,
  reserved: 3,
  totalInventoryValue: 42800000,
};

export const DEMO_FORECAST = [
  { week: "Sem 1", proyectado: 5200000, esperado: 4800000 },
  { week: "Sem 2", proyectado: 4100000, esperado: 4300000 },
  { week: "Sem 3", proyectado: 3900000, esperado: 3600000 },
  { week: "Sem 4", proyectado: 6100000, esperado: 5400000 },
];
