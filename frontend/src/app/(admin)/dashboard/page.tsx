import Link from "next/link";
import {
  Wallet,
  TrendingUp,
  HandCoins,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  CalendarClock,
  Building2,
  Bike,
  Plus,
  UserPlus,
  ReceiptText,
  Landmark,
  ChevronDown,
  Info,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/dashboard/stat-card";
import { IncomeExpenseChart } from "@/components/dashboard/income-expense-chart";
import { ForecastChart } from "@/components/dashboard/forecast-chart";
import { formatARS, formatUSD, formatDate } from "@/lib/utils";
import {
  DEMO_STATS,
  DEMO_CASH_FLOW,
  DEMO_BALANCES,
  DEMO_UPCOMING_INSTALLMENTS,
  DEMO_DEADLINES,
  DEMO_RECENT_MOVEMENTS,
  DEMO_MOTORCYCLE_SUMMARY,
  DEMO_FORECAST,
} from "@/lib/demo-data";

export default function DashboardPage() {
  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">SF MOTOS</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Intelligence
            <span className="text-ink-muted"> · Gestión empresarial</span>
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            Resumen general de la agencia.{" "}
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 text-amber-700">
              <Info className="h-3.5 w-3.5" />
              Datos de demostración
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-sm text-ink-muted sr-only" htmlFor="periodo">Período</label>
          <div className="relative">
            <select
              id="periodo"
              defaultValue="mes-actual"
              className="h-10 appearance-none rounded-lg border border-surface-border bg-white pl-3 pr-9 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              <option value="hoy">Hoy</option>
              <option value="semana">Esta semana</option>
              <option value="mes-actual">Diciembre 2026</option>
              <option value="mes-anterior">Noviembre 2026</option>
              <option value="anio">Año 2026</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          </div>
        </div>
      </div>

      {/* KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={DEMO_STATS.monthlyIncome.label}
          value={formatARS(DEMO_STATS.monthlyIncome.value)}
          change={DEMO_STATS.monthlyIncome.change}
          detail={DEMO_STATS.monthlyIncome.note}
          trend={DEMO_STATS.monthlyIncome.trend}
          icon={<Wallet className="h-5 w-5" />}
        />
        <StatCard
          label={DEMO_STATS.netProfit.label}
          value={formatARS(DEMO_STATS.netProfit.value)}
          change={DEMO_STATS.netProfit.change}
          detail={DEMO_STATS.netProfit.note}
          trend={DEMO_STATS.netProfit.trend}
          icon={<TrendingUp className="h-5 w-5" />}
        />
        <StatCard
          label={DEMO_STATS.pendingCollection.label}
          value={formatARS(DEMO_STATS.pendingCollection.value)}
          change={DEMO_STATS.pendingCollection.change}
          detail={DEMO_STATS.pendingCollection.note}
          trend={DEMO_STATS.pendingCollection.trend}
          icon={<HandCoins className="h-5 w-5" />}
        />
        <StatCard
          label={DEMO_STATS.overdueInstallments.label}
          value={formatARS(DEMO_STATS.overdueInstallments.value)}
          change={DEMO_STATS.overdueInstallments.change}
          detail={DEMO_STATS.overdueInstallments.note}
          trend={DEMO_STATS.overdueInstallments.trend}
          icon={<AlertTriangle className="h-5 w-5" />}
          accent="danger"
        />
      </section>

      {/* Acciones rápidas */}
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-ink">Acciones rápidas</h2>
          <span className="text-xs text-ink-subtle">Accesos frecuentes</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <QuickAction href="/clientes" icon={<UserPlus className="h-4 w-4" />} label="Registrar cliente" />
          <QuickAction href="/ventas" icon={<ReceiptText className="h-4 w-4" />} label="Registrar venta" />
          <QuickAction href="/ingresos-egresos" icon={<ArrowUpRight className="h-4 w-4" />} label="Registrar ingreso" />
          <QuickAction href="/ingresos-egresos" icon={<ArrowDownRight className="h-4 w-4" />} label="Registrar gasto" />
          <QuickAction href="/cuotas-cobranzas" icon={<HandCoins className="h-4 w-4" />} label="Registrar cobro" />
        </div>
      </section>

      {/* Gráfico + Caja */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle>Ingresos y egresos</CardTitle>
              <CardDescription className="mt-1">Comparativo de los últimos 6 meses (demostración).</CardDescription>
            </div>
            <div className="hidden items-center gap-4 text-xs text-ink-muted sm:flex">
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-gray-800" />Ingresos</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-gray-300" />Egresos</span>
            </div>
          </CardHeader>
          <CardContent>
            <IncomeExpenseChart data={DEMO_CASH_FLOW} />
            <div className="mt-4 flex items-center gap-4 text-xs text-ink-muted sm:hidden">
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-gray-800" />Ingresos</span>
              <span className="inline-flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-sm bg-gray-300" />Egresos</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Landmark className="h-4 w-4 text-ink-muted" />
              Disponibilidad
            </CardTitle>
            <CardDescription className="mt-1">Caja y bancos (demostración).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {DEMO_BALANCES.map((account) => (
              <div key={account.name} className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm text-ink">{account.name}</p>
                  <p className="text-xs text-ink-subtle">{account.currency}</p>
                </div>
                <p className="shrink-0 text-sm font-semibold text-ink">
                  {account.currency === "USD" ? formatUSD(account.amount) : formatARS(account.amount)}
                </p>
              </div>
            ))}
            <div className="border-t border-surface-border pt-4">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium text-ink">Total estimado (ARS)</span>
                <span className="font-semibold text-ink">{formatARS(14420000)}</span>
              </div>
              <p className="mt-1 text-xs text-ink-subtle">Conversión USD/ARS pendiente de configuración.</p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Cuotas + Vencimientos */}
      <section className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-ink-muted" />
                Próximas cuotas por cobrar
              </CardTitle>
              <CardDescription className="mt-1">Seguimiento de cobranzas (demostración).</CardDescription>
            </div>
            <Link href="/cuotas-cobranzas" className="text-sm font-medium text-brand hover:text-brand-dark shrink-0">
              Ver módulo
            </Link>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {DEMO_UPCOMING_INSTALLMENTS.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-surface-border p-3 sm:items-center">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{item.client}</p>
                    <p className="truncate text-xs text-ink-muted">{item.motorcycle} · Vence {formatDate(item.dueDate)}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm font-semibold text-ink">{formatARS(item.amount)}</p>
                    <InstallmentBadge status={item.status} />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-ink-muted" />
                Próximos vencimientos de la agencia
              </CardTitle>
              <CardDescription className="mt-1">Compromisos y pagos previstos (demostración).</CardDescription>
            </div>
            <Link href="/cuentas-por-pagar" className="text-sm font-medium text-brand hover:text-brand-dark shrink-0">
              Ver módulo
            </Link>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {DEMO_DEADLINES.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg border border-surface-border p-3 sm:items-center">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{item.description}</p>
                    <p className="text-xs text-ink-muted">Vence {formatDate(item.dueDate)}</p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-ink">{formatARS(item.amount)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Movimientos + Motos */}
      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle>Últimos movimientos financieros</CardTitle>
              <CardDescription className="mt-1">Ingresos y egresos recientes (demostración).</CardDescription>
            </div>
            <Link href="/ingresos-egresos" className="text-sm font-medium text-brand hover:text-brand-dark shrink-0">
              Ver todos
            </Link>
          </CardHeader>
          <CardContent>
            {/* Mobile: cards */}
            <div className="space-y-3 md:hidden">
              {DEMO_RECENT_MOVEMENTS.map((mov) => (
                <div key={mov.id} className="flex items-start justify-between gap-3 rounded-lg border border-surface-border p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-ink leading-snug">{mov.description}</p>
                    <p className="mt-1 text-xs text-ink-muted">{formatDate(mov.date)} · {mov.account}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className={`text-sm font-semibold ${mov.type === "income" ? "text-green-700" : "text-ink"}`}>
                      {mov.type === "income" ? "+" : "-"}{formatARS(mov.amount)}
                    </p>
                    <p className="text-xs text-ink-subtle">{mov.category}</p>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop: table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                    <th className="pb-3 pr-4 font-medium">Fecha</th>
                    <th className="pb-3 pr-4 font-medium">Detalle</th>
                    <th className="pb-3 pr-4 font-medium">Cuenta</th>
                    <th className="pb-3 pr-4 font-medium text-right">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {DEMO_RECENT_MOVEMENTS.map((mov) => (
                    <tr key={mov.id} className="border-b border-surface-border last:border-0">
                      <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{formatDate(mov.date)}</td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-ink">{mov.description}</p>
                        <p className="text-xs text-ink-subtle">{mov.category}</p>
                      </td>
                      <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{mov.account}</td>
                      <td className={`py-3 text-right font-semibold whitespace-nowrap ${mov.type === "income" ? "text-green-700" : "text-ink"}`}>
                        {mov.type === "income" ? "+" : "-"}{formatARS(mov.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bike className="h-4 w-4 text-ink-muted" />
              Motos
            </CardTitle>
            <CardDescription className="mt-1">Estado general del inventario (demostración).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg bg-surface-alt p-4">
                <p className="text-xs text-ink-muted">Disponibles</p>
                <p className="mt-1 text-2xl font-semibold text-ink">{DEMO_MOTORCYCLE_SUMMARY.available}</p>
              </div>
              <div className="rounded-lg bg-surface-alt p-4">
                <p className="text-xs text-ink-muted">Vendidas (mes)</p>
                <p className="mt-1 text-2xl font-semibold text-ink">{DEMO_MOTORCYCLE_SUMMARY.soldThisMonth}</p>
              </div>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Reservadas</span>
                <span className="font-medium text-ink">{DEMO_MOTORCYCLE_SUMMARY.reserved}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-ink-muted">Capital en inventario</span>
                <span className="font-medium text-ink">{formatARS(DEMO_MOTORCYCLE_SUMMARY.totalInventoryValue)}</span>
              </div>
            </div>
            <div className="rounded-lg border border-surface-border px-3 py-3 text-xs leading-5 text-ink-muted">
              El capital invertido en motos se calcula con el precio de compra cargado. Se distingue de la ganancia y del capital disponible.
            </div>
            <Link href="/motos" className="inline-flex items-center gap-2 text-sm font-medium text-brand hover:text-brand-dark">
              Ir al catálogo interno
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </CardContent>
        </Card>
      </section>

      {/* Predicción */}
      <section>
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-ink-muted" />
                Predicción de flujo de caja
              </CardTitle>
              <CardDescription className="mt-1">
                Vista preliminar basada en cobranzas, compromisos y tendencia (demostración). La proyección real se calculará en etapas posteriores.
              </CardDescription>
            </div>
            <Link href="/prediccion-flujo-caja" className="text-sm font-medium text-brand hover:text-brand-dark shrink-0">
              Abrir módulo
            </Link>
          </CardHeader>
          <CardContent>
            <div className="mb-4 flex flex-wrap items-center gap-4 text-xs text-ink-muted">
              <span className="inline-flex items-center gap-2"><span className="h-2 w-4 rounded-sm bg-gray-900" />Proyectado</span>
              <span className="inline-flex items-center gap-2"><span className="h-2 w-4 rounded-sm bg-brand" />Esperado</span>
            </div>
            <ForecastChart data={DEMO_FORECAST} />
          </CardContent>
        </Card>
      </section>
    </div>
  );
}

function QuickAction({ href, icon, label }: { href: string; icon: React.ReactNode; label: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-xl border border-surface-border bg-white px-4 py-3 text-sm font-medium text-ink shadow-card transition-colors hover:border-gray-300 hover:bg-gray-50"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-ink">
        {icon}
      </span>
      <span className="leading-tight">{label}</span>
    </Link>
  );
}

function InstallmentBadge({ status }: { status: "pending" | "overdue" | "due_soon" }) {
  if (status === "overdue") return <Badge variant="danger">Vencida</Badge>;
  if (status === "due_soon") return <Badge variant="warning">Próxima</Badge>;
  return <Badge variant="outline">Pendiente</Badge>;
}
