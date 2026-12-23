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
import { apiFetch } from "@/lib/api";
import type { SupplierRow } from "@/types/entities";

type FormValues = {
  name: string;
  cuit: string;
  phone: string;
  address: string;
  email: string;
  contactName: string;
  notes: string;
};

const EMPTY: FormValues = {
  name: "",
  cuit: "",
  phone: "",
  address: "",
  email: "",
  contactName: "",
  notes: "",
};

type SupplierFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplier?: SupplierRow | null;
  onSaved: (supplier: SupplierRow) => void;
};

export function SupplierFormDialog({ open, onOpenChange, supplier, onSaved }: SupplierFormDialogProps) {
  const [form, setForm] = useState<FormValues>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(supplier);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      supplier
        ? {
            name: supplier.name,
            cuit: supplier.cuit ?? "",
            phone: supplier.phone,
            address: supplier.address ?? "",
            email: supplier.email ?? "",
            contactName: supplier.contactName ?? "",
            notes: supplier.notes ?? "",
          }
        : EMPTY,
    );
  }, [open, supplier]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        name: form.name,
        cuit: form.cuit ? form.cuit.replace(/\D/g, "") : undefined,
        phone: form.phone,
        address: form.address || undefined,
        email: form.email || undefined,
        contactName: form.contactName || undefined,
        notes: form.notes || undefined,
      };
      const result = isEdit
        ? await apiFetch<SupplierRow>(`/suppliers/${supplier!.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await apiFetch<SupplierRow>("/suppliers", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      onSaved(result);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el proveedor.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{isEdit ? "Editar proveedor" : "Nuevo proveedor"}</DialogTitle>
        <DialogDescription>
          Proveedores y agencias donde SF MOTOS compra sus motos.
        </DialogDescription>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StatusMessage type="error" message={error} />}
          <div className="space-y-1.5">
            <Label htmlFor="sup-name">Nombre comercial o razón social</Label>
            <Input
              id="sup-name"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ej. Distribuidora Motos S.A."
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sup-cuit">CUIT (opcional)</Label>
              <Input
                id="sup-cuit"
                inputMode="numeric"
                value={form.cuit}
                onChange={(e) => setForm({ ...form, cuit: e.target.value.replace(/[^\d-]/g, "") })}
                placeholder="30-12345678-9"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-phone">Teléfono</Label>
              <Input
                id="sup-phone"
                required
                type="tel"
                inputMode="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Ej. 11 5555-1234"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-contact">Persona de contacto (opcional)</Label>
            <Input
              id="sup-contact"
              value={form.contactName}
              onChange={(e) => setForm({ ...form, contactName: e.target.value })}
              placeholder="Nombre del referente"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-email">Correo electrónico (opcional)</Label>
            <Input
              id="sup-email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="ventas@proveedor.com"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-address">Dirección (opcional)</Label>
            <Input
              id="sup-address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Calle, número y localidad"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sup-notes">Observaciones (opcional)</Label>
            <textarea
              id="sup-notes"
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Condiciones, horarios o notas internas"
              className="flex w-full rounded-lg border border-surface-border bg-white px-3 py-2 text-sm text-ink placeholder:text-ink-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/20"
            />
          </div>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Guardando…" : isEdit ? "Guardar cambios" : "Crear proveedor"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
