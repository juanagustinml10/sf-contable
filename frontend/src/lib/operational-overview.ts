import { apiFetch } from './api';
import { formatMoney } from './utils';

export type Overview = { finance: any | null; cashFlow: any | null; accounts: any | null; motorcycles: any | null; movements: any[] | null; sales: any[] | null; installments: any[] | null; debts: any[] | null; warnings: string[] };

async function allPages(path: string) {
  const rows: any[] = [];
  for (let page = 1; ; page++) {
    const result = await apiFetch<any>(`${path}${path.includes('?') ? '&' : '?'}limit=50&page=${page}`);
    rows.push(...result.items);
    if (page >= result.totalPages) return rows;
  }
}

/** Presentation only; financial definitions and balances still come from the existing API. */
export async function loadOverview(can: (permission: string) => boolean, period = ''): Promise<Overview> {
  const fullFinance = ['accounts', 'movements', 'payables', 'checks'].every(s => can(`finance.${s}.read`));
  const tasks = [
    { key: 'finance', enabled: fullFinance, load: () => apiFetch(`/finance/summary${period ? `?${period}` : ''}`) },
    { key: 'cashFlow', enabled: can('finance.movements.read'), load: () => apiFetch(`/finance/cash-flow${period ? `?${period}` : ''}`) },
    { key: 'movements', enabled: can('finance.movements.read'), load: async () => (await apiFetch<any>('/finance/movements?limit=5')).items },
    { key: 'motorcycles', enabled: can('motorcycles.read'), load: () => apiFetch('/motorcycles?limit=1&status=ALL') },
    { key: 'accounts', enabled: can('finance.accounts.read'), load: () => apiFetch('/finance/accounts') },
    { key: 'sales', enabled: can('sales.read'), load: () => allPages('/sales?status=CONFIRMED') },
    { key: 'installments', enabled: can('finance.read'), load: () => allPages('/installments?sortBy=dueDate&sortDir=asc') },
    { key: 'debts', enabled: can('finance.payables.read'), load: () => allPages('/finance/payables') },
  ];
  const result: Overview = { finance: null, cashFlow: null, accounts: null, motorcycles: null, movements: null, sales: null, installments: null, debts: null, warnings: [] };
  await Promise.all(tasks.filter(t => t.enabled).map(async task => { try { (result as any)[task.key] = await task.load(); } catch { result.warnings.push('No pudimos actualizar una parte del resumen. Volvé a intentar.'); } }));
  return result;
}

// Integer cents are only used to add already-serialized display values, never to post money.
export function displayTotal(rows: any[], currency: string, field: string) { return rows.filter(r => r.currency === currency).reduce((sum, row) => sum + Math.round(Number(row[field]) * 100), 0) / 100; }

/** An absent account is not a configured account whose balance happens to be zero. */
export function accountAmount(data: any | null, currency: string, kind: 'available' | 'cash' | 'bank' | 'checks' = 'available') {
  if (!data) return 'Información no disponible';
  const types = kind === 'available' ? ['CASH', 'BANK'] : [kind === 'cash' ? 'CASH' : kind === 'bank' ? 'BANK' : 'CHECK_WALLET'];
  if (!data.items.some((a: any) => a.isActive && a.currency === currency && types.includes(a.type))) return 'Sin cuentas configuradas';
  return formatMoney(data.totals[currency][kind], currency, 2);
}
