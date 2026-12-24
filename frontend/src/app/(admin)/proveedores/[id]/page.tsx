"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Archive,
  RotateCcw,
  RefreshCw,
  Bike,
  Wallet,
  CalendarClock,
  Info,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { SupplierFormDialog } from "@/components/suppliers/supplier-form-dialog";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import type { SupplierDetailResponse, SupplierRow } from "@/types/entities";

export default function SupplierDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { can } = useAdminAuth();
  const canWrite = can("suppliers.write");

  const [detail, setDetail] = useState<SupplierDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<SupplierDetailResponse>(`/suppliers/${id}`);
      setDetail(data);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo cargar la ficha." });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function archive() {
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/suppliers/${id}/archive`, { method: "POST" });
      setNotice({ type: "success", message: "Proveedor archivado. Su historial permanece conservado." });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo archivar." });
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/suppliers/${id}/restore`, { method: "POST" });
      setNotice({ type: "success", message: "Proveedor reactivado." });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo reactivar." });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="py-12 text-center text-sm text-ink-muted">Cargando ficha del proveedor…</p>;
  }
  if (!detail) {
    return (
      <div className="space-y-4">
        {notice && <StatusMessage type={notice.type} message={notice.message} />}
        <Button asChild variant="outline"><Link href="/proveedores"><ArrowLeft className="h-4 w-4" />Volver a proveedores</Link></Button>
      </div>
    );
  }

  const { supplier, totalsByCurrency, motorcyclesPurchased, paymentsMade, nextDueDates } = detail;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="min-h-10">
          <Link href="/proveedores"><ArrowLeft className="h-4 w-4" />Proveedores</Link>
        </Button>
        <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{supplier.name}</h1>
            <Badge variant={supplier.isActive ? "success" : "outline"}>
              {supplier.isActive ? "Activo" : "Archivado"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            {supplier.cuit ? `CUIT ${supplier.cuit} · ` : ""}
            Teléfono {supplier.phone} · Alta el {formatDate(supplier.createdAt)}
          </p>
        </div>
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setEditOpen(true)} className="min-h-10">
              <Pencil className="h-4 w-4" />Editar datos
            </Button>
            {supplier.isActive ? (
              <Button variant="outline" onClick={archive} disabled={busy} className="min-h-10">
                <Archive className="h-4 w-4" />Archivar
              </Button>
            ) : (
              <Button variant="outline" onClick={restore} disabled={busy} className="min-h-10">
                <RotateCcw className="h-4 w-4" />Reactivar
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        <p className="flex items-center gap-2 font-medium">
          <Info className="h-4 w-4 shrink-0" />
          Secciones financieras preparadas para etapas posteriores
        </p>
        <p className="mt-1 text-xs leading-5 text-amber-700">
          La ficha ya está vinculada a compras y cuentas por pagar. Los pagos a proveedores y movimientos de caja todavía no se implementan, por lo que no se muestran importes ni deudas estimadas.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Datos del proveedor</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-surface-border text-sm">
              <DataRow label="Nombre / Razón social" value={supplier.name} />
              <DataRow label="CUIT" value={supplier.cuit ?? "—"} />
              <DataRow label="Teléfono" value={supplier.phone} />
              <DataRow label="Correo" value={supplier.email ?? "—"} />
              <DataRow label="Persona de contacto" value={supplier.contactName ?? "—"} />
              <DataRow label="Dirección" value={supplier.address ?? "—"} />
              <DataRow label="Observaciones" value={supplier.notes ?? "—"} />
              <DataRow label="Fecha de registro" value={formatDateTime(supplier.createdAt)} />
              {supplier.archivedAt && <DataRow label="Fecha de archivado" value={formatDateTime(supplier.archivedAt)} />}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Wallet className="h-4 w-4 text-ink-muted" />Resumen de compras y pagos
            </CardTitle>
            <CardDescription>Se calcula por moneda a partir de compras reales.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">{['ARS', 'USD'].map(currency => <div key={currency} className="rounded-lg border border-surface-border p-3 text-sm"><p className="font-semibold">{currency}</p><p>Comprado: {formatMoney(totalsByCurrency.find(t => t.currency === currency)?.totalPurchases || 0, currency)}</p><p>Abonado: {formatMoney(detail.totalPaidByCurrency.find(t => t.currency === currency)?.amount || 0, currency)}</p><p>Pendiente: {formatMoney(totalsByCurrency.find(t => t.currency === currency)?.pendingDebt || 0, currency)}</p></div>)}</div>
            {totalsByCurrency.length > 0 && (
              <div className="space-y-2 rounded-lg border border-surface-border p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-subtle">Datos reales registrados</p>
                {totalsByCurrency.map((t) => (
                  <div key={t.currency} className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-ink-muted">Compras {t.currency}</span>
                    <span className="font-medium text-ink">{formatMoney(t.totalPurchases, t.currency)}</span>
                  </div>
                ))}
              </div>
            )}
            <p className="text-xs leading-5 text-ink-subtle">
              Totales reales por moneda. Los cheques emitidos pendientes no se consideran pagos debitados.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bike className="h-4 w-4 text-ink-muted" />Historial de motos compradas
          </CardTitle>
        </CardHeader>
        <CardContent>
          {motorcyclesPurchased.length === 0 ? (
            <EmptyState
              title="Sin compras registradas"
              description="Se vincularán automáticamente al registrar compras de motos a este proveedor."
            />
          ) : (
            <div className="space-y-2.5">
              {motorcyclesPurchased.map((p) => (
                <div key={p.purchaseId} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {p.motorcycle ? `${p.motorcycle.brand} ${p.motorcycle.model}` : p.description}
                    </p>
                    <p className="text-xs text-ink-muted">{formatDate(p.purchaseDate)} · {p.description}</p>
                  </div>
                  <p className="shrink-0 text-sm font-semibold text-ink">{formatMoney(p.totalAmount, p.currency)}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Pagos realizados</CardTitle>
          </CardHeader>
          <CardContent>
            {!paymentsMade.length ? <EmptyState title="Sin pagos registrados" description="Los pagos aparecerán al abonar las obligaciones del proveedor." /> : <div className="space-y-3">{paymentsMade.map(p => <div key={p.id} className="rounded-lg border p-3 text-sm"><p className="font-medium">{formatMoney(p.amount, p.currency)} · {p.description}</p><p className="text-ink-muted">{formatDate(p.paidAt)} · {p.accountName}</p><p className="break-all text-xs text-ink-subtle">Movimiento {p.id}</p></div>)}</div>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-ink-muted" />Próximos vencimientos
            </CardTitle>
          </CardHeader>
          <CardContent>
            {nextDueDates.length === 0 ? (
              <EmptyState
                title="Sin vencimientos registrados"
                 description="No hay próximas obligaciones con vencimiento registrado."
              />
            ) : (
              <div className="space-y-2.5">
                {nextDueDates.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                    <div>
                      <p className="text-sm font-medium text-ink">{d.description}</p>
                      <p className="text-xs text-ink-muted">Vence {formatDate(d.dueDate)}</p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-ink">{formatMoney(d.amount, d.currency)}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <SupplierFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        supplier={supplier}
        onSaved={() => {
          setNotice({ type: "success", message: "Datos del proveedor actualizados." });
          load();
        }}
      />
    </div>
  );
}

function DataRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="text-ink-muted">{label}</dt>
      <dd className="text-right font-medium text-ink break-words">{value}</dd>
    </div>
  );
}

function PendingMetric({ label }: { label: string }) {
  return (
    <div className="rounded-lg bg-surface-alt p-3">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-1 text-sm font-medium text-ink-subtle">Pendiente</p>
    </div>
  );
}
