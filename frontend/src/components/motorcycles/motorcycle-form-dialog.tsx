"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusMessage } from "@/components/shared/status-message";
import { AdditionalInfo } from "@/components/shared/additional-info";
import { currencyLabel } from "@/lib/display-labels";
import { apiFetch } from "@/lib/api";
import type { MotorcycleRow, SupplierRow } from "@/types/entities";
import { AccountSelect, useOperationKey } from "@/components/finance/account-select";

export async function loadMotorcycleSuppliers(): Promise<SupplierRow[]> {
  const suppliers: SupplierRow[] = [];
  for (let page = 1; ; page++) {
    const result = await apiFetch<{ items: SupplierRow[]; totalPages: number }>(
      `/suppliers?status=ALL&limit=50&page=${page}`,
    );
    suppliers.push(...result.items);
    if (page >= result.totalPages) return suppliers;
  }
}

type FormValues = {
  brand: string;
  model: string;
  year: string;
  color: string;
  displacement: string;
  chassisNumber: string;
  engineNumber: string;
  supplierId: string;
  entryDate: string;
  purchasePrice: string;
  salePrice: string;
  currency: "ARS" | "USD";
  photoData: string | null;
  keepPhoto: boolean;
  notes: string;
};

const EMPTY: FormValues = {
  brand: "",
  model: "",
  year: "",
  color: "",
  displacement: "",
  chassisNumber: "",
  engineNumber: "",
  supplierId: "",
  entryDate: new Date().toISOString().slice(0, 10),
  purchasePrice: "",
  salePrice: "",
  currency: "ARS",
  photoData: null,
  keepPhoto: false,
  notes: "",
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  motorcycle?: MotorcycleRow | null;
  suppliers: SupplierRow[];
  onSaved: (result: MotorcycleRow) => void;
};

function toDateInput(iso: string): string {
  return iso.slice(0, 10);
}

export function MotorcycleFormDialog({ open, onOpenChange, motorcycle, suppliers, onSaved }: Props) {
  const [funding, setFunding] = useState('INITIAL_STOCK');
  const [paidAmount, setPaidAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [accountId, setAccountId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const keyed = useOperationKey(open);
  const [form, setForm] = useState<FormValues>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const isEdit = Boolean(motorcycle);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setFileName(null);
    if (!motorcycle) {
      setFunding('INITIAL_STOCK'); setPaidAmount(''); setDueDate(''); setAccountId(''); setPaymentMethod('CASH');
    }
    setForm(
      motorcycle
        ? {
            brand: motorcycle.brand,
            model: motorcycle.model,
            year: motorcycle.year ? String(motorcycle.year) : "",
            color: motorcycle.color ?? "",
            displacement: motorcycle.displacement ?? "",
            chassisNumber: motorcycle.chassisNumber ?? "",
            engineNumber: motorcycle.engineNumber ?? "",
            supplierId: motorcycle.supplierId ?? "",
            entryDate: toDateInput(motorcycle.entryDate),
            purchasePrice: motorcycle.purchasePrice === null ? "" : String(motorcycle.purchasePrice),
            salePrice: String(motorcycle.salePrice),
            currency: motorcycle.currency,
            photoData: null,
            keepPhoto: motorcycle.hasPhoto,
            notes: motorcycle.notes ?? "",
          }
        : EMPTY,
    );
  }, [open, motorcycle]);

  function update<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handlePhoto(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("La fotografía debe ser JPG, PNG o WebP.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError("La fotografía no puede superar los 2 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        update("photoData", reader.result);
        setFileName(file.name);
      }
    };
    reader.onerror = () => setError("No se pudo leer la fotografía.");
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {
        brand: form.brand,
        model: form.model,
        year: form.year ? Number(form.year) : null,
        color: form.color || null,
        displacement: form.displacement || null,
        chassisNumber: form.chassisNumber || null,
        engineNumber: form.engineNumber || null,
        supplierId: form.supplierId || null,
        entryDate: form.entryDate,
        purchasePrice: form.purchasePrice === "" ? null : form.purchasePrice,
        salePrice: form.salePrice,
        currency: form.currency,
        notes: form.notes || null,
      };
      if (form.photoData !== null) payload.photoData = form.photoData;
      else if (motorcycle?.hasPhoto && !form.keepPhoto) payload.photoData = null;
      if (!isEdit) Object.assign(payload, { funding, paidAmount: funding === 'PAID' ? form.purchasePrice : funding === 'PARTIAL' ? paidAmount : '0', dueDate: dueDate || undefined, accountId: accountId || undefined, paymentMethod });
      if (isEdit && motorcycle) {
        if (form.purchasePrice === (motorcycle.purchasePrice === null ? '' : String(motorcycle.purchasePrice))) delete payload.purchasePrice;
        if (form.currency === motorcycle.currency) delete payload.currency;
        if ((form.supplierId || null) === motorcycle.supplierId) delete payload.supplierId;
      }

      const result = isEdit
        ? await apiFetch<MotorcycleRow>(`/motorcycles/${motorcycle!.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await apiFetch<MotorcycleRow>("/motorcycles", {
            method: "POST",
            body: JSON.stringify(keyed(payload)),
          });
      onSaved(result);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la moto.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{isEdit ? "Editar moto" : "Ingresar moto"}</DialogTitle>
        <DialogDescription>
          {isEdit
            ? "Actualizá datos y precios de referencia. El estado vendido solo se define mediante una venta confirmada."
             : "Registrá la unidad y su adquisición en una sola operación. El stock inicial no genera egresos."}
        </DialogDescription>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StatusMessage type="error" message={error} />}

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="moto-brand">Marca *</Label>
              <Input
                id="moto-brand"
                required
                value={form.brand}
                onChange={(e) => update("brand", e.target.value)}
                placeholder="Ej. Honda"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="moto-model">Modelo *</Label>
              <Input
                id="moto-model"
                required
                value={form.model}
                onChange={(e) => update("model", e.target.value)}
                placeholder="Ej. Titan 150"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="moto-sale-price">Precio de venta de referencia *</Label>
              <Input
                id="moto-sale-price"
                required
                inputMode="decimal"
                pattern="[0-9]+(\.[0-9]{1,2})?"
                title="Ingresá un importe mayor a cero (hasta 2 decimales)"
                value={form.salePrice}
                onChange={(e) => update("salePrice", e.target.value)}
                placeholder="Ej. 1650000"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="moto-currency">Moneda *</Label>
              <select
                id="moto-currency"
                value={form.currency}
                onChange={(e) => {
                  const currency = e.target.value as "ARS" | "USD";
                  setForm((prev) => ({ ...prev, currency, purchasePrice: "", salePrice: "" }));
                }}
                className="h-10 w-full rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="ARS">Pesos</option>
                <option value="USD">Dólares</option>
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="moto-entry-date">Fecha de ingreso *</Label>
              <Input
                id="moto-entry-date"
                type="date"
                required
                value={form.entryDate}
                onChange={(e) => update("entryDate", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="moto-supplier">Proveedor o agencia (opcional)</Label>
              <select
                id="moto-supplier"
                value={form.supplierId}
                onChange={(e) => update("supplierId", e.target.value)}
                className="h-10 w-full rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="">Sin proveedor asignado</option>
                {motorcycle?.supplier && !suppliers.some((s) => s.isActive && s.id === motorcycle.supplierId) && (
                  <option value={motorcycle.supplier.id}>{motorcycle.supplier.name}</option>
                )}
                {suppliers.filter((s) => s.isActive).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          </div>

          {!isEdit && <div className="space-y-3 rounded-lg border border-surface-border p-4">
            <div className="space-y-1.5"><Label htmlFor="funding">Modalidad de adquisición</Label>
              <p className="text-xs text-ink-muted">Elegí si ya estaba en la agencia o si la compraste.</p>
              <select id="funding" className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm" value={funding} onChange={e => setFunding(e.target.value)}>
                <option value="INITIAL_STOCK">Ya estaba en la agencia (sin pago)</option>
                <option value="PAID">Compra pagada totalmente</option>
                <option value="PARTIAL">Compra pagada parcialmente</option>
                <option value="CREDIT">Compra a crédito</option>
              </select>
            </div>
            {funding === 'PARTIAL' && <div className="space-y-1.5"><Label htmlFor="purchase-paid">Importe efectivamente abonado</Label><Input id="purchase-paid" inputMode="decimal" value={paidAmount} onChange={e => setPaidAmount(e.target.value)} required /></div>}
            {['PAID', 'PARTIAL'].includes(funding) && <>
              <div className="space-y-1.5"><Label htmlFor="purchase-method">Medio de pago de compra</Label>
                <select id="purchase-method" className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm" value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>
                  <option value="CASH">Efectivo</option>
                  <option value="BANK_TRANSFER">Transferencia bancaria</option>
                </select>
              </div>
              <AccountSelect value={accountId} onChange={setAccountId} currency={form.currency} method={paymentMethod} />
            </>}
            {['PARTIAL', 'CREDIT'].includes(funding) && <div className="space-y-1.5"><Label htmlFor="purchase-due">Vencimiento de la deuda</Label><Input id="purchase-due" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} /></div>}
            <p className="text-xs text-ink-muted">Abonado: {funding === 'PAID' ? form.purchasePrice || '0' : funding === 'PARTIAL' ? paidAmount || '0' : '0'} {currencyLabel(form.currency)}. Pendiente: {funding === 'INITIAL_STOCK' ? 'No genera deuda' : form.purchasePrice ? Math.max(0, Number(form.purchasePrice) - Number(funding === 'PAID' ? form.purchasePrice : paidAmount || 0)).toFixed(2) : 'Costo desconocido: no se contabiliza'}. No se convierten monedas automáticamente.</p>
          </div>}

          {!isEdit && funding !== 'INITIAL_STOCK' && <div className="space-y-1.5"><Label htmlFor="moto-known-cost">Costo de compra</Label><Input id="moto-known-cost" required inputMode="decimal" pattern="[0-9]+(\.[0-9]{1,2})?" value={form.purchasePrice} onChange={e => update('purchasePrice', e.target.value)} /><p className="text-xs text-ink-muted">El pago y la deuda se registran juntos al guardar la moto.</p></div>}

          <AdditionalInfo>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="moto-year">Año</Label>
                  <Input
                    id="moto-year"
                    type="number"
                    min={1900}
                    max={2100}
                    inputMode="numeric"
                    value={form.year}
                    onChange={(e) => update("year", e.target.value)}
                    placeholder="2025"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="moto-color">Color</Label>
                  <Input id="moto-color" value={form.color} onChange={(e) => update("color", e.target.value)} placeholder="Negro" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="moto-displacement">Cilindrada</Label>
                  <Input id="moto-displacement" value={form.displacement} onChange={(e) => update("displacement", e.target.value)} placeholder="150cc" />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="moto-chassis">Número de chasis</Label>
                  <Input id="moto-chassis" value={form.chassisNumber} onChange={(e) => update("chassisNumber", e.target.value)} placeholder="Único si se registra" />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="moto-engine">Número de motor</Label>
                  <Input id="moto-engine" value={form.engineNumber} onChange={(e) => update("engineNumber", e.target.value)} placeholder="Único si se registra" />
                </div>
              </div>

              {(isEdit || funding === 'INITIAL_STOCK') && <div className="space-y-1.5">
                <Label htmlFor="moto-purchase-price">Precio de compra (dejar vacío si se desconoce)</Label>
                <Input
                  id="moto-purchase-price"
                  inputMode="decimal"
                  pattern="[0-9]+(\.[0-9]{1,2})?"
                  title="Ingresá un importe válido o dejá el campo vacío"
                  value={form.purchasePrice}
                  onChange={(e) => update("purchasePrice", e.target.value)}
                  placeholder="No asumir como cero"
                />
                <p className="text-xs text-ink-subtle">Si se desconoce, la unidad se diferencia del capital invertido conocido.</p>
              </div>}

              <div className="space-y-1.5">
                <Label htmlFor="moto-photo">Fotografía (opcional, máx. 2 MB)</Label>
                <Input
                  id="moto-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handlePhoto(e.target.files?.[0])}
                  className="h-auto py-2"
                />
                {fileName && <p className="text-xs text-ink-muted">Archivo seleccionado: {fileName}</p>}
                {isEdit && form.keepPhoto && !form.photoData && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="min-h-9 text-xs text-red-700"
                    onClick={() => { update("keepPhoto", false); setFileName(null); }}
                  >
                    Quitar fotografía actual
                  </Button>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="moto-notes">Observaciones</Label>
                <textarea
                  id="moto-notes"
                  rows={2}
                  maxLength={1000}
                  value={form.notes}
                  onChange={(e) => update("notes", e.target.value)}
                  placeholder="Notas internas"
                  className="w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>
            </div>
          </AdditionalInfo>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Guardando…" : isEdit ? "Guardar cambios" : "Ingresar moto"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
