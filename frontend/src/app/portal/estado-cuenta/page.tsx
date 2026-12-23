"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileText, CalendarClock, CheckCircle2, LogOut, DollarSign } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { ClientGuard } from "@/components/auth/route-guards";
import { useClientAuth } from "@/components/auth/auth-provider";
import { apiFetch } from "@/lib/api";
import type { ClientPortalSummary, ClientSessionInfo } from "@/types/auth";

function PortalContent() {
  const router = useRouter();
  const { client, logout } = useClientAuth();
  const [me, setMe] = useState<ClientSessionInfo | null>(client);
  const [summary, setSummary] = useState<ClientPortalSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [meData, summaryData] = await Promise.all([
        apiFetch<{ client: ClientSessionInfo }>("/client-auth/me"),
        apiFetch<ClientPortalSummary>("/client-auth/summary"),
      ]);
      setMe(meData.client);
      setSummary(summaryData);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la información de tu cuenta.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleLogout() {
    await logout();
    router.replace("/acceso?modo=cliente");
  }

  const info = me ?? client;
  const ops = summary?.sections.operations ?? [];
  const installments = summary?.sections.installments ?? [];
  const payments = summary?.sections.payments ?? [];
  const debts = summary?.sections.debts ?? [];

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <header className="border-b border-surface-border bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="relative h-10 w-10 overflow-hidden rounded-lg border border-surface-border bg-white">
              <Image src="/logo-sf-motos.jpeg" alt="SF MOTOS" fill className="object-contain p-0.5" sizes="40px" />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink">SF MOTOS</p>
              <p className="text-[11px] text-ink-muted">Portal de clientes</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/acceso" className="hidden items-center gap-2 rounded-lg px-3 py-2 text-sm text-ink-muted hover:bg-gray-50 hover:text-ink sm:inline-flex">
              <ArrowLeft className="h-4 w-4" />
              Inicio
            </Link>
            <Button variant="outline" size="sm" onClick={handleLogout} className="min-h-10">
              <LogOut className="h-4 w-4" />
              Salir
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        {error && <StatusMessage type="error" message={error} />}

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Hola, {info?.firstName} {info?.lastName}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Código de cliente {info?.publicCode} · Registrado el {info ? formatDateTime(info.createdAt) : "—"}
          </p>
        </div>

        <Card>
          <CardHeader><CardTitle>Mis datos</CardTitle></CardHeader>
          <CardContent>
            <dl className="divide-y divide-surface-border text-sm">
              <DataRow label="Nombre" value={info?.firstName ?? "—"} />
              <DataRow label="Apellido" value={info?.lastName ?? "—"} />
              <DataRow label="DNI" value={info?.documentNumber ?? "—"} />
              <DataRow label="Teléfono" value={info?.phone ?? "—"} />
              <DataRow label="Dirección" value={info?.address ?? "—"} />
            </dl>
          </CardContent>
        </Card>

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><FileText className="h-4 w-4 text-ink-muted" />Operaciones</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p> : ops.length ? (
                <div className="space-y-2.5">
                  {ops.map((op) => (
                    <div key={op.id} className="rounded-lg border border-surface-border p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-ink">{op.saleNumber} · {op.motorcycle ? `${op.motorcycle.brand} ${op.motorcycle.model}` : "Moto"}</p>
                          <p className="text-xs text-ink-muted">{formatDate(op.saleDate)} · {op.type === "CASH" ? "Contado" : "Financiado"}</p>
                        </div>
                        <Badge variant={op.balance <= 0 ? "success" : "warning"}>{op.balance <= 0 ? "Pagada" : "Con saldo"}</Badge>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
                        <div><p className="text-ink-muted">Total</p><p className="font-medium text-ink">{formatMoney(op.finalPrice, op.currency)}</p></div>
                        <div><p className="text-ink-muted">Abonado</p><p className="font-medium text-ink">{formatMoney(op.totalPaid, op.currency)}</p></div>
                        <div><p className="text-ink-muted">Saldo</p><p className="font-medium text-ink">{formatMoney(op.balance, op.currency)}</p></div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Todavía no hay operaciones" description="Cuando se registre una compra a tu nombre, aparecerá aquí." />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-4 w-4 text-ink-muted" />Cuotas y vencimientos</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p> : installments.length ? (
                <div className="space-y-2.5">
                  {installments.slice(0, 8).map((inst) => (
                    <div key={inst.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="text-sm font-medium text-ink">Cuota {inst.number} · {inst.saleNumber}</p>
                        <p className="text-xs text-ink-muted">Vence {formatDate(inst.dueDate)}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-semibold text-ink">{formatMoney(inst.balance, inst.currency)}</p>
                        <p className="text-[11px] text-ink-muted">{inst.status === "PAID" ? "Pagada" : inst.status === "PARTIALLY_PAID" ? "Parcial" : inst.status === "OVERDUE" ? "Vencida" : "Pendiente"}</p>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Sin cuotas" description="Las cuotas y vencimientos se mostrarán cuando tengas una financiación." icon={<CheckCircle2 className="h-5 w-5" />} />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><DollarSign className="h-4 w-4 text-ink-muted" />Pagos</CardTitle></CardHeader>
            <CardContent>
              {loading ? <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p> : payments.length ? (
                <div className="space-y-2.5">
                  {payments.map((pay) => (
                    <div key={pay.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="text-sm font-medium text-ink">{pay.receiptNumber} {pay.sale?.saleNumber ? `· ${pay.sale.saleNumber}` : ""}</p>
                        <p className="text-xs text-ink-muted">{formatDate(pay.paidAt)} · {pay.status === "PENDING_COLLECTION" ? "Pendiente de acreditación" : "Acreditado"}</p>
                      </div>
                      <p className="text-sm font-semibold text-ink">{formatMoney(pay.amount, pay.currency)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Sin pagos registrados" description="Los pagos aparecerán aquí cuando se registren." />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Deudas y saldos</CardTitle></CardHeader>
            <CardContent>
              {loading ? <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p> : debts.length ? (
                <div className="space-y-2.5">
                  {debts.map((d) => (
                    <div key={d.installmentId} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="text-sm font-medium text-ink">{d.saleNumber} · Cuota {d.number}</p>
                        <p className="text-xs text-ink-muted">Vence {formatDate(d.dueDate)}</p>
                      </div>
                      <p className="text-sm font-semibold text-ink">{formatMoney(d.balance, d.currency)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState title="Sin deudas pendientes" description="No tenés cuotas pendientes al día de hoy." icon={<CheckCircle2 className="h-5 w-5" />} />
              )}
            </CardContent>
          </Card>
        </div>
      </main>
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

export default function EstadoCuentaPage() {
  return (
    <ClientGuard>
      <PortalContent />
    </ClientGuard>
  );
}
