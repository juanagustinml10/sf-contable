"use client";
import { AdditionalInfo } from '@/components/shared/additional-info';

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Pencil,
  KeyRound,
  Ban,
  Archive,
  RotateCcw,
  MessageCircle,
  ReceiptText,
  HandCoins,
  Bike,
  CalendarClock,
  RefreshCw,
  Info,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { AccessCodeBanner } from "@/components/shared/access-code-banner";
import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { formatDate, formatDateTime, formatMoney, whatsappUrl } from "@/lib/utils";
import { currencyLabel } from "@/lib/display-labels";
import type { ClientDetailResponse, ClientRow } from "@/types/entities";

export default function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const id = params.id;
  const { can } = useAdminAuth();
  const canWrite = can("clients.write");
  const canManageAccess = can("clients.manage_access");

  const [detail, setDetail] = useState<ClientDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [generatedCode, setGeneratedCode] = useState<{ code: string } | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<ClientDetailResponse>(`/clients/${id}`);
      setDetail(data);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo cargar la ficha." });
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  async function regenerateCode() {
    setBusy(true);
    setNotice(null);
    try {
      const data = await apiFetch<{ code: string }>(`/clients/${id}/access-code`, { method: "POST" });
      setGeneratedCode({ code: data.code });
      setNotice({ type: "success", message: "Código regenerado. Las sesiones anteriores fueron cerradas." });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo regenerar el código." });
    } finally {
      setBusy(false);
    }
  }

  async function revokeCode() {
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/clients/${id}/access-code/revoke`, { method: "POST" });
      setNotice({ type: "success", message: "Acceso al portal revocado." });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo revocar el acceso." });
    } finally {
      setBusy(false);
    }
  }

  async function archive() {
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/clients/${id}/archive`, { method: "POST" });
      setNotice({ type: "success", message: "Cliente archivado. Su historial permanece conservado y el acceso al portal fue revocado." });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo archivar el cliente." });
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    setNotice(null);
    try {
      await apiFetch(`/clients/${id}/restore`, { method: "POST" });
      setNotice({ type: "success", message: "Cliente reactivado. Regenerá su código si debe ingresar al portal." });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo reactivar el cliente." });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="py-12 text-center text-sm text-ink-muted">Cargando ficha del cliente…</p>;
  }
  if (!detail) {
    return (
      <div className="space-y-4">
        {notice && <StatusMessage type={notice.type} message={notice.message} />}
        <Button asChild variant="outline"><Link href="/clientes"><ArrowLeft className="h-4 w-4" />Volver a clientes</Link></Button>
      </div>
    );
  }

  const { client, totalsByCurrency, motorcycles, operations, nextDueDates, financialDataAvailable } = detail;
  const totals = totalsByCurrency[0]; // Las sumas se agrupan por moneda; sin mezcla ARS/USD.
  const fullName = `${client.firstName} ${client.lastName}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="sm" className="min-h-10">
          <Link href="/clientes"><ArrowLeft className="h-4 w-4" />Clientes</Link>
        </Button>
        <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      {generatedCode && (
        <AccessCodeBanner
          clientName={fullName}
          code={generatedCode.code}
          onDismiss={() => setGeneratedCode(null)}
        />
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-ink">{fullName}</h1>
            <Badge variant={client.status === "ACTIVE" ? "success" : "outline"}>
              {client.status === "ACTIVE" ? "Activo" : "Archivado"}
            </Badge>
            <Badge variant={client.accessCodeActive ? "brand" : "outline"}>
              {client.accessCodeActive ? "Portal activo" : "Sin acceso al portal"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            DNI {client.documentNumber} · Registrado el {formatDate(client.createdAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite && (
            <Button variant="outline" onClick={() => setEditOpen(true)} className="min-h-10">
              <Pencil className="h-4 w-4" />Editar datos
            </Button>
          )}
          {canWrite && (client.status === "ACTIVE" ? (
            <Button variant="outline" onClick={archive} disabled={busy} className="min-h-10">
              <Archive className="h-4 w-4" />Archivar
            </Button>
          ) : (
            <Button variant="outline" onClick={restore} disabled={busy} className="min-h-10">
              <RotateCcw className="h-4 w-4" />Reactivar
            </Button>
          ))}
        </div>
      </div>

      {/* Accesos rápidos */}
      <Card>
        <CardHeader>
          <CardTitle>Accesos rápidos</CardTitle>
          <CardDescription>Acciones frecuentes sobre este cliente.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            <Button asChild variant="outline" className="min-h-12 flex-col gap-1 py-2 text-xs">
              <Link href={`/ventas?accion=nueva&cliente=${client.id}`}>
                <ReceiptText className="h-4 w-4" />
                <span>Registrar venta</span>
              </Link>
            </Button>
            <Button asChild variant="outline" className="min-h-12 flex-col gap-1 py-2 text-xs">
              <Link href={`/cuotas-cobranzas?estado=PENDING&cliente=${encodeURIComponent(client.documentNumber)}`}>
                <HandCoins className="h-4 w-4" />
                <span>Cobrar cuota</span>
              </Link>
            </Button>
            {client.phone ? (
              <Button asChild variant="outline" className="min-h-12 flex-col gap-1 py-2 text-xs">
                <a href={whatsappUrl(client.phone, `Hola ${client.firstName}, te contacto de SF MOTOS.`)} target="_blank" rel="noopener noreferrer">
                  <MessageCircle className="h-4 w-4" />
                  <span>WhatsApp</span>
                </a>
              </Button>
            ) : (
              <Button variant="outline" disabled className="min-h-12 flex-col gap-1 py-2 text-xs">
                <MessageCircle className="h-4 w-4" />
                <span>WhatsApp</span>
                <span className="text-[10px]">Sin teléfono</span>
              </Button>
            )}
            {canWrite && (
              <Button variant="outline" onClick={() => setEditOpen(true)} className="min-h-12 flex-col gap-1 py-2 text-xs">
                <Pencil className="h-4 w-4" />
                <span>Editar datos</span>
              </Button>
            )}
            {canManageAccess && client.status === "ACTIVE" && (
              <Button variant="outline" onClick={regenerateCode} disabled={busy} className="min-h-12 flex-col gap-1 py-2 text-xs">
                <KeyRound className="h-4 w-4" />
                <span>{client.accessCodeActive ? "Regenerar código" : "Generar código"}</span>
              </Button>
            )}
          </div>
          {canManageAccess && client.status === "ACTIVE" && client.accessCodeActive && (
            <div className="mt-3">
              <Button variant="ghost" size="sm" onClick={revokeCode} disabled={busy} className="min-h-10 text-red-700">
                <Ban className="h-3.5 w-3.5" />Revocar código de acceso
              </Button>
            </div>
          )}
          {canManageAccess && client.status === "INACTIVE" && (
            <p className="mt-3 text-xs text-ink-muted">
              El acceso al portal está revocado mientras el cliente permanezca archivado. Reactivalo y generá un nuevo código si corresponde.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Datos personales</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y divide-surface-border text-sm">
              <DataRow label="Nombre" value={client.firstName} />
              <DataRow label="Apellido" value={client.lastName} />
              <DataRow label="DNI" value={client.documentNumber} />
              <DataRow label="Código interno del cliente (no es el acceso al portal)" value={client.publicCode} />
              <DataRow label="Teléfono" value={client.phone} />
              <DataRow label="Dirección" value={client.address} />
              <DataRow label="Correo" value={client.email ?? "—"} />
              <DataRow label="Fecha de registro" value={formatDateTime(client.createdAt)} />
              {client.archivedAt && <DataRow label="Fecha de archivado" value={formatDateTime(client.archivedAt)} />}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Resumen financiero</CardTitle>
            <CardDescription>
              Información calculada a partir de registros reales, agrupada por moneda.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!financialDataAvailable ? (
              <EmptyState
                title="Sin datos financieros registrados"
                 description="Las ventas y los pagos de este cliente aparecerán aquí cuando los registres."
                icon={<Info className="h-5 w-5" />}
              />
            ) : (
              <>
                {totalsByCurrency.length > 1 && (
                  <p className="text-xs text-ink-muted">Los importes se muestran separados por moneda para evitar sumas incorrectas.</p>
                )}
                <div className="space-y-3">
                  {totalsByCurrency.map((t) => (
                    <div key={t.currency} className="rounded-lg border border-surface-border p-4">
                      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-ink-subtle">{currencyLabel(t.currency)}</p>
                      <div className="grid grid-cols-2 gap-3 text-sm">
                        <SummaryCell label="Total abonado" value={formatMoney(t.totalPaid, t.currency)} />
                        <SummaryCell label="Saldo pendiente" value={formatMoney(t.pendingBalance, t.currency)} />
                        <SummaryCell label="Cuotas pagadas" value={String(t.paidInstallments)} />
                        <SummaryCell label="Cuotas pendientes" value={String(t.pendingInstallments)} />
                        <SummaryCell label="Cuotas vencidas" value={String(t.overdueInstallments)} />
                      </div>
                    </div>
                  ))}
                </div>
                {totals && (
                  <p className="text-xs text-ink-subtle">
                    Importes registrados para este cliente, separados por moneda.
                  </p>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <section aria-label="Historial de compras y pagos" className="space-y-4"><h2 className="text-lg font-semibold">Historial de compras y pagos</h2>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bike className="h-4 w-4 text-ink-muted" />Motos del cliente
          </CardTitle>
        </CardHeader>
        <CardContent>
          {motorcycles.length === 0 ? (
            <EmptyState
              title="Sin motos registradas"
              description="Las motos vendidas a este cliente aparecerán aquí."
            />
          ) : (
            <div className="space-y-2.5">
              {motorcycles.map((m) => (
                <div key={m.saleId} className="flex flex-col gap-1 rounded-lg border border-surface-border p-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium text-ink">
                      {m.motorcycle ? `${m.motorcycle.brand} ${m.motorcycle.model}` : m.saleNumber}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {m.saleNumber} · {formatDate(m.saleDate)}
                      {m.motorcycle?.plate ? ` · ${m.motorcycle.plate}` : ""}
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-ink">{formatMoney(m.finalPrice, m.currency)}</p>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Historial de operaciones</CardTitle>
            <CardDescription>Ventas y pagos efectivamente registrados.</CardDescription>
          </CardHeader>
          <CardContent>
            {operations.length === 0 ? (
              <EmptyState
                title="Sin operaciones registradas"
                description="No hay ventas ni pagos cargados para este cliente."
              />
            ) : (
              <div className="space-y-2.5">
                {operations.map((op) => (
                  <div key={`${op.kind}-${op.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink">{op.description}</p>
                      <p className="text-xs text-ink-muted">{op.number} · {formatDate(op.date)}</p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold text-ink">{formatMoney(op.amount, op.currency)}</p>
                  </div>
                ))}
              </div>
            )}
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
                title="Sin vencimientos próximos"
                description="Las cuotas aparecerán aquí al registrar financiaciones."
              />
            ) : (
              <div className="space-y-2.5">
                {nextDueDates.map((d) => (
                  <div key={d.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                    <div>
                      <p className="text-sm font-medium text-ink">Cuota {d.number} · {d.saleNumber}</p>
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

      </section>
      <ClientFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        client={client}
        onSaved={() => {
          setNotice({ type: "success", message: "Datos del cliente actualizados." });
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

function SummaryCell({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold text-ink">{value}</p>
    </div>
  );
}
