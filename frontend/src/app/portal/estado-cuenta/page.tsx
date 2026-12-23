"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, FileText, CalendarClock, CheckCircle2, LogOut, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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

        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <p className="flex items-center gap-2 font-medium">
            <Info className="h-4 w-4 shrink-0" />
            Acceso verificado · Información financiera todavía no disponible
          </p>
          <p className="mt-1 text-xs leading-5 text-amber-700">
            Tus datos personales son reales. Las secciones de operaciones, cuotas, pagos y deudas se habilitarán cuando se implementen los módulos financieros; no se muestran saldos demostrativos.
          </p>
        </div>

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Hola, {info?.firstName} {info?.lastName}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Código de cliente {info?.publicCode} · Registrado el {info ? formatDateTime(info.createdAt) : "—"}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Mis datos</CardTitle>
          </CardHeader>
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
              <CardTitle className="flex items-center gap-2 text-base">
                <FileText className="h-4 w-4 text-ink-muted" />
                Operaciones
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p>
              ) : summary?.sections.operations.length ? (
                <div className="space-y-2.5">
                  {summary.sections.operations.map((op) => (
                    <div key={op.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="text-sm font-medium text-ink">{op.saleNumber}</p>
                        <p className="text-xs text-ink-muted">{formatDate(op.saleDate)}</p>
                      </div>
                      <p className="text-sm font-semibold text-ink">{formatMoney(op.finalPrice, op.currency)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Todavía no hay operaciones disponibles"
                  description="El registro de ventas se incorporará en una etapa posterior."
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CalendarClock className="h-4 w-4 text-ink-muted" />
                Cuotas y próximos vencimientos
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p>
              ) : summary?.sections.installments.length ? (
                <div className="space-y-2.5">
                  {summary.sections.installments.slice(0, 5).map((inst) => (
                    <div key={inst.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="text-sm font-medium text-ink">Cuota {inst.number}</p>
                        <p className="text-xs text-ink-muted">Vence {formatDate(inst.dueDate)}</p>
                      </div>
                      <p className="text-sm font-semibold text-ink">{formatMoney(inst.totalAmount, inst.currency)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Sin cuotas disponibles"
                  description="Las cuotas y vencimientos se mostrarán cuando se implementen las financiaciones."
                  icon={<CheckCircle2 className="h-5 w-5" />}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pagos</CardTitle>
            </CardHeader>
            <CardContent>
              {loading ? (
                <p className="py-6 text-center text-sm text-ink-muted">Cargando…</p>
              ) : summary?.sections.payments.length ? (
                <div className="space-y-2.5">
                  {summary.sections.payments.map((pay) => (
                    <div key={pay.id} className="flex items-center justify-between gap-3 rounded-lg border border-surface-border p-3">
                      <div>
                        <p className="text-sm font-medium text-ink">{pay.receiptNumber}</p>
                        <p className="text-xs text-ink-muted">{formatDate(pay.paidAt)}</p>
                      </div>
                      <p className="text-sm font-semibold text-ink">{formatMoney(pay.amount, pay.currency)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyState
                  title="Sin pagos disponibles"
                  description="El historial de pagos se habilitará junto con el módulo de cobranzas."
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Deudas y saldos</CardTitle>
            </CardHeader>
            <CardContent>
              <EmptyState
                title="Información todavía no disponible"
                description="No se presentan saldos estimados hasta que los módulos financieros estén operativos."
              />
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
