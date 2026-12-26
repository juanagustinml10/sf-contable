"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { loadOverview, displayTotal, accountAmount, type Overview } from '@/lib/operational-overview';
import { periodDates } from '@/lib/dashboard-period';
import { formatMoney as formatValue } from '@/lib/utils';
import { currencyLabel } from '@/lib/display-labels';
import { StatusMessage } from '@/components/shared/status-message';
import { IncomeExpenseChart } from '@/components/dashboard/income-expense-chart';
const formatMoney = (value: number, currency: string) => formatValue(value, currency, 2);

export default function ReportesPage() {
  const { can } = useAdminAuth();
  const [dates, setDates] = useState(() => periodDates('month'));
  const [period, setPeriod] = useState(() => new URLSearchParams({ dateFrom: dates.from, dateTo: dates.to }).toString());
  const [data, setData] = useState<Overview | null>(null), [loading, setLoading] = useState(false);
  useEffect(() => { let active = true; setLoading(true); setData(null); loadOverview(can, period).then(r => { if (active) { setData(r); setLoading(false); } }); return () => { active = false; }; }, [can, period]);
  const links = [
    ['Clientes', '/clientes', 'clients.read'], ['Motos', '/motos', 'motorcycles.read'], ['Ventas', '/ventas', 'sales.read'],
    ['Cuotas y cobranzas', '/cuotas-cobranzas', 'finance.read'], ['Caja y bancos', '/caja-bancos', 'finance.accounts.read'], ['Deudas de la agencia', '/cuentas-por-pagar', 'finance.payables.read'],
  ];
  return <div className="space-y-6"><div><h1>Reportes</h1><p className="mt-2 text-sm text-ink-muted">Indicadores reales, sin mezclar pesos y dólares. El flujo responde al período; los saldos muestran la situación actual.</p></div>
    <form className="grid gap-3 rounded-2xl bg-surface-alt p-4 sm:grid-cols-3 sm:items-end" onSubmit={e => { e.preventDefault(); setPeriod(new URLSearchParams({ dateFrom: dates.from, dateTo: dates.to }).toString()); }}><label className="min-w-0 space-y-1 text-sm">Desde<Input aria-label="Desde" type="date" required value={dates.from} onChange={e => setDates(d => ({ ...d, from: e.target.value }))} /></label><label className="min-w-0 space-y-1 text-sm">Hasta<Input aria-label="Hasta" type="date" min={dates.from} required value={dates.to} onChange={e => setDates(d => ({ ...d, to: e.target.value }))} /></label><Button disabled={loading}>Ver resumen</Button></form>
    {data?.warnings.length ? <StatusMessage type="error" message={data.warnings[0]} /> : null}
    <div className="grid min-w-0 gap-5 xl:grid-cols-2">{['ARS', 'USD'].map(currency => <section key={currency} className="min-w-0 rounded-2xl border border-surface-border/60 p-4 sm:p-5"><h2 className="mb-4 text-lg font-semibold">{currencyLabel(currency)} · {currency}</h2><dl className="grid gap-3 sm:grid-cols-2">{[
      ['Ingresos registrados', data?.cashFlow ? formatMoney(data.cashFlow.period.income[currency], currency) : 'Sin información'],
      ['Gastos registrados', data?.cashFlow ? formatMoney(data.cashFlow.period.expense[currency], currency) : 'Sin información'],
      ['Dinero disponible ahora', accountAmount(data?.accounts, currency)],
      ['Clientes que deben · saldo actual', data?.sales ? formatMoney(displayTotal(data.sales, currency, 'balance'), currency) : 'Sin información'],
      ['Deudas de la agencia · saldo actual', data?.debts ? formatMoney(displayTotal(data.debts.filter(p => p.balance > 0 && !['PAID', 'CANCELED'].includes(p.status)), currency, 'balance'), currency) : 'Sin información'],
      ['Ganancia neta', 'No disponible'],
    ].map(([label, value]) => <div key={label} className="min-w-0 rounded-xl bg-surface-alt p-3"><dt className="text-xs text-ink-muted">{label}</dt><dd className="mt-2 break-words text-base font-semibold">{loading ? '…' : value}</dd></div>)}</dl><h3 className="mt-6 text-sm font-semibold">Comparación de ingresos y gastos {currency}</h3><p className="my-2 text-xs text-ink-muted">Últimos seis meses hasta el cierre seleccionado. Cobros y pagos comerciales netos de reversiones. ■ Ingresos · ▪ Egresos</p>{data?.cashFlow ? <IncomeExpenseChart currency={currency} data={data.cashFlow.months.map((m: any) => ({ month: m.month.slice(2), ingresos: m.income[currency], egresos: m.expense[currency] }))} /> : <p className="py-8 text-sm text-ink-muted">Sin información autorizada para el gráfico.</p>}{data?.finance && <p className="text-xs text-ink-muted">Comisiones de cambio (separadas del flujo comercial): {formatMoney(data.finance.exchangeCommissions[currency], currency)}.</p>}</section>)}</div>
    <section><h2 className="mb-3 text-base font-semibold">Consultar el detalle</h2><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{links.filter(([, , permission]) => can(permission)).map(([title, href]) => <Link className="flex min-h-14 items-center rounded-xl bg-surface-alt p-3 text-sm font-medium text-brand" key={href} href={href}>{title} →</Link>)}</div></section>
    <section className="space-y-3 rounded-2xl bg-surface-alt p-4"><h2 className="text-base font-semibold">Herramientas planificadas</h2><p className="text-xs text-ink-muted">Todavía no disponibles. No se generan predicciones ni archivos ficticios.</p><div className="flex flex-wrap gap-3">{[['Predicción de flujo de caja', '/prediccion-flujo-caja', 'finance.read'], ['Asistente IA', '/asistente-ia', 'dashboard.read'], ['Notificaciones automáticas', '/notificaciones', 'clients.read']].filter(([, , permission]) => can(permission)).map(([label, href]) => <Link className="inline-flex min-h-11 items-center text-sm text-brand" key={href} href={href}>{label} →</Link>)}<Button variant="outline" disabled>Exportar PDF · Próximamente</Button><Button variant="outline" disabled>Exportar Excel · Próximamente</Button></div></section>
  </div>;
}
