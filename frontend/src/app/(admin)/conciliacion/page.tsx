"use client";

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { formatMoney, formatDateTime } from '@/lib/utils';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { AccountSelect, useOperationKey } from '@/components/finance/account-select';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { StatusMessage } from '@/components/shared/status-message';

export default function ReconciliationPage() {
  const { can } = useAdminAuth();
  const [data, setData] = useState<any>({ pending: [], resolutions: [] });
  const [selected, setSelected] = useState<any>(null);
  const [accountId, setAccountId] = useState('');
  const [resolution, setResolution] = useState('OPENING');
  const [method, setMethod] = useState('CASH');
  const [movementId, setMovementId] = useState('');
  const [reason, setReason] = useState('');
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const keyed = useOperationKey(!!selected);
  const load = useCallback(async () => { try { setData(await apiFetch('/finance/reconciliation')); } catch (e: any) { setNotice({ type: 'error', message: e.message }); } }, []);
  useEffect(() => { void load(); }, [load]);
  return <div className="space-y-5"><h1 className="text-2xl font-semibold">Conciliación administrativa</h1><p className="text-sm text-ink-muted">Ninguna operación histórica se contabiliza automáticamente. Verificá extractos, apertura y comprobantes antes de confirmar.</p>{notice && <StatusMessage {...notice} />}<Button variant="outline" onClick={load}>Actualizar</Button><Card><CardHeader><CardTitle>Operaciones pendientes ({data.pending.length})</CardTitle></CardHeader><CardContent className="space-y-3">{!data.pending.length && <p className="text-sm">No hay operaciones pendientes detectadas.</p>}{data.pending.map((p: any) => <div key={`${p.sourceType}:${p.id}`} className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{p.sourceType} · {p.receiptNumber || p.number || p.description}</p><p className="text-sm">{formatMoney(Number(p.amount || p.totalAmount), p.currency)}</p><p className="break-all text-xs text-ink-muted">{p.id}</p></div>{can('config.write') && can('finance.movements.write') && <Button onClick={() => { setSelected(p); setAccountId(''); setReason(''); setMovementId(''); }}>Conciliar</Button>}</div>)}</CardContent></Card><Card><CardHeader><CardTitle>Historial inalterable</CardTitle></CardHeader><CardContent className="space-y-3">{data.resolutions.map((r: any) => <div key={r.id} className="break-words rounded-lg border p-3 text-sm"><p>{r.sourceType} · {r.resolution} · {formatDateTime(r.createdAt)}</p><p>{r.reason}</p><p className="break-all text-xs text-ink-muted">Origen {r.sourceId} · Cuenta {r.accountId}{r.movementId && ` · Movimiento ${r.movementId}`}</p></div>)}</CardContent></Card><Dialog open={!!selected} onOpenChange={v => { if (!v) setSelected(null); }}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Conciliar operación histórica</DialogTitle><DialogDescription>La confirmación es administrativa y auditable. «Incluida en apertura» y «Vincular» no mueven dinero.</DialogDescription></DialogHeader><form className="space-y-3" onSubmit={async e => { e.preventDefault(); if (!window.confirm('¿Confirmar cuenta, evidencia y ausencia de doble contabilización?')) return; setSaving(true); try { await apiFetch('/finance/reconciliation', { method: 'POST', body: JSON.stringify(keyed({ sourceType: selected.sourceType, sourceId: selected.id, resolution, accountId, reason, movementId: resolution === 'LINKED' ? movementId : undefined, occurredAt: resolution === 'POSTED' ? occurredAt : undefined })) }); setSelected(null); setNotice({ type: 'success', message: 'Conciliación registrada.' }); await load(); } catch (error: any) { setNotice({ type: 'error', message: error.message }); } finally { setSaving(false); } }}><Label htmlFor="resolution">Tratamiento</Label><select id="resolution" className="h-11 w-full rounded-lg border px-3 text-sm" value={resolution} onChange={e => setResolution(e.target.value)}><option value="OPENING">Incluida en saldo inicial</option><option value="LINKED">Vincular movimiento existente</option><option value="POSTED">Registrar movimiento faltante</option></select>{selected?.sourceType !== 'CHECK' && <select aria-label="Tipo de cuenta histórica" className="h-11 w-full rounded-lg border px-3 text-sm" value={method} onChange={e => setMethod(e.target.value)}><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Banco</option></select>}<AccountSelect value={accountId} onChange={setAccountId} currency={selected?.currency || 'ARS'} method={selected?.sourceType === 'CHECK' ? 'CHECK' : method} />{resolution === 'LINKED' && <><Label htmlFor="movement-id">ID del movimiento existente</Label><Input id="movement-id" required value={movementId} onChange={e => setMovementId(e.target.value)} /></>}{resolution === 'POSTED' && <><Label htmlFor="reconcile-date">Fecha contable confirmada</Label><Input id="reconcile-date" type="date" required value={occurredAt} onChange={e => setOccurredAt(e.target.value)} /></>}<Label htmlFor="reconcile-reason">Evidencia y fundamento</Label><Input id="reconcile-reason" required minLength={5} value={reason} onChange={e => setReason(e.target.value)} /><Button disabled={saving || !accountId}>Confirmar conciliación</Button></form></DialogContent></Dialog></div>;
}
