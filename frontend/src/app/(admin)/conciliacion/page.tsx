"use client";

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { formatMoney, formatDateTime } from '@/lib/utils';
import { displayLabel } from '@/lib/display-labels';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { AccountSelect, useOperationKey } from '@/components/finance/account-select';
import { MovementPicker } from '@/components/finance/movement-picker';
import { AdditionalInfo } from '@/components/shared/additional-info';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { StatusMessage } from '@/components/shared/status-message';

export default function ReconciliationPage() {
  const { can } = useAdminAuth();
  const [data, setData] = useState<any>({ pending: [], resolutions: [] });
  const [selected, setSelected] = useState<any>(null);
  const [accountId, setAccountId] = useState(''), [accounts, setAccounts] = useState<any[]>([]);
  const [resolution, setResolution] = useState('OPENING'), [method, setMethod] = useState('CASH');
  const [movementId, setMovementId] = useState(''), [reason, setReason] = useState('');
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const keyed = useOperationKey(!!selected);
  const load = useCallback(async () => { try { setData(await apiFetch('/finance/reconciliation')); if (can('finance.accounts.read')) setAccounts((await apiFetch<any>('/finance/accounts')).items); } catch (e: any) { setNotice({ type: 'error', message: e.message }); } }, [can]);
  useEffect(() => { void load(); }, [load]);
  return <div className="space-y-6"><div className="flex flex-wrap items-end justify-between gap-3"><div><h1>Revisar operaciones anteriores</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">Identificá dónde se registró cada cobro o compra. Esto evita contar el mismo dinero dos veces.</p></div><Button variant="outline" onClick={load}>Actualizar</Button></div>{notice && !selected && <StatusMessage {...notice} />}<section className="space-y-3"><h2 className="text-base font-semibold">Pendientes de revisión ({data.pending.length})</h2>{!data.pending.length && <p className="py-5 text-sm text-ink-muted">No hay operaciones pendientes de revisión.</p>}{data.pending.map((p: any) => <div key={`${p.sourceType}:${p.id}`} className="flex flex-col gap-3 rounded-2xl bg-surface-alt p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-medium">{displayLabel(p.sourceType)} · {p.receiptNumber || p.number || p.description}</p><p className="mt-1 text-sm">{formatMoney(Number(p.amount || p.totalAmount), p.currency)}</p></div>{can('config.write') && can('finance.movements.write') && <Button variant="outline" onClick={() => { setSelected(p); setAccountId(''); setReason(''); setMovementId(''); setNotice(null); }}>Revisar</Button>}</div>)}</section><AdditionalInfo><h2 className="mb-3 text-base font-semibold">Historial de revisiones</h2><div className="space-y-3">{data.resolutions.map((r: any) => <div key={r.id} className="rounded-xl bg-surface-alt p-4 text-sm"><p className="font-medium">{displayLabel(r.sourceType)} · {displayLabel(r.resolution)}</p><p className="mt-1 text-xs text-ink-muted">{formatDateTime(r.createdAt)} · {accounts.find(a => a.id === r.accountId)?.name || 'Cuenta de la agencia'}</p><p className="mt-2">{r.reason}</p></div>)}</div></AdditionalInfo><Dialog open={!!selected} onOpenChange={v => { if (!v) setSelected(null); }}><DialogContent><DialogHeader><DialogTitle>Revisar registro anterior</DialogTitle><DialogDescription>Comprobá la cuenta y el respaldo antes de confirmar. Esta decisión queda guardada.</DialogDescription></DialogHeader><form className="mt-4 space-y-4" onSubmit={async e => {
    e.preventDefault(); if (!window.confirm('¿Confirmar que revisaste la cuenta y que no se contará dinero dos veces?')) return;
    setSaving(true); try { await apiFetch('/finance/reconciliation', { method: 'POST', body: JSON.stringify(keyed({ sourceType: selected.sourceType, sourceId: selected.id, resolution, accountId, reason, movementId: resolution === 'LINKED' ? movementId : undefined, occurredAt: resolution === 'POSTED' ? occurredAt : undefined })) }); setSelected(null); setNotice({ type: 'success', message: 'Revisión guardada.' }); await load(); } catch (error: any) { setNotice({ type: 'error', message: error.message }); } finally { setSaving(false); }
  }}><div className="space-y-1.5"><Label htmlFor="resolution">¿Dónde está registrado este dinero?</Label><select id="resolution" className="h-11 w-full rounded-xl border px-3 text-sm" value={resolution} onChange={e => { setResolution(e.target.value); setMovementId(''); }}><option value="OPENING">Ya está incluido en el saldo inicial</option><option value="LINKED">Ya tiene un movimiento registrado</option><option value="POSTED">Falta registrar el movimiento</option></select></div>{selected?.sourceType !== 'CHECK' && <select aria-label="Medio utilizado" className="h-11 w-full rounded-xl border px-3 text-sm" value={method} onChange={e => setMethod(e.target.value)}><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Banco</option></select>}<AccountSelect value={accountId} onChange={setAccountId} currency={selected?.currency || 'ARS'} method={selected?.sourceType === 'CHECK' ? 'CHECK' : method} />{resolution === 'LINKED' && <MovementPicker value={movementId} onChange={setMovementId} currency={selected?.currency || 'ARS'} direction={selected?.sourceType === 'PURCHASE' ? 'EXPENSE' : 'INCOME'} accountId={accountId} />}{resolution === 'POSTED' && <div className="space-y-1.5"><Label htmlFor="reconcile-date">Fecha del movimiento</Label><Input id="reconcile-date" type="date" required value={occurredAt} onChange={e => setOccurredAt(e.target.value)} /></div>}<div className="space-y-1.5"><Label htmlFor="reconcile-reason">¿Cómo lo verificaste?</Label><Input id="reconcile-reason" placeholder="Por ejemplo, comprobante o extracto del banco" required minLength={5} value={reason} onChange={e => setReason(e.target.value)} /></div>{notice?.type === 'error' && <StatusMessage {...notice} />}<Button disabled={saving || !accountId}>Confirmar revisión</Button></form></DialogContent></Dialog></div>;
}
