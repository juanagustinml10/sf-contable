"use client";

import { useEffect, useId, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

/** Human-readable selection. Internal references remain in request values only. */
export function MovementPicker({ value, onChange, currency, direction, accountId }: { value: string; onChange: (value: string) => void; currency: string; direction: string; accountId?: string }) {
  const id = useId();
  const [search, setSearch] = useState(''), [query, setQuery] = useState('');
  const [page, setPage] = useState(1), [pages, setPages] = useState(1);
  const [items, setItems] = useState<any[]>([]), [error, setError] = useState(''), [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<any>(null);
  useEffect(() => { let active = true; setLoading(true); const params = new URLSearchParams({ currency, direction, q: query, page: String(page), limit: '20' }); if (accountId) params.set('accountId', accountId); apiFetch<any>(`/finance/movements?${params}`).then(r => { if (active) { setItems(r.items.filter((m: any) => m.status === 'CONFIRMED' && !m.reversalOfId && m.type !== 'OPENING_BALANCE')); setPages(r.totalPages); setError(''); } }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [currency, direction, query, page, accountId]);
  useEffect(() => { setPage(1); setSelected(null); onChange(''); }, [currency, direction, accountId]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = selected && !items.some(m => m.id === selected.id) ? [selected, ...items] : items;
  return <div className="space-y-2"><label htmlFor={id} className="text-sm font-medium">Movimiento ya registrado</label><div className="flex gap-2"><Input aria-label="Buscar movimiento por concepto" value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscá por concepto o comprobante" /><Button type="button" variant="outline" onClick={() => { setPage(1); setQuery(search); }}>Buscar</Button></div><select id={id} value={value} required className="min-h-11 w-full rounded-xl border border-surface-border bg-white px-3 text-sm" onChange={e => { onChange(e.target.value); setSelected(rows.find(m => m.id === e.target.value)); }}><option value="">{loading ? 'Buscando movimientos…' : 'Seleccionar movimiento'}</option>{rows.map(m => <option key={m.id} value={m.id}>{formatDate(m.occurredAt)} · {m.description} · {formatMoney(m.amount, m.currency)} · {m.account?.name}</option>)}</select>{pages > 1 && <div className="flex items-center justify-between text-xs"><Button type="button" variant="ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Anterior</Button><span>Página {page} de {pages}</span><Button type="button" variant="ghost" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Siguiente</Button></div>}{error && <p className="text-xs text-red-700">{error}</p>}</div>;
}
