"use client";

import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AccountSelect, useOperationKey } from '@/components/finance/account-select';
import { StatusMessage } from '@/components/shared/status-message';

export function UnitCostForm({ motorcycleId, currency, onSaved }: { motorcycleId: string; currency: string; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [costCurrency, setCostCurrency] = useState(currency);
  const [mode, setMode] = useState('EXISTING');
  const [movementId, setMovementId] = useState('');
  const [accountId, setAccountId] = useState('');
  const [method, setMethod] = useState('CASH');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const keyed = useOperationKey(open);
  return <><Button variant="outline" onClick={() => setOpen(true)}>Asociar costo directo</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[90vh] overflow-y-auto"><DialogHeader><DialogTitle>Costo de la unidad</DialogTitle><DialogDescription>Reparación, traslado, mantenimiento u otro costo directo. Vincular un egreso existente no vuelve a descontar dinero.</DialogDescription></DialogHeader>{error && <StatusMessage type="error" message={error} />}<form className="space-y-3" onSubmit={async e => { e.preventDefault(); setSaving(true); setError(''); try { await apiFetch('/finance/motorcycle-costs', { method: 'POST', body: JSON.stringify(keyed({ motorcycleId, description, amount, currency: costCurrency, occurredAt, movementId: mode === 'EXISTING' ? movementId : undefined, accountId: mode === 'NEW' ? accountId : undefined, paymentMethod: method })) }); setOpen(false); await onSaved(); } catch (e: any) { setError(e.message); } finally { setSaving(false); } }}><Label htmlFor="cost-description">Concepto</Label><Input id="cost-description" required minLength={3} value={description} onChange={e => setDescription(e.target.value)} /><Label htmlFor="cost-amount">Importe</Label><Input id="cost-amount" required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /><select aria-label="Moneda del costo" value={costCurrency} onChange={e => setCostCurrency(e.target.value)} className="h-11 w-full rounded-lg border px-3"><option>ARS</option><option>USD</option></select><Label htmlFor="cost-date">Fecha</Label><Input id="cost-date" required type="date" value={occurredAt} onChange={e => setOccurredAt(e.target.value)} /><select aria-label="Tratamiento financiero del costo" className="h-11 w-full rounded-lg border px-3" value={mode} onChange={e => setMode(e.target.value)}><option value="EXISTING">Vincular egreso existente</option><option value="NEW">Registrar egreso ahora</option><option value="COST_ONLY">Solo costo documentado (sin pago)</option></select>{mode === 'EXISTING' && <><Label htmlFor="cost-movement">ID del movimiento existente</Label><Input id="cost-movement" required value={movementId} onChange={e => setMovementId(e.target.value)} /></>}{mode === 'NEW' && <><select aria-label="Medio del egreso" className="h-11 w-full rounded-lg border px-3" value={method} onChange={e => setMethod(e.target.value)}><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Transferencia</option></select><AccountSelect value={accountId} onChange={setAccountId} currency={costCurrency} method={method} /></>}<Button disabled={saving}>Confirmar costo</Button></form></DialogContent></Dialog></>;
}
