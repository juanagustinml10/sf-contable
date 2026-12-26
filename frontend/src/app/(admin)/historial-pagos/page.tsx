"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/shared/pagination';
import { StatusMessage } from '@/components/shared/status-message';

const methodLabels: Record<string, string> = { CASH: 'Efectivo', BANK_TRANSFER: 'Transferencia', CHECK: 'Cheque' };
const statusLabels: Record<string, string> = { CONFIRMED: 'Cobrado', PENDING_COLLECTION: 'Pendiente de acreditación', VOIDED: 'Anulado' };

export default function PaymentHistoryPage() {
  const [search, setSearch] = useState(''), [query, setQuery] = useState('');
  const [page, setPage] = useState(1), [pages, setPages] = useState(1), [total, setTotal] = useState(0);
  const [rows, setRows] = useState<any[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const sales = await apiFetch<any>(`/sales?${new URLSearchParams({ q: query, page: String(page), limit: '10' })}`);
      const details = await Promise.all(sales.items.map((s: any) => apiFetch<any>(`/sales/${s.id}`)));
      setRows(details.flatMap(d => d.payments.map((p: any) => ({ ...p, client: d.client, sale: d.sale })))); setPages(sales.totalPages); setTotal(sales.total);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, [page, query]);
  useEffect(() => { void load(); }, [load]);
  return <div className="space-y-6"><div><h1>Historial de pagos</h1><p className="mt-2 text-sm text-ink-muted">Buscá un cliente para consultar sus cobros y comprobantes.</p></div><form className="flex flex-col gap-2 sm:flex-row" onSubmit={e => { e.preventDefault(); setPage(1); setQuery(search.trim()); }}><Input aria-label="Buscar cliente o venta" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nombre, DNI o venta" /><Button>Buscar</Button></form>{error && <StatusMessage type="error" message={error} />}{loading ? <p className="text-sm text-ink-muted">Buscando pagos…</p> : <div className="space-y-3">{rows.map(p => <div key={p.id} className="flex flex-col gap-3 rounded-2xl bg-surface-alt p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-semibold">{p.client.firstName} {p.client.lastName}</p><p className="mt-1 text-sm">{formatMoney(p.amount, p.currency)} · {methodLabels[p.method] || 'Otro medio'}</p><p className="mt-1 text-xs text-ink-muted">{formatDate(p.paidAt)} · {statusLabels[p.status] || 'Registrado'} · {p.receiptNumber}</p></div><div className="flex flex-wrap gap-3">{p.proofUrl && <a href={`/api${p.proofUrl}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm text-brand">Comprobante</a>}<Link className="inline-flex min-h-11 items-center text-sm font-medium text-brand" href={`/ventas?venta=${p.sale.id}`}>Ver venta →</Link></div></div>)}{!rows.length && <p className="py-6 text-sm text-ink-muted">No hay pagos en estas ventas.</p>}</div>}<p className="text-xs text-ink-muted">El historial se organiza por ventas. Cada página muestra los pagos de hasta 10 ventas.</p><Pagination page={page} totalPages={pages} total={total} onChange={setPage} /></div>;
}
