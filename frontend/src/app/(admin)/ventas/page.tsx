"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Search, Eye, X, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { apiFetch } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/utils";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { AccountSelect, useOperationKey } from "@/components/finance/account-select";
import { AdditionalInfo } from '@/components/shared/additional-info';
import { useQuickAction } from '@/lib/use-quick-action';
import { useSearchParams } from 'next/navigation';
import { currencyLabel, displayLabel } from '@/lib/display-labels';

type SaleRow = {
  id: string; saleNumber: string; saleDate: string; type: "CASH" | "FINANCED"; status: string; currency: "ARS" | "USD";
  listPrice: number; finalPrice: number; totalCollected: number; totalPendingCollection: number; balance: number; isFullyPaid: boolean;
  client: { id: string; firstName: string; lastName: string; documentNumber: string };
  motorcycle: { id: string; internalCode: string; brand: string; model: string; year: number | null };
};
type Paginated<T> = { items: T[]; total: number; page: number; limit: number; totalPages: number };
type OptionClient = { id: string; publicCode: string; firstName: string; lastName: string; documentNumber: string };
type OptionMoto = { id: string; internalCode: string; brand: string; model: string; year: number | null; plate: string | null; salePrice: number; purchasePrice: number | null; currency: "ARS" | "USD"; condition: string };
type SaleDetail = any;

function emptyInstallments(count: number, firstDueDate: string, financedAmount: number) {
  if (count < 1 || financedAmount <= 0) return [] as Array<{ number: number; dueDate: string; amount: string }>;
  const base = Math.floor((financedAmount / count) * 100) / 100;
  const rows = Array.from({ length: count }, (_, i) => ({ number: i + 1, dueDate: "", amount: base.toFixed(2) }));
  let assigned = base * count;
  const remainder = Number((financedAmount - assigned).toFixed(2));
  rows[rows.length - 1].amount = (base + remainder).toFixed(2);
  // set dates monthly
  if (firstDueDate) {
    const d = new Date(firstDueDate + "T00:00:00");
    for (let i = 0; i < rows.length; i++) {
      const nd = new Date(d);
      nd.setMonth(nd.getMonth() + i);
      rows[i].dueDate = nd.toISOString().slice(0, 10);
    }
  }
  return rows;
}

export default function VentasPage() {
  const { can } = useAdminAuth();
  const canWrite = can("sales.write");
  const canCreateSale = canWrite && can("finance.movements.write") && can('finance.accounts.read');
  const [items, setItems] = useState<SaleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [search, setSearch] = useState(""); const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState("ALL"); const [type, setType] = useState("ALL");
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0); const [totalPages, setTotalPages] = useState(1);
  const [open, setOpen] = useState(false);
  useQuickAction('nueva', () => setOpen(true), canCreateSale);
  const routeQuery = useSearchParams();
  const requestedClientId = routeQuery.get('cliente');
  const requestedSale = routeQuery.get('venta');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SaleDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "10" });
      if (appliedSearch) params.set("q", appliedSearch);
      if (status !== "ALL") params.set("status", status);
      if (type !== "ALL") params.set("type", type);
      const data = await apiFetch<Paginated<SaleRow>>(`/sales?${params.toString()}`);
      setItems(data.items); setTotal(data.total); setTotalPages(data.totalPages);
    } catch (e) { setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudieron cargar las ventas." }); }
    finally { setLoading(false); }
  }, [page, appliedSearch, status, type]);
  useEffect(() => { load(); }, [load]);

  async function openDetail(id: string) {
    setDetailId(id); setDetail(null); setDetailLoading(true);
    try { setDetail(await apiFetch<SaleDetail>(`/sales/${id}`)); }
    catch (e) { setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo cargar la venta." }); }
    finally { setDetailLoading(false); }
  }
  useEffect(() => { if (requestedSale) void openDetail(requestedSale); }, [requestedSale]);

  async function cancelSale(id: string) {
    const reason = window.prompt("Motivo de anulación (opcional):") ?? undefined;
    if (reason === undefined) return;
    try {
      await apiFetch(`/sales/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason: reason || null }) });
      setNotice({ type: "success", message: "Venta anulada." });
      await load(); if (detailId === id) await openDetail(id);
    } catch (e) { setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo anular la venta." }); }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Ventas</h1>
          <p className="mt-1 text-sm text-ink-muted">Registro de ventas, financiaciones y estado de cobro.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10"><RefreshCw className="h-4 w-4" /></Button>
          {canCreateSale && <Button onClick={() => setOpen(true)} className="flex-1 sm:flex-none"><Plus className="h-4 w-4" />Nueva venta</Button>}
        </div>
      </div>
      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <Card>
        <CardHeader><CardTitle>Buscar ventas</CardTitle><CardDescription>Por cliente, DNI, moto o número de venta.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); setPage(1); setAppliedSearch(search.trim()); }} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cliente, DNI, moto o VTA-..." className="pl-9" />
              </div>
              <Button type="submit" className="min-h-11">Buscar</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm text-ink">
                <option value="ALL">Todos los estados</option><option value="CONFIRMED">Confirmadas</option><option value="CANCELLED">Anuladas</option>
              </select>
              <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm text-ink">
                <option value="ALL">Contado y financiado</option><option value="CASH">Contado</option><option value="FINANCED">Financiado</option>
              </select>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Listado de ventas</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {loading ? <p className="py-8 text-center text-sm text-ink-muted">Cargando ventas…</p> : items.length === 0 ? (
            <EmptyState title="No hay ventas para mostrar" description="Registrá una venta para comenzar." />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {items.map((s) => (
                  <div key={s.id} className="rounded-lg border border-surface-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-ink">{s.saleNumber}</p>
                        <p className="text-xs text-ink-muted">{s.client.lastName}, {s.client.firstName}</p>
                        <p className="text-xs text-ink-muted">{s.motorcycle.brand} {s.motorcycle.model}</p>
                      </div>
                      <Badge variant={s.status === "CANCELLED" ? "outline" : s.isFullyPaid ? "success" : "warning"}>{s.status === "CANCELLED" ? "Anulada" : s.isFullyPaid ? "Pagada" : "Saldo pendiente"}</Badge>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div><p className="text-ink-muted">Fecha</p><p className="font-medium">{formatDate(s.saleDate)}</p></div>
                      <div><p className="text-ink-muted">Final</p><p className="font-medium">{formatMoney(s.finalPrice, s.currency)}</p></div>
                      <div><p className="text-ink-muted">Cobrado</p><p className="font-medium">{formatMoney(s.totalCollected, s.currency)}</p></div>
                      <div><p className="text-ink-muted">Saldo</p><p className="font-medium">{formatMoney(s.balance, s.currency)}</p></div>
                    </div>
                    <div className="mt-3"><Button variant="outline" size="sm" className="min-h-10" onClick={() => openDetail(s.id)}><Eye className="h-3.5 w-3.5" />Ver detalle</Button></div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[980px] text-sm">
                  <thead><tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                    <th className="pb-3 pr-3 font-medium">Venta</th><th className="pb-3 pr-3 font-medium">Cliente</th><th className="pb-3 pr-3 font-medium">Moto</th><th className="pb-3 pr-3 font-medium">Fecha</th><th className="pb-3 pr-3 font-medium">Modalidad</th><th className="pb-3 pr-3 font-medium">Final</th><th className="pb-3 pr-3 font-medium">Cobrado</th><th className="pb-3 pr-3 font-medium">Saldo</th><th className="pb-3 pr-3 font-medium">Estado</th><th className="pb-3 text-right font-medium">Acciones</th>
                  </tr></thead>
                  <tbody>
                    {items.map((s) => (
                      <tr key={s.id} className="border-b border-surface-border last:border-0">
                        <td className="py-3 pr-3 font-medium text-ink">{s.saleNumber}</td>
                        <td className="py-3 pr-3 text-ink-muted">{s.client.lastName}, {s.client.firstName}</td>
                        <td className="py-3 pr-3 text-ink-muted">{s.motorcycle.brand} {s.motorcycle.model}</td>
                        <td className="py-3 pr-3 text-ink-muted whitespace-nowrap">{formatDate(s.saleDate)}</td>
                        <td className="py-3 pr-3 text-ink-muted">{s.type === "CASH" ? "Contado" : "Financiado"}</td>
                        <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(s.finalPrice, s.currency)}</td>
                        <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(s.totalCollected, s.currency)}</td>
                        <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(s.balance, s.currency)}</td>
                        <td className="py-3 pr-3"><Badge variant={s.status === "CANCELLED" ? "outline" : s.isFullyPaid ? "success" : "warning"}>{s.status === "CANCELLED" ? "Anulada" : s.isFullyPaid ? "Pagada" : "Pendiente"}</Badge></td>
                        <td className="py-3 text-right"><Button variant="outline" size="sm" onClick={() => openDetail(s.id)}>Ver</Button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <CreateSaleDialog open={open} onOpenChange={setOpen} initialClientId={requestedClientId} onSaved={async (sale) => { setOpen(false); setNotice({ type: "success", message: `Venta ${sale.sale.saleNumber} registrada.` }); setPage(1); await load(); setDetailId(sale.sale.id); setDetail(sale); }} />

      <Dialog open={!!detailId} onOpenChange={(v) => { if (!v) { setDetailId(null); setDetail(null); } }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{detail?.sale?.saleNumber ? `Venta ${detail.sale.saleNumber}` : "Detalle de venta"}</DialogTitle>
            <DialogDescription>Información de la operación, cuotas y pagos registrados.</DialogDescription>
          </DialogHeader>
          {detailLoading && <p className="text-sm text-ink-muted">Cargando detalle…</p>}
          {detail && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
                <Info label="Cliente" value={`${detail.client.lastName}, ${detail.client.firstName}`} />
                <Info label="Moto" value={`${detail.motorcycle.brand} ${detail.motorcycle.model}`} />
                <Info label="Fecha" value={formatDate(detail.sale.saleDate)} />
                <Info label="Modalidad" value={detail.sale.type === "CASH" ? "Contado" : "Financiada"} />
                <Info label="Precio referencia" value={formatMoney(detail.pricing.listPrice, detail.sale.currency)} />
                <Info label="Precio final" value={formatMoney(detail.pricing.finalPrice, detail.sale.currency)} />
                <Info label="Cobrado" value={formatMoney(detail.totals.totalCollected, detail.sale.currency)} />
                <Info label="Saldo" value={formatMoney(detail.totals.balance, detail.sale.currency)} />
              </div>
              {detail.pricing.costWarning && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 flex gap-2"><AlertTriangle className="h-4 w-4 mt-0.5" />El precio final es inferior al costo de adquisición conocido.</div>}
              <p className="text-xs text-ink-muted">Ganancia comercial bruta: {detail.pricing.grossProfit === null ? 'No calculable: costo desconocido o monedas no comparables' : formatMoney(detail.pricing.grossProfit, detail.sale.currency)}. No equivale al dinero cobrado.</p>
              {detail.sale.status === "CANCELLED" && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">Venta anulada. {detail.sale.cancelReason ? `Motivo: ${detail.sale.cancelReason}` : ""}</div>}

              {detail.installments?.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-ink mb-2">Cuotas</h3>
                  <div className="space-y-2 sm:hidden">{detail.installments.map((i: any) => <div key={i.id} className="rounded-xl bg-surface-alt p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>Cuota {i.number}</strong><span>{displayLabel(i.status)}</span></div><p className="mt-1 text-xs text-ink-muted">Vence {formatDate(i.dueDate)}</p><p className="mt-2">Saldo {formatMoney(i.balance, i.currency)} · Abonado {formatMoney(i.paidAmount, i.currency)}</p></div>)}</div>
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full min-w-[640px] text-sm">
                      <thead><tr className="border-b text-left text-xs text-ink-subtle"><th className="pb-2 pr-2">#</th><th className="pb-2 pr-2">Vence</th><th className="pb-2 pr-2">Importe</th><th className="pb-2 pr-2">Abonado</th><th className="pb-2 pr-2">Saldo</th><th className="pb-2">Estado</th></tr></thead>
                      <tbody>{detail.installments.map((i: any) => (<tr key={i.id} className="border-b last:border-0"><td className="py-2 pr-2">{i.number}</td><td className="py-2 pr-2">{formatDate(i.dueDate)}</td><td className="py-2 pr-2">{formatMoney(i.totalAmount, i.currency)}</td><td className="py-2 pr-2">{formatMoney(i.paidAmount, i.currency)}</td><td className="py-2 pr-2">{formatMoney(i.balance, i.currency)}</td><td className="py-2">{i.status === "PAID" ? "Pagada" : i.status === "PARTIALLY_PAID" ? "Parcial" : i.status === "OVERDUE" ? "Vencida" : i.status === "CANCELED" ? "Anulada" : "Pendiente"}</td></tr>))}</tbody>
                    </table>
                  </div>
                </div>
              )}

              <div>
                <h3 className="text-sm font-semibold text-ink mb-2">Pagos</h3>
                {detail.payments?.length ? (
                  <div className="space-y-2">
                    {detail.payments.map((p: any) => (
                      <div key={p.id} className="rounded-lg border border-surface-border p-3 text-sm flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-medium text-ink">{p.receiptNumber} · {formatMoney(p.amount, p.currency)}</p>
                          <p className="text-xs text-ink-muted">{formatDate(p.paidAt)} · {displayLabel(p.method)} · {p.status === "CONFIRMED" ? "Cobrado" : p.status === "PENDING_COLLECTION" ? "Pendiente de acreditación" : "Anulado"} {p.reference ? `· Comprobante: ${p.reference}` : ""}</p>
                          {p.check && <p className="text-xs text-ink-muted">Cheque {p.check.number} · {p.check.bankName || "Banco sin indicar"} · vence {formatDate(p.check.dueDate)} · {displayLabel(p.check.status)}</p>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {p.proofUrl && <a className="text-xs text-brand underline" href={`/api${p.proofUrl}`} target="_blank" rel="noreferrer">Comprobante</a>}
                          {p.check?.photoUrl && <a className="text-xs text-brand underline" href={`/api${p.check.photoUrl}`} target="_blank" rel="noreferrer">Foto cheque</a>}
                          {canCreateSale && can('finance.checks.write') && p.status === "PENDING_COLLECTION" && <ConfirmCheck payment={p} onDone={async () => { await openDetail(detail.sale.id); await load(); }} onError={message => setNotice({ type: 'error', message })} />}
                          {canWrite && can('finance.checks.write') && p.check && p.status !== 'VOIDED' && <Button size="sm" variant="outline" onClick={async () => { const reason = window.prompt('Motivo de rechazo del cheque:'); if (!reason?.trim()) return; try { await apiFetch(`/finance/checks/${p.check.id}/status`, { method: 'POST', body: JSON.stringify({ status: 'REJECTED', reason }) }); await openDetail(detail.sale.id); await load(); } catch (e: any) { setNotice({ type: 'error', message: e.message }); } }}>Rechazar cheque</Button>}
                          {canWrite && can('finance.movements.write') && p.status !== "VOIDED" && <Button size="sm" variant="ghost" onClick={async () => { const reason = window.prompt("Motivo de anulación/reversión:") ?? undefined; if (reason === undefined) return; try { await apiFetch(`/sales/payments/${p.id}/void`, { method: "POST", body: JSON.stringify({ reason: reason || null }) }); await openDetail(detail.sale.id); await load(); } catch (e: any) { setNotice({ type: "error", message: e.message }); } }}>Anular</Button>}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : <p className="text-sm text-ink-muted">No hay pagos registrados.</p>}
              </div>

              <div className="flex flex-wrap gap-2">
                {canCreateSale && detail.sale.status === "CONFIRMED" && <RegisterPaymentButton sale={detail} onDone={async () => { await openDetail(detail.sale.id); await load(); }} onError={(m) => setNotice({ type: "error", message: m })} />}
                {canWrite && detail.sale.status === "CONFIRMED" && detail.payments.every((p: any) => p.status === "VOIDED") && (
                  <Button variant="outline" onClick={() => cancelSale(detail.sale.id)}>Anular venta</Button>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs text-ink-muted">{label}</p><p className="font-medium text-ink">{value}</p></div>;
}

function ConfirmCheck({ payment, onDone, onError }: { payment: any; onDone: () => Promise<void>; onError: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [saving, setSaving] = useState(false);
  const keyed = useOperationKey(open);
  return <><Button size="sm" variant="outline" onClick={() => setOpen(true)}>Confirmar cobro</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Acreditar cheque</DialogTitle><DialogDescription>{formatMoney(payment.amount, payment.currency)} · Se trasladará de cartera a banco y se confirmará la cobranza una sola vez.</DialogDescription></DialogHeader><AccountSelect value={accountId} onChange={setAccountId} currency={payment.currency} method="BANK_TRANSFER" /><Button disabled={!accountId || saving} onClick={async () => { setSaving(true); try { await apiFetch(`/sales/payments/${payment.id}/confirm-collection`, { method: 'POST', body: JSON.stringify(keyed({ accountId })) }); setOpen(false); await onDone(); } catch (e: any) { onError(e.message); } finally { setSaving(false); } }}>Confirmar acreditación</Button></DialogContent></Dialog></>;
}
// Continue in next chunk by appending components
// (components below)

function CreateSaleDialog({ open, onOpenChange, onSaved, initialClientId }: { open: boolean; onOpenChange: (v: boolean) => void; onSaved: (sale: any) => void; initialClientId?: string | null }) {
  const [cashAccount, setCashAccount] = useState("");
  const [dpAccount, setDpAccount] = useState("");
  const keyed = useOperationKey(open);
  const [options, setOptions] = useState<{ clients: OptionClient[]; motorcycles: OptionMoto[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [motorcycleId, setMotorcycleId] = useState("");
  const [type, setType] = useState<"CASH" | "FINANCED">("CASH");
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [finalPrice, setFinalPrice] = useState("");
  const [notes, setNotes] = useState("");
  const [downPayment, setDownPayment] = useState("0");
  const [installmentsCount, setInstallmentsCount] = useState("1");
  const [firstDueDate, setFirstDueDate] = useState("");
  const [plan, setPlan] = useState<Array<{ number: number; dueDate: string; amount: string }>>([]);
  // cash payment
  const [cashAmount, setCashAmount] = useState("");
  const [cashMethod, setCashMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHECK">("CASH");
  const [cashPaidAt, setCashPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [cashRef, setCashRef] = useState("");
  const [cashProof, setCashProof] = useState("");
  const [checkNumber, setCheckNumber] = useState(""); const [checkBank, setCheckBank] = useState(""); const [checkDueDate, setCheckDueDate] = useState(""); const [checkPhoto, setCheckPhoto] = useState("");
  // down payment collection
  const [collectDownPayment, setCollectDownPayment] = useState(false);
  const [dpMethod, setDpMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHECK">("CASH");
  const [dpPaidAt, setDpPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [dpRef, setDpRef] = useState(""); const [dpProof, setDpProof] = useState("");
  const [dpCheckNumber, setDpCheckNumber] = useState(""); const [dpCheckBank, setDpCheckBank] = useState(""); const [dpCheckDueDate, setDpCheckDueDate] = useState(""); const [dpCheckPhoto, setDpCheckPhoto] = useState("");

  useEffect(() => {
    if (!open) return;
    setClientId(initialClientId || ''); setMotorcycleId(''); setType('CASH'); setFinalPrice(''); setNotes(''); setDownPayment('0'); setPlan([]); setCashAmount(''); setCashAccount(''); setDpAccount(''); setCashMethod('CASH'); setDpMethod('CASH'); setCollectDownPayment(false); setCashRef(''); setCashProof(''); setCheckNumber(''); setCheckBank(''); setCheckPhoto(''); setDpCheckNumber(''); setDpCheckBank(''); setDpCheckPhoto('');
    setLoading(true); setError(null);
    apiFetch<{ clients: OptionClient[]; motorcycles: OptionMoto[] }>("/sales/options")
      .then((d) => setOptions(d))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [open, initialClientId]);

  const selectedMoto = useMemo(() => options?.motorcycles.find((m) => m.id === motorcycleId) || null, [options, motorcycleId]);
  useEffect(() => { if (selectedMoto) { setFinalPrice(String(selectedMoto.salePrice)); setCashAmount(String(selectedMoto.salePrice)); } }, [selectedMoto]);

  const financedAmount = useMemo(() => {
    const fp = Number(finalPrice || 0); const dp = Number(downPayment || 0);
    return Math.max(0, Number((fp - dp).toFixed(2)));
  }, [finalPrice, downPayment]);

  function generatePlan() {
    const count = Math.max(1, Number(installmentsCount || 1));
    setPlan(emptyInstallments(count, firstDueDate, financedAmount));
  }

  // El plan de cuotas iguales se prepara automáticamente al elegir financiación.
  useEffect(() => {
    if (type !== 'FINANCED' || !firstDueDate || financedAmount <= 0) return;
    const count = Math.max(1, Number(installmentsCount || 1));
    setPlan(emptyInstallments(count, firstDueDate, financedAmount));
  }, [type, installmentsCount, firstDueDate, financedAmount]);

  const planTotal = useMemo(() => Number(plan.reduce((acc, r) => acc + Number(r.amount || 0), 0).toFixed(2)), [plan]);
  const planDiff = Number((planTotal - financedAmount).toFixed(2));
  const belowCost = selectedMoto?.purchasePrice != null && finalPrice !== "" && Number(finalPrice) < selectedMoto.purchasePrice;

  async function onFile(file: File | null, setter: (v: string) => void) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setter(String(reader.result || ""));
    reader.readAsDataURL(file);
  }

  async function submit() {
    setError(null);
    if (!clientId || !motorcycleId) { setError("Seleccioná cliente y moto."); return; }
    if (!finalPrice || Number(finalPrice) <= 0) { setError("Ingresá un precio final válido."); return; }
    try {
      setSaving(true);
      const payload: any = {
        clientId, motorcycleId, type, currency: selectedMoto?.currency || "ARS", finalPrice, saleDate, notes: notes || null,
      };
      if (type === "CASH") {
        if (cashAmount && Number(cashAmount) > 0) {
          payload.cashPayment = {
            accountId: cashAccount,
            method: cashMethod, currency: selectedMoto?.currency || "ARS", amount: cashAmount, paidAt: cashPaidAt, reference: cashRef || null, notes: null,
            ...(cashMethod === "BANK_TRANSFER" ? { proofData: cashProof || undefined } : {}),
            ...(cashMethod === "CHECK" ? { checkNumber, checkBank, checkDueDate, checkPhotoData: checkPhoto || undefined } : {}),
          };
        }
      } else {
        payload.downPayment = downPayment || "0";
        if (plan.length < 1) { setError("Generá o cargá el plan de cuotas."); return; }
        payload.installments = plan.map((p) => ({ number: p.number, dueDate: p.dueDate, amount: p.amount }));
        if (collectDownPayment && Number(downPayment) > 0) {
          payload.downPaymentPayment = {
            accountId: dpAccount,
            method: dpMethod, currency: selectedMoto?.currency || "ARS", amount: downPayment, paidAt: dpPaidAt, reference: dpRef || null, notes: null,
            ...(dpMethod === "BANK_TRANSFER" ? { proofData: dpProof || undefined } : {}),
            ...(dpMethod === "CHECK" ? { checkNumber: dpCheckNumber, checkBank: dpCheckBank, checkDueDate: dpCheckDueDate, checkPhotoData: dpCheckPhoto || undefined } : {}),
          };
        }
      }
      const sale = await apiFetch<any>("/sales", { method: "POST", body: JSON.stringify(keyed(payload)) });
      onSaved(sale);
    } catch (e: any) { setError(e.message || "No se pudo registrar la venta."); }
    finally { setSaving(false); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nueva venta</DialogTitle>
          <DialogDescription>Registrá una venta de contado o financiada. El precio final no modifica el catálogo.</DialogDescription>
        </DialogHeader>
        {loading ? <p className="text-sm text-ink-muted">Cargando opciones…</p> : (
          <div className="space-y-4">
            {error && <StatusMessage type="error" message={error} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="sale-client">Cliente</Label>
                <select id="sale-client" value={clientId} onChange={(e) => setClientId(e.target.value)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm">
                  <option value="">Seleccionar cliente</option>
                  {options?.clients.map((c) => <option key={c.id} value={c.id}>{c.lastName}, {c.firstName} · DNI {c.documentNumber}</option>)}
                </select>
              </div>
              <div className="space-y-1.5"><Label htmlFor="sale-motorcycle">Moto disponible</Label>
                <select id="sale-motorcycle" value={motorcycleId} onChange={(e) => setMotorcycleId(e.target.value)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm">
                  <option value="">Seleccionar moto</option>
                  {options?.motorcycles.map((m) => <option key={m.id} value={m.id}>{m.brand} {m.model} {m.year || ""} ({currencyLabel(m.currency)} {m.salePrice})</option>)}
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label htmlFor="sale-price">Precio final acordado</Label><Input id="sale-price" type="number" min="0" step="0.01" value={finalPrice} onChange={(e) => { setFinalPrice(e.target.value); if (type === 'CASH') setCashAmount(e.target.value); }} /></div>
              <div className="space-y-1.5"><Label htmlFor="sale-type">Modalidad</Label>
                <select id="sale-type" value={type} onChange={(e) => {
                  const next = e.target.value as 'CASH' | 'FINANCED';
                  setType(next);
                  if (next === 'FINANCED' && !firstDueDate) setFirstDueDate(new Date().toISOString().slice(0, 10));
                  if (next === 'CASH') setPlan([]);
                }} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm">
                  <option value="CASH">Contado</option><option value="FINANCED">Financiado</option>
                </select>
              </div>
            </div>
            {belowCost && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">El precio final es inferior al costo conocido. La venta no se bloquea, pero quedará registrada la diferencia.</div>}

            {type === "CASH" && (
              <div className="rounded-lg border border-surface-border p-4 space-y-3">
                <h3 className="text-sm font-semibold text-ink">¿Cómo te pagan?</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5"><Label>Importe abonado</Label><Input type="number" min="0" step="0.01" value={cashAmount} onChange={(e) => setCashAmount(e.target.value)} /></div>
                  <div className="space-y-1.5"><Label>Medio</Label>
                    <select value={cashMethod} onChange={(e) => setCashMethod(e.target.value as any)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm">
                      <option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Transferencia bancaria</option><option value="CHECK">Cheque</option>
                    </select>
                  </div>
                </div>
                <AccountSelect autoSelect value={cashAccount} onChange={setCashAccount} currency={selectedMoto?.currency || 'ARS'} method={cashMethod} />
                {cashMethod === "BANK_TRANSFER" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label>Referencia</Label><Input value={cashRef} onChange={(e) => setCashRef(e.target.value)} placeholder="Comprobante / operación" /></div>
                    <div className="space-y-1.5"><Label>Comprobante (foto/PDF)</Label><Input type="file" accept="image/*,application/pdf" onChange={(e) => onFile(e.target.files?.[0] || null, setCashProof)} /></div>
                  </div>
                )}
                {cashMethod === "CHECK" && (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5"><Label>Número de cheque</Label><Input value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} /></div>
                    <div className="space-y-1.5"><Label>Banco</Label><Input value={checkBank} onChange={(e) => setCheckBank(e.target.value)} /></div>
                    <div className="space-y-1.5"><Label>Vencimiento cheque</Label><Input type="date" value={checkDueDate} onChange={(e) => setCheckDueDate(e.target.value)} /></div>
                    <div className="space-y-1.5"><Label>Foto del cheque</Label><Input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0] || null, setCheckPhoto)} /></div>
                  </div>
                )}
                <p className="text-xs text-ink-muted">Si registrás un cheque, quedará como pendiente de acreditación hasta confirmarlo.</p>
              </div>
            )}

            {type === "FINANCED" && (
              <div className="rounded-lg border border-surface-border p-4 space-y-3">
                <h3 className="text-sm font-semibold text-ink">Financiación</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5"><Label>Anticipo</Label><Input type="number" min="0" step="0.01" value={downPayment} onChange={(e) => setDownPayment(e.target.value)} /></div>
                  <div className="space-y-1.5"><Label>Importe financiado</Label><Input value={financedAmount.toFixed(2)} readOnly /></div>
                  <div className="space-y-1.5"><Label>Cantidad de cuotas</Label><Input type="number" min="1" step="1" value={installmentsCount} onChange={(e) => setInstallmentsCount(e.target.value)} /></div>
                  <div className="space-y-1.5"><Label>Primer vencimiento</Label><Input type="date" value={firstDueDate} onChange={(e) => setFirstDueDate(e.target.value)} /></div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" onClick={generatePlan}>Generar cuotas iguales</Button>
                  <label className="inline-flex items-center gap-2 text-sm text-ink-muted"><input type="checkbox" checked={collectDownPayment} onChange={(e) => setCollectDownPayment(e.target.checked)} />Registrar cobro del anticipo ahora</label>
                </div>
                {collectDownPayment && Number(downPayment) > 0 && (
                  <div className="rounded-lg border border-surface-border p-3 space-y-3">
                    <p className="text-sm font-medium text-ink">Cobro de anticipo</p>
                    <AccountSelect autoSelect value={dpAccount} onChange={setDpAccount} currency={selectedMoto?.currency || 'ARS'} method={dpMethod} />
                    <div className="grid gap-3 sm:grid-cols-3">
                      <div className="space-y-1.5"><Label>Medio</Label><select value={dpMethod} onChange={(e) => setDpMethod(e.target.value as any)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Transferencia</option><option value="CHECK">Cheque</option></select></div>
                      <div className="space-y-1.5"><Label>Fecha</Label><Input type="date" value={dpPaidAt} onChange={(e) => setDpPaidAt(e.target.value)} /></div>
                      {dpMethod === "BANK_TRANSFER" && <div className="space-y-1.5"><Label>Referencia</Label><Input value={dpRef} onChange={(e) => setDpRef(e.target.value)} /></div>}
                    </div>
                    {dpMethod === "BANK_TRANSFER" && <div className="space-y-1.5"><Label>Comprobante</Label><Input type="file" accept="image/*,application/pdf" onChange={(e) => onFile(e.target.files?.[0] || null, setDpProof)} /></div>}
                    {dpMethod === "CHECK" && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label>N° cheque</Label><Input value={dpCheckNumber} onChange={(e) => setDpCheckNumber(e.target.value)} /></div><div className="space-y-1.5"><Label>Banco</Label><Input value={dpCheckBank} onChange={(e) => setDpCheckBank(e.target.value)} /></div><div className="space-y-1.5"><Label>Vencimiento</Label><Input type="date" value={dpCheckDueDate} onChange={(e) => setDpCheckDueDate(e.target.value)} /></div><div className="space-y-1.5"><Label>Foto cheque</Label><Input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0] || null, setDpCheckPhoto)} /></div></div>}
                  </div>
                )}

                {plan.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2"><p className="text-sm font-medium text-ink">Vista previa del plan</p><p className={`text-xs ${Math.abs(planDiff) < 0.01 ? "text-emerald-700" : "text-red-700"}`}>Suma cuotas: {planTotal.toFixed(2)} / Financiado: {financedAmount.toFixed(2)}</p></div>
                    <div className="space-y-3 sm:hidden">{plan.map((row, idx) => <div key={row.number} className="space-y-2 rounded-xl bg-surface-alt p-3"><p className="text-sm font-medium">Cuota {row.number}</p><Input aria-label={`Vencimiento de cuota ${row.number}`} type="date" value={row.dueDate} onChange={e => setPlan(current => current.map((r, i) => i === idx ? { ...r, dueDate: e.target.value } : r))} /><Input aria-label={`Importe de cuota ${row.number}`} type="number" min="0" step="0.01" value={row.amount} onChange={e => setPlan(current => current.map((r, i) => i === idx ? { ...r, amount: e.target.value } : r))} /></div>)}</div>
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full min-w-[520px] text-sm"><thead><tr className="border-b text-left text-xs text-ink-subtle"><th className="pb-2 pr-2">#</th><th className="pb-2 pr-2">Vencimiento</th><th className="pb-2">Importe</th></tr></thead>
                        <tbody>{plan.map((row, idx) => (
                          <tr key={row.number} className="border-b last:border-0">
                            <td className="py-2 pr-2">{row.number}</td>
                            <td className="py-2 pr-2"><Input type="date" value={row.dueDate} onChange={(e) => { const next=[...plan]; next[idx]={...next[idx], dueDate:e.target.value}; setPlan(next); }} /></td>
                            <td className="py-2"><Input type="number" min="0" step="0.01" value={row.amount} onChange={(e) => { const next=[...plan]; next[idx]={...next[idx], amount:e.target.value}; setPlan(next); }} /></td>
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-3">
              {selectedMoto && <div className="rounded-lg bg-surface-alt p-3 text-sm grid gap-2 sm:grid-cols-2">
                <div><p className="text-ink-muted">Precio de referencia</p><p className="font-medium">{formatMoney(selectedMoto.salePrice, selectedMoto.currency)}</p></div>
                <div><p className="text-ink-muted">Costo conocido</p><p className="font-medium">{selectedMoto.purchasePrice == null ? "No cargado" : formatMoney(selectedMoto.purchasePrice, selectedMoto.currency)}</p></div>
              </div>}
              <div className="space-y-1.5"><Label htmlFor="sale-date">Fecha de venta</Label><Input id="sale-date" type="date" value={saleDate} onChange={e => setSaleDate(e.target.value)} /></div>
              {type === 'CASH' && <div className="space-y-1.5"><Label htmlFor="sale-paid-at">Fecha de pago</Label><Input id="sale-paid-at" type="date" value={cashPaidAt} onChange={e => setCashPaidAt(e.target.value)} /></div>}
            </div>
            <AdditionalInfo>
              <div className="space-y-1.5"><Label>Observaciones</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Una nota para recordar" /></div>
            </AdditionalInfo>
            <div className="rounded-xl bg-surface-alt p-3 text-sm"><p>Total de la venta: {formatMoney(Number(finalPrice || 0), selectedMoto?.currency || 'ARS')}</p><p>{(type === 'CASH' ? cashMethod : dpMethod) === 'CHECK' ? 'Cheque a acreditar' : 'Dinero que ingresa ahora'}: {formatMoney(Number(type === 'CASH' ? cashAmount || 0 : collectDownPayment ? downPayment || 0 : 0), selectedMoto?.currency || 'ARS')}</p><p>Las cuotas futuras no ingresan a la cuenta hasta cobrarlas.</p></div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button onClick={submit} disabled={saving || !clientId || !motorcycleId}>{saving ? "Guardando..." : "Confirmar venta"}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function RegisterPaymentButton({ sale, onDone, onError }: { sale: any; onDone: () => Promise<void>; onError: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [accountId, setAccountId] = useState("");
  const keyed = useOperationKey(open);
  const [saving, setSaving] = useState(false);
  const [amount, setAmount] = useState(String(sale.totals.balance || ""));
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHECK">("CASH");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState("");
  const [installmentId, setInstallmentId] = useState("");
  const [checkNumber, setCheckNumber] = useState(""); const [checkBank, setCheckBank] = useState(""); const [checkDueDate, setCheckDueDate] = useState(""); const [checkPhoto, setCheckPhoto] = useState("");

  async function onFile(file: File | null, setter: (v: string) => void) { if (!file) return; const r = new FileReader(); r.onload = () => setter(String(r.result || "")); r.readAsDataURL(file); }
  async function submit() {
    try {
      setSaving(true);
      await apiFetch(`/sales/${sale.sale.id}/payments`, { method: "POST", body: JSON.stringify(keyed({
        accountId,
        method, currency: sale.sale.currency, amount, paidAt, reference: reference || null, notes: null,
        installmentId: installmentId || undefined,
        ...(method === "BANK_TRANSFER" ? { proofData: proof || undefined } : {}),
        ...(method === "CHECK" ? { checkNumber, checkBank, checkDueDate, checkPhotoData: checkPhoto || undefined } : {}),
      })) });
      setOpen(false); await onDone();
    } catch (e: any) { onError(e.message || "No se pudo registrar el pago."); }
    finally { setSaving(false); }
  }

  const pendingInstallments = (sale.installments || []).filter((i: any) => !["PAID", "CANCELED"].includes(i.status) && i.balance > 0);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Registrar pago</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Registrar pago</DialogTitle><DialogDescription>Saldo pendiente: {formatMoney(sale.totals.balance, sale.sale.currency)}</DialogDescription></DialogHeader>
          <AccountSelect autoSelect value={accountId} onChange={setAccountId} currency={sale.sale.currency} method={method} />
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Importe</Label><Input type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Medio</Label><select value={method} onChange={(e) => setMethod(e.target.value as any)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Transferencia bancaria</option><option value="CHECK">Cheque</option></select></div>
            </div>
            <div className="space-y-3">
              <div className="space-y-1.5"><Label htmlFor="payment-date">Fecha</Label><Input id="payment-date" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></div>
              {sale.sale.type === "FINANCED" && <div className="space-y-1.5"><Label>Imputar a cuota (opcional)</Label><select value={installmentId} onChange={(e) => setInstallmentId(e.target.value)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="">Imputación automática</option>{pendingInstallments.map((i: any) => <option key={i.id} value={i.id}>Cuota {i.number} · saldo {formatMoney(i.balance, i.currency)}</option>)}</select></div>}
              {method === "BANK_TRANSFER" && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label>Referencia</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div><div className="space-y-1.5"><Label>Comprobante</Label><Input type="file" accept="image/*,application/pdf" onChange={(e) => onFile(e.target.files?.[0] || null, setProof)} /></div></div>}
              {method === "CHECK" && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label>N° cheque</Label><Input value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} /></div><div className="space-y-1.5"><Label>Banco</Label><Input value={checkBank} onChange={(e) => setCheckBank(e.target.value)} /></div><div className="space-y-1.5"><Label>Vencimiento</Label><Input type="date" value={checkDueDate} onChange={(e) => setCheckDueDate(e.target.value)} /></div><div className="space-y-1.5"><Label>Foto cheque</Label><Input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0] || null, setCheckPhoto)} /></div></div>}
              {method === "CHECK" && <p className="text-xs text-ink-muted">El cheque quedará pendiente de acreditación y no se marcará como cobrado hasta confirmarlo.</p>}
            </div>
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button><Button onClick={submit} disabled={saving}>{saving ? "Guardando..." : "Registrar pago"}</Button></div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
