"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, DollarSign } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { apiFetch } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/utils";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { AccountSelect, useOperationKey } from "@/components/finance/account-select";
import { AdditionalInfo } from '@/components/shared/additional-info';
import { useSearchParams } from 'next/navigation';

type InstallmentRow = {
  id: string; saleId: string; number: number; dueDate: string; amount: number; paidAmount: number; surchargeAmount: number; totalAmount: number; balance: number; currency: "ARS" | "USD"; status: string; isOverdue: boolean;
  sale: { id: string; saleNumber: string; currency: string; type: string; client: { id: string; firstName: string; lastName: string; documentNumber: string }; motorcycle: { id: string; internalCode: string; brand: string; model: string; year: number | null } };
};
type Paginated<T> = { items: T[]; total: number; page: number; limit: number; totalPages: number };

export default function CuotasCobranzasPage() {
  const { can } = useAdminAuth();
  const canWrite = can("sales.write") && can('finance.movements.write') && can('finance.accounts.read');
  const [items, setItems] = useState<InstallmentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [search, setSearch] = useState(""); const [appliedSearch, setAppliedSearch] = useState("");
  const routeQuery = useSearchParams();
  const requestedStatus = routeQuery.get('estado');
  const requestedClient = routeQuery.get('cliente');
  const [status, setStatus] = useState(() => requestedStatus && ['PENDING', 'OVERDUE', 'PAID', 'ALL', 'PARTIALLY_PAID'].includes(requestedStatus) ? requestedStatus : 'PENDING'); const [sortBy, setSortBy] = useState("dueDate");
  const [page, setPage] = useState(1); const [total, setTotal] = useState(0); const [totalPages, setTotalPages] = useState(1);
  const [paying, setPaying] = useState<InstallmentRow | null>(null);
  useEffect(() => { if (requestedStatus && ['PENDING', 'OVERDUE', 'PAID', 'ALL', 'PARTIALLY_PAID'].includes(requestedStatus)) { setStatus(requestedStatus); setPage(1); } }, [requestedStatus]);
  useEffect(() => { if (requestedClient) { setSearch(requestedClient); setAppliedSearch(requestedClient); setPage(1); } }, [requestedClient]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "10", sortBy, sortDir: "asc" });
      if (appliedSearch) params.set("q", appliedSearch);
      if (status !== "ALL") params.set("status", status);
      let data: Paginated<InstallmentRow>;
      if (status === 'PENDING') {
        params.delete('status'); params.set('limit', '50');
        const all: InstallmentRow[] = [];
        for (let index = 1; ; index++) { params.set('page', String(index)); const batch = await apiFetch<Paginated<InstallmentRow>>(`/installments?${params}`); all.push(...batch.items); if (index >= batch.totalPages) break; }
        const pending = all.filter(i => i.balance > 0 && i.status !== 'CANCELED');
        data = { items: pending.slice((page - 1) * 10, page * 10), total: pending.length, page, limit: 10, totalPages: Math.max(1, Math.ceil(pending.length / 10)) };
      } else data = await apiFetch<Paginated<InstallmentRow>>(`/installments?${params.toString()}`);
      setItems(data.items); setTotal(data.total); setTotalPages(data.totalPages);
    } catch (e) { setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudieron cargar las cuotas." }); }
    finally { setLoading(false); }
  }, [page, appliedSearch, status, sortBy]);
  useEffect(() => { load(); }, [load]);

  const statusLabel = (s: string) => s === "PAID" ? "Pagada" : s === "PARTIALLY_PAID" ? "Parcial" : s === "OVERDUE" ? "Vencida" : s === "CANCELED" ? "Anulada" : "Pendiente";
  const statusVariant = (s: string): any => s === "PAID" ? "success" : s === "OVERDUE" ? "danger" : s === "PARTIALLY_PAID" ? "warning" : "outline";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Cuotas y cobranzas</h1>
          <p className="mt-1 text-sm text-ink-muted">Seguimiento de cuotas, vencimientos y cobros.</p>
        </div>
        <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10"><RefreshCw className="h-4 w-4" /></Button>
      </div>
      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle><CardDescription>Buscá por cliente, DNI, moto o venta. Ordená por vencimiento, cliente o estado.</CardDescription></CardHeader>
        <CardContent>
          <form onSubmit={(e) => { e.preventDefault(); setPage(1); setAppliedSearch(search.trim()); }} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" /><Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Cliente, DNI, moto o VTA-..." className="pl-9" /></div>
              <Button type="submit" className="min-h-11">Buscar</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="ALL">Todos los estados</option><option value="PENDING">Pendientes</option><option value="PARTIALLY_PAID">Parcialmente pagadas</option><option value="PAID">Pagadas</option><option value="OVERDUE">Vencidas</option><option value="CANCELED">Anuladas</option></select>
              <select value={sortBy} onChange={(e) => { setSortBy(e.target.value); setPage(1); }} className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="dueDate">Ordenar por vencimiento</option><option value="client">Ordenar por cliente</option><option value="status">Ordenar por estado</option></select>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Cuotas</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {loading ? <p className="py-8 text-center text-sm text-ink-muted">Cargando cuotas…</p> : items.length === 0 ? <EmptyState title="No hay cuotas para mostrar" description="Las cuotas aparecerán cuando se registren ventas financiadas." /> : (
            <>
              <div className="space-y-3 md:hidden">
                {items.map((i) => (
                  <div key={i.id} className="rounded-lg border border-surface-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-ink">{i.sale.client.lastName}, {i.sale.client.firstName}</p>
                        <p className="text-xs text-ink-muted">{i.sale.saleNumber} · {i.sale.motorcycle.brand} {i.sale.motorcycle.model}</p>
                        <p className="text-xs text-ink-muted">Cuota {i.number} · vence {formatDate(i.dueDate)}</p>
                      </div>
                      <Badge variant={statusVariant(i.status)}>{statusLabel(i.status)}</Badge>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div><p className="text-ink-muted">Importe</p><p className="font-medium">{formatMoney(i.totalAmount, i.currency)}</p></div>
                      <div><p className="text-ink-muted">Saldo</p><p className="font-medium">{formatMoney(i.balance, i.currency)}</p></div>
                    </div>
                    {canWrite && i.balance > 0 && i.status !== "CANCELED" && <div className="mt-3"><Button size="sm" className="min-h-10" onClick={() => setPaying(i)}><DollarSign className="h-3.5 w-3.5" />Cobrar</Button></div>}
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[1100px] text-sm">
                  <thead><tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                    <th className="pb-3 pr-3 font-medium">Cliente</th><th className="pb-3 pr-3 font-medium">Moto</th><th className="pb-3 pr-3 font-medium">Venta</th><th className="pb-3 pr-3 font-medium">Cuota</th><th className="pb-3 pr-3 font-medium">Vence</th><th className="pb-3 pr-3 font-medium">Original</th><th className="pb-3 pr-3 font-medium">Abonado</th><th className="pb-3 pr-3 font-medium">Saldo</th><th className="pb-3 pr-3 font-medium">Recargo</th><th className="pb-3 pr-3 font-medium">Estado</th><th className="pb-3 text-right font-medium">Acción</th>
                  </tr></thead>
                  <tbody>{items.map((i) => (
                    <tr key={i.id} className="border-b border-surface-border last:border-0">
                      <td className="py-3 pr-3 text-ink">{i.sale.client.lastName}, {i.sale.client.firstName}</td>
                      <td className="py-3 pr-3 text-ink-muted">{i.sale.motorcycle.brand} {i.sale.motorcycle.model}</td>
                      <td className="py-3 pr-3 text-ink-muted">{i.sale.saleNumber}</td>
                      <td className="py-3 pr-3 text-ink-muted">#{i.number}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatDate(i.dueDate)}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(i.amount, i.currency)}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(i.paidAmount, i.currency)}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(i.balance, i.currency)}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">{formatMoney(i.surchargeAmount, i.currency)}</td>
                      <td className="py-3 pr-3"><Badge variant={statusVariant(i.status)}>{statusLabel(i.status)}</Badge></td>
                      <td className="py-3 text-right">{canWrite && i.balance > 0 && i.status !== "CANCELED" ? <Button size="sm" variant="outline" onClick={() => setPaying(i)}>Cobrar</Button> : <span className="text-xs text-ink-subtle">—</span>}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
              <Pagination page={page} totalPages={totalPages} total={total} onChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      {paying && <PaymentDialog installment={paying} onClose={() => setPaying(null)} onSaved={async () => { setPaying(null); setNotice({ type: "success", message: "Pago registrado." }); await load(); }} onError={(m) => setNotice({ type: "error", message: m })} />}
    </div>
  );
}

function PaymentDialog({ installment, onClose, onSaved, onError }: { installment: InstallmentRow; onClose: () => void; onSaved: () => Promise<void>; onError: (m: string) => void }) {
  const [accountId, setAccountId] = useState('');
  const keyed = useOperationKey(true);
  const [saving, setSaving] = useState(false);
  const [amount, setAmount] = useState(String(installment.balance));
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER" | "CHECK">("CASH");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [reference, setReference] = useState("");
  const [proof, setProof] = useState("");
  const [checkNumber, setCheckNumber] = useState(""); const [checkBank, setCheckBank] = useState(""); const [checkDueDate, setCheckDueDate] = useState(""); const [checkPhoto, setCheckPhoto] = useState("");
  async function onFile(file: File | null, setter: (v: string) => void) { if (!file) return; const r = new FileReader(); r.onload = () => setter(String(r.result || "")); r.readAsDataURL(file); }
  async function submit() {
    try {
      setSaving(true);
      await apiFetch(`/sales/${installment.saleId}/payments`, { method: "POST", body: JSON.stringify(keyed({
        accountId,
        method, currency: installment.currency, amount, paidAt, reference: reference || null, notes: null,
        installmentId: installment.id,
        ...(method === "BANK_TRANSFER" ? { proofData: proof || undefined } : {}),
        ...(method === "CHECK" ? { checkNumber, checkBank, checkDueDate, checkPhotoData: checkPhoto || undefined } : {}),
      })) });
      await onSaved();
    } catch (e: any) { onError(e.message || "No se pudo registrar el pago."); }
    finally { setSaving(false); }
  }
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cobrar cuota {installment.number}</DialogTitle>
          <DialogDescription>{installment.sale.client.lastName}, {installment.sale.client.firstName} · {installment.sale.saleNumber} · saldo {formatMoney(installment.balance, installment.currency)}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="installment-amount">Importe</Label><Input id="installment-amount" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>Medio de pago</Label><select value={method} onChange={(e) => setMethod(e.target.value as any)} className="h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="CASH">Efectivo</option><option value="BANK_TRANSFER">Transferencia bancaria</option><option value="CHECK">Cheque</option></select></div>
          </div>
          <AccountSelect autoSelect value={accountId} onChange={setAccountId} currency={installment.currency} method={method} />
          {method === "BANK_TRANSFER" && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label>Referencia</Label><Input value={reference} onChange={(e) => setReference(e.target.value)} /></div><div className="space-y-1.5"><Label>Comprobante</Label><Input type="file" accept="image/*,application/pdf" onChange={(e) => onFile(e.target.files?.[0] || null, setProof)} /></div></div>}
          {method === "CHECK" && <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label>N° cheque</Label><Input value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} /></div><div className="space-y-1.5"><Label>Banco</Label><Input value={checkBank} onChange={(e) => setCheckBank(e.target.value)} /></div><div className="space-y-1.5"><Label>Vencimiento</Label><Input type="date" value={checkDueDate} onChange={(e) => setCheckDueDate(e.target.value)} /></div><div className="space-y-1.5"><Label>Foto cheque</Label><Input type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0] || null, setCheckPhoto)} /></div></div>}
          {method === "CHECK" && <p className="text-xs text-ink-muted">El cheque quedará pendiente de acreditación. No se marcará la cuota como pagada hasta confirmar el cobro.</p>}
          <div className="space-y-1.5"><Label htmlFor="installment-paid-at">Fecha del cobro</Label><Input id="installment-paid-at" type="date" value={paidAt} onChange={e => setPaidAt(e.target.value)} /></div>
          <p className="text-sm text-ink-muted">Después de este pago quedarán {formatMoney(Math.max(0, installment.balance - Number(amount || 0)), installment.currency)} en la cuota{method === 'CHECK' ? ', una vez acreditado el cheque' : ''}.</p>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancelar</Button><Button onClick={submit} disabled={saving || !accountId}>{saving ? "Guardando..." : "Confirmar cobro"}</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
