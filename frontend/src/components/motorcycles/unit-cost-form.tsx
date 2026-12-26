"use client";

import { useState } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { AccountSelect, useOperationKey } from '@/components/finance/account-select';
import { MovementPicker } from '@/components/finance/movement-picker';
import { StatusMessage } from '@/components/shared/status-message';
import { AdditionalInfo } from '@/components/shared/additional-info';

export function UnitCostForm({ motorcycleId, currency, onSaved }: { motorcycleId: string; currency: string; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false), [description, setDescription] = useState(''), [amount, setAmount] = useState('');
  const [costCurrency, setCostCurrency] = useState(currency), [mode, setMode] = useState('EXISTING');
  const [movementId, setMovementId] = useState(''), [accountId, setAccountId] = useState(''), [method, setMethod] = useState('CASH');
  const [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const keyed = useOperationKey(open);
  return <><Button variant="outline" onClick={() => setOpen(true)}>Agregar costo de la moto</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Costo de la moto</DialogTitle><DialogDescription>Reparación, traslado o mantenimiento. Si ya registraste el gasto, elegilo para no pagarlo dos veces.</DialogDescription></DialogHeader>{error && <StatusMessage type="error" message={error} />}<form className="mt-4 space-y-4" onSubmit={async e => {
    e.preventDefault(); setSaving(true); setError(''); try { await apiFetch('/finance/motorcycle-costs', { method: 'POST', body: JSON.stringify(keyed({ motorcycleId, description, amount, currency: costCurrency, occurredAt, movementId: mode === 'EXISTING' ? movementId : undefined, accountId: mode === 'NEW' ? accountId : undefined, paymentMethod: method })) }); setOpen(false); await onSaved(); } catch (e: any) { setError(e.message); } finally { setSaving(false); }
  }}><div className="space-y-1.5"><Label htmlFor="cost-description">Concepto</Label><Input id="cost-description" required minLength={3} value={description} onChange={e => setDescription(e.target.value)} /></div><div className="space-y-1.5"><Label htmlFor="cost-amount">Importe</Label><Input id="cost-amount" required inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></div><select aria-label="Tratamiento financiero del costo" className="h-11 w-full rounded-xl border px-3" value={mode} onChange={e => setMode(e.target.value)}><option value="EXISTING">Ya registré este gasto</option><option value="NEW">Pagar y registrar ahora</option><option value="COST_ONLY">Solo anotar el costo, sin pagar</option></select>{mode === 'EXISTING' && <MovementPicker value={movementId} onChange={setMovementId} currency={costCurrency} direction="EXPENSE" />}{mode === 'NEW' && <><select aria-label="Medio del gasto" className="h-11 w-full rounded-xl border px-3" value={method} onChange={e => setMethod(e.target.value)}><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Transferencia</option></select><AccountSelect autoSelect value={accountId} onChange={setAccountId} currency={costCurrency} method={method} /></>}<AdditionalInfo><div className="space-y-1.5"><Label htmlFor="cost-currency">Moneda</Label><select id="cost-currency" value={costCurrency} onChange={e => setCostCurrency(e.target.value)} className="h-11 w-full rounded-xl border px-3"><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></div><div className="space-y-1.5"><Label htmlFor="cost-date">Fecha</Label><Input id="cost-date" required type="date" value={occurredAt} onChange={e => setOccurredAt(e.target.value)} /></div></AdditionalInfo><Button disabled={saving}>Confirmar costo</Button></form></DialogContent></Dialog></>;
}
