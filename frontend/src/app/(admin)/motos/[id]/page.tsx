"use client";
import { SectionTabs } from '@/components/layout/section-tabs';

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  Lock,
  Unlock,
  Archive,
  RotateCcw,
  RefreshCw,
  Bike,
  Calendar,
  Tag,
  ReceiptText,
  TrendingUp,
  Info,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { MotorcycleFormDialog, loadMotorcycleSuppliers } from "@/components/motorcycles/motorcycle-form-dialog";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import type { MotorcycleDetailResponse, MotorcycleStatus, SupplierRow } from "@/types/entities";
import { UnitCostForm } from '@/components/motorcycles/unit-cost-form';
import { AdditionalInfo } from '@/components/shared/additional-info';
import { currencyLabel, displayLabel } from '@/lib/display-labels';

function statusBadge(status: MotorcycleStatus) {
  if (status === "AVAILABLE") return <Badge variant="success">Disponible</Badge>;
  if (status === "RESERVED") return <Badge variant="warning">Reservada</Badge>;
  if (status === "SOLD") return <Badge variant="brand">Vendida</Badge>;
  return <Badge variant="outline">Archivada</Badge>;
}

function actionLabel(action: string) {
  const map: Record<string, string> = {
    MOTORCYCLE_CREATED: "Ingreso registrado",
    MOTORCYCLE_UPDATED: "Datos actualizados",
    MOTORCYCLE_RESERVED: "Reserva",
    MOTORCYCLE_RESERVATION_RELEASED: "Reserva liberada",
    MOTORCYCLE_ARCHIVED: "Archivada",
    MOTORCYCLE_REACTIVATED: "Reactivada",
  };
  return map[action] ?? 'Actualización registrada';
}

const historyFields = {
  brand: "Marca",
  model: "Modelo",
  year: "Año",
  color: "Color",
  displacement: "Cilindrada",
  chassisNumber: "Chasis",
  engineNumber: "Motor",
  entryDate: "Fecha de ingreso",
  purchasePrice: "Costo de adquisición",
  salePrice: "Precio de referencia",
  currency: "Moneda",
  notes: "Observaciones",
};

function historyChanges({ before, after }: MotorcycleDetailResponse["history"][number]) {
  if (!before || !after) return [];
  const changed = Object.entries(historyFields)
    .filter(([field]) => before[field] !== after[field])
    .map(([field, label]) => {
      const show = (value: unknown) => field === 'currency' ? currencyLabel(String(value)) : (value ?? "Sin dato");
      return { label, value: `${show(before[field])} → ${show(after[field])}` };
    });
  if (before.supplierId !== after.supplierId) changed.push({ label: "Proveedor", value: "Actualizado" });
  if (after.photoChanged) changed.push({ label: "Fotografía", value: "Actualizada" });
  return changed;
}

export default function MotorcycleDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { can } = useAdminAuth();
  const canWrite = can("motorcycles.write");

  const [detail, setDetail] = useState<MotorcycleDetailResponse | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<MotorcycleDetailResponse>(`/motorcycles/${id}`);
      setDetail(data);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo cargar la ficha." });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    loadMotorcycleSuppliers()
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, []);

  async function runAction(action: "reserve" | "release-reservation" | "archive" | "restore") {
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/motorcycles/${id}/${action}`, { method: "POST" });
      const messages = {
        reserve: "Moto reservada correctamente.",
        "release-reservation": "Reserva liberada; la unidad vuelve a estar disponible.",
        archive: "Moto archivada sin perder su historial.",
        restore: "Moto reactivada como disponible.",
      } as const;
      setNotice({ type: "success", message: messages[action] });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo completar la acción." });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="py-12 text-center text-sm text-ink-muted">Cargando ficha de la moto…</p>;
  }
  if (!detail) {
    return (
      <div className="space-y-4">
        {notice && <StatusMessage type={notice.type} message={notice.message} />}
        <Button asChild variant="outline"><Link href="/motos"><ArrowLeft className="h-4 w-4" />Volver a motos</Link></Button>
      </div>
    );
  }

  const { motorcycle: m, estimatedGrossProfit, history, purchases, financialMovements } = detail;
  const title = `${m.brand} ${m.model}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="min-h-10">
          <Link href="/motos"><ArrowLeft className="h-4 w-4" />Motos</Link>
        </Button>
        <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex items-start gap-4">
          {m.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`/api${m.photoUrl}`}
              alt={title}
              className="h-20 w-20 shrink-0 rounded-xl object-cover border border-surface-border sm:h-24 sm:w-24"
            />
          ) : (
            <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-surface-alt text-ink-subtle border border-surface-border sm:h-24 sm:w-24">
              <Bike className="h-8 w-8" />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
              {statusBadge(m.status)}
              {m.purchasePrice === null && <Badge variant="warning">Costo desconocido</Badge>}
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {m.year || 'Año sin indicar'}{m.color ? ` · ${m.color}` : ""}{m.displacement ? ` · ${m.displacement}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-ink-subtle">
              Ingresada el {formatDate(m.entryDate)} · {currencyLabel(m.currency)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {canWrite && m.status !== "SOLD" && m.status !== "INACTIVE" && (
            <Button variant="outline" onClick={() => setEditOpen(true)} className="min-h-10">
              <Pencil className="h-4 w-4" />Editar
            </Button>
          )}
          {canWrite && m.status === "AVAILABLE" && (
            <Button variant="outline" onClick={() => runAction("reserve")} disabled={busy} className="min-h-10">
              <Lock className="h-4 w-4" />Reservar
            </Button>
          )}
          {canWrite && m.status === "RESERVED" && (
            <Button variant="outline" onClick={() => runAction("release-reservation")} disabled={busy} className="min-h-10">
              <Unlock className="h-4 w-4" />Liberar reserva
            </Button>
          )}
          {canWrite && m.status !== "INACTIVE" && m.status !== "SOLD" && (
            <Button variant="outline" onClick={() => runAction("archive")} disabled={busy} className="min-h-10">
              <Archive className="h-4 w-4" />Archivar
            </Button>
          )}
          {canWrite && m.status === "INACTIVE" && (
            <Button variant="outline" onClick={() => runAction("restore")} disabled={busy} className="min-h-10">
              <RotateCcw className="h-4 w-4" />Reactivar
            </Button>
          )}
        </div>
      </div>

      <SectionTabs />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Precio de venta de referencia</p>
            <p className="mt-1 text-xl font-semibold text-ink">{formatMoney(m.salePrice, m.currency, 2)}</p>
            <p className="mt-1 text-[11px] text-ink-subtle">Puede ajustarse en una venta futura sin cambiar este valor.</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Costo de adquisición</p>
            {m.purchasePrice === null ? (
              <>
                <p className="mt-1 text-sm font-medium text-amber-700">No registrado</p>
                <p className="mt-1 text-[11px] text-ink-subtle">No se asume costo cero.</p>
              </>
            ) : (
              <p className="mt-1 text-xl font-semibold text-ink">{formatMoney(m.purchasePrice, m.currency, 2)}</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Ganancia bruta estimada</p>
            {estimatedGrossProfit ? (
              <>
                <p className={`mt-1 text-xl font-semibold ${estimatedGrossProfit.amount >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                  {formatMoney(estimatedGrossProfit.amount, estimatedGrossProfit.currency, 2)}
                </p>
                <p className="mt-1 text-[11px] text-ink-subtle">{estimatedGrossProfit.notes}</p>
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-subtle">No disponible sin costo conocido comparable.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Estado actual</p>
            <div className="mt-2">{statusBadge(m.status)}</div>
            {m.archivedAt && <p className="mt-2 text-[11px] text-ink-subtle">Archivada el {formatDate(m.archivedAt)}</p>}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Tag className="h-4 w-4" />Datos de la unidad</CardTitle>
            <CardDescription>Información registrada para esta moto individual.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-ink-muted">Marca / Modelo</dt><dd className="text-ink">{m.brand} {m.model}</dd></div>
              <div><dt className="text-xs text-ink-muted">Año</dt><dd className="text-ink">{m.year ?? "—"}</dd></div>
              <div><dt className="text-xs text-ink-muted">Color</dt><dd className="text-ink">{m.color ?? "—"}</dd></div>
              <div><dt className="text-xs text-ink-muted">Cilindrada</dt><dd className="text-ink">{m.displacement ?? "—"}</dd></div>
              <div><dt className="text-xs text-ink-muted">Fecha de ingreso</dt><dd className="text-ink">{formatDate(m.entryDate)}</dd></div>
              <div><dt className="text-xs text-ink-muted">N° de chasis</dt><dd className="text-ink break-all">{m.chassisNumber ?? "—"}</dd></div>
              <div><dt className="text-xs text-ink-muted">N° de motor</dt><dd className="text-ink break-all">{m.engineNumber ?? "—"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-ink-muted">Proveedor / agencia</dt><dd className="text-ink">{m.supplier?.name ?? "Sin proveedor asignado"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-xs text-ink-muted">Observaciones</dt><dd className="text-ink whitespace-pre-wrap">{m.notes ?? "—"}</dd></div>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><TrendingUp className="h-4 w-4" />Costos y referencia</CardTitle>
            <CardDescription>Precio, costo y ganancia de esta moto.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs text-ink-muted">Precio de compra</dt><dd className="text-ink">{m.purchasePrice === null ? "Desconocido" : formatMoney(m.purchasePrice, m.currency, 2)}</dd></div>
              <div><dt className="text-xs text-ink-muted">Precio de venta de referencia</dt><dd className="font-medium text-ink">{formatMoney(m.salePrice, m.currency, 2)}</dd></div>
              <div><dt className="text-xs text-ink-muted">Moneda</dt><dd className="text-ink">{currencyLabel(m.currency)}</dd></div>
              <div><dt className="text-xs text-ink-muted">Gastos adicionales registrados</dt><dd className="text-ink">{detail.additionalExpenses.length === 0 ? "Sin gastos registrados" : `${detail.additionalExpenses.length} registro(s)`}</dd></div>
              {canWrite && can('finance.movements.write') && <UnitCostForm motorcycleId={m.id} currency={m.currency} onSaved={load} />}
              {detail.saleOperation && <div className="space-y-1 rounded-lg border p-3 text-sm"><p className="font-medium">Venta {detail.saleOperation.saleNumber}</p><p>Precio acordado: {formatMoney(detail.saleOperation.finalPrice, detail.saleOperation.currency)}</p><p>Ganancia comercial bruta: {detail.saleOperation.grossProfit === null ? 'No calculable' : formatMoney(detail.saleOperation.grossProfit, detail.saleOperation.currency)}</p><p>Efectivamente cobrado: {formatMoney(detail.saleOperation.totalCollected, detail.saleOperation.currency)}</p></div>}
              {detail.additionalExpenses.map(cost => <div key={cost.id} className="rounded-lg bg-white p-3 text-sm"><p>{cost.description} · {formatMoney(cost.amount, cost.currency)}{cost.reversed ? ' · Revertido' : ''}</p><p className="text-xs text-ink-muted">{formatDate(cost.occurredAt)} · {cost.movementId ? 'Vinculado a un pago registrado' : 'Anotado sin pago asociado'}</p></div>)}
            </dl>
            <div className="rounded-lg border border-surface-border bg-surface-alt p-3 text-xs text-ink-muted">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <p>Los pagos de compra y venta se actualizan automáticamente. La ganancia de la venta es distinta del dinero efectivamente cobrado.</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <p className="text-sm text-ink-muted">Código interno de la moto: <strong className="text-ink">{m.internalCode}</strong></p>
      <section aria-label="Compras, pagos e historial de la moto"><div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><ReceiptText className="h-4 w-4" />Compras y movimientos vinculados</CardTitle>
            <CardDescription>Compras y pagos registrados para esta unidad.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle mb-2">Compras vinculadas</p>
              {purchases.length === 0 ? (
                <p className="text-sm text-ink-muted">Sin compras vinculadas.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {purchases.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border px-3 py-2">
                      <div>
                        <p className="font-medium text-ink">{p.description}</p>
                        <p className="text-xs text-ink-muted">{formatDate(p.purchaseDate)} · {displayLabel(p.status)}</p>
                      </div>
                      <span className="font-medium text-ink">{formatMoney(p.totalAmount, p.currency, 2)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-ink-subtle mb-2">Movimientos financieros vinculados</p>
              {financialMovements.length === 0 ? (
                <p className="text-sm text-ink-muted">Sin movimientos financieros vinculados.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {financialMovements.map((mv) => (
                    <li key={mv.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border px-3 py-2">
                      <div>
                        <p className="font-medium text-ink">{displayLabel(mv.type)}</p>
                        <p className="text-xs text-ink-muted">{formatDateTime(mv.occurredAt)} · {displayLabel(mv.direction)} · {displayLabel(mv.status)}</p>
                      </div>
                      <span className="font-medium text-ink">{formatMoney(mv.amount, mv.currency, 2)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Calendar className="h-4 w-4" />Historial de modificaciones</CardTitle>
            <CardDescription>Historial de cambios de esta moto.</CardDescription>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <EmptyState title="Sin historial" description="No hay eventos registrados para esta unidad." />
            ) : (
              <ol className="space-y-3">
                {history.map((h) => (
                  <li key={h.id} className="relative border-l border-surface-border pl-4">
                    <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand/60" />
                    <p className="text-sm font-medium text-ink">{actionLabel(h.action)}</p>
                    <p className="text-xs text-ink-muted">{h.summary}</p>
                    {h.action === "MOTORCYCLE_UPDATED" && historyChanges(h).map(({ label, value }) => (
                      <p key={label} className="break-words text-xs text-ink-muted">
                        <strong>{label}</strong> · {value}
                      </p>
                    ))}
                    <p className="mt-0.5 text-[11px] text-ink-subtle">{formatDateTime(h.createdAt)} · {h.actorName}</p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      </section>
      <MotorcycleFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        motorcycle={m}
        suppliers={suppliers}
        onSaved={() => {
          setNotice({ type: "success", message: "Moto actualizada correctamente." });
          load();
        }}
      />
    </div>
  );
}
