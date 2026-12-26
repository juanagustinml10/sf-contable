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
import type { ClientRow } from "@/types/entities";
import { AdditionalInfo } from '@/components/shared/additional-info';

type FormValues = {
  firstName: string;
  lastName: string;
  documentNumber: string;
  phone: string;
  address: string;
  email: string;
};

const EMPTY: FormValues = {
  firstName: "",
  lastName: "",
  documentNumber: "",
  phone: "",
  address: "",
  email: "",
};

type ClientFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client?: ClientRow | null;
  onSaved: (result: { client: ClientRow; accessCode?: string }) => void;
};

export function ClientFormDialog({ open, onOpenChange, client, onSaved }: ClientFormDialogProps) {
  const [form, setForm] = useState<FormValues>(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isEdit = Boolean(client);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setForm(
      client
        ? {
            firstName: client.firstName,
            lastName: client.lastName,
            documentNumber: client.documentNumber,
            phone: client.phone,
            address: client.address,
            email: client.email ?? "",
          }
        : EMPTY,
    );
  }, [open, client]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        firstName: form.firstName,
        lastName: form.lastName,
        documentNumber: form.documentNumber.replace(/\D/g, ""),
        phone: form.phone,
        address: form.address,
        email: form.email || undefined,
      };
      const result = isEdit
        ? await apiFetch<{ client: ClientRow }>(`/clients/${client!.id}`, {
            method: "PATCH",
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ client: ClientRow; accessCode: string }>("/clients", {
            method: "POST",
            body: JSON.stringify(payload),
          });
      onSaved(result);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el cliente.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{isEdit ? "Editar datos del cliente" : "Nuevo cliente"}</DialogTitle>
        <DialogDescription>
          {isEdit
            ? "Actualizá los datos personales. El historial y el acceso al portal no se modifican."
            : "Al guardar se genera automáticamente un código privado de 12 dígitos para el portal."}
        </DialogDescription>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {error && <StatusMessage type="error" message={error} />}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="client-first">Nombre</Label>
              <Input
                id="client-first"
                required
                autoComplete="given-name"
                value={form.firstName}
                onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                placeholder="Ej. Ana"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-last">Apellido</Label>
              <Input
                id="client-last"
                required
                autoComplete="family-name"
                value={form.lastName}
                onChange={(e) => setForm({ ...form, lastName: e.target.value })}
                placeholder="Ej. Pérez"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="client-dni">DNI</Label>
            <Input
              id="client-dni"
              required
              inputMode="numeric"
              pattern="[0-9]{7,10}"
              title="El DNI debe tener entre 7 y 10 dígitos"
              value={form.documentNumber}
              onChange={(e) => setForm({ ...form, documentNumber: e.target.value.replace(/\D/g, "") })}
              placeholder="Ej. 32456789"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="client-phone">Teléfono</Label>
            <Input
              id="client-phone"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="Ej. 11 5555-1234"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="client-address">Dirección</Label>
            <Input
              id="client-address"
              required
              autoComplete="street-address"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="Calle, número y localidad"
            />
          </div>

          <AdditionalInfo><div className="space-y-1.5">
            <Label htmlFor="client-email">Correo electrónico (opcional)</Label>
            <Input
              id="client-email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              placeholder="nombre@correo.com"
            />
          </div></AdditionalInfo>

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Guardando…" : isEdit ? "Guardar cambios" : "Crear cliente"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
