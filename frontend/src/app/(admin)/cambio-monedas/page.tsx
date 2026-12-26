"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, Plus } from "lucide-react";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusMessage } from "@/components/shared/status-message";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";

type Row = Record<string, any>;
const today = () => new Date().toISOString().slice(0, 10);
const money = (value: number, currency: string) => formatMoney(value, currency, 2);
const selectClass = "w-full min-w-0 rounded-lg border border-surface-border bg-white px-3 py-2 text-sm";
const labels: Record<string, string> = { PENDING: "Pendiente", PARTIAL: "Parcial", COMPLETED: "Completada", CANCELED: "Cancelada", VOIDED: "Anulada", RELEASED: "Liquidada", CLEARED: "Acreditado / debitado", REJECTED: "Rechazado", DEPOSITED: "Depositado", CONFIRMED: "Confirmada" };
const initial = () => ({ kind: "THIRD_PARTY", occurredAt: today(), fromAccountId: "", fromAmount: "", toAccountId: "", toAmount: "", counterpartyName: "", reference: "", notes: "", referenceRate: "", feeAmount: "", feeCurrency: "ARS", feeAccountId: "", checkSide: "", checkNumber: "", checkBank: "", checkWallet: "", checkDue: today(), proofData: "" });

export default function CambioMonedasPage() {
  const { can } = useAdminAuth();
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [items, setItems] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(initial);
  const [preview, setPreview] = useState<Row | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "error" | "success"; message: string } | null>(null);
  const [filters, setFilters] = useState({ q: "", dateFrom: "", dateTo: "", kind: "", settlementStatus: "" });
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const replay = useRef<{ fingerprint: string; body: Row } | null>(null);
  const writable = can("finance.exchanges.write");
  const liquid = accounts.filter(a => a.isActive && ["CASH", "BANK"].includes(a.type));
  const configured = liquid.length >= 2;
  const fail = (e: unknown) => setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo completar la operación." });
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "15" });
      Object.entries(filters).forEach(([k, v]) => { if (v) params.set(k, v); });
      const [list, acc] = await Promise.all([apiFetch<Row>(`/finance/exchanges?${params}`), can("finance.accounts.read") ? apiFetch<Row>("/finance/accounts") : Promise.resolve({ items: [] })]);
      setItems(list.items); setPages(list.totalPages); setAccounts(acc.items);
    } catch (e) { fail(e); } finally { setLoading(false); }
  }, [page, filters, can]);
  useEffect(() => { void load(); }, [load]);
  function update(key: keyof ReturnType<typeof initial>, value: string) {
    setForm(f => ({ ...f, [key]: value })); setPreview(null); replay.current = null;
  }
  function payload(): Row {
    const body: Row = { kind: form.kind, occurredAt: form.occurredAt, fromAccountId: form.fromAccountId, fromAmount: form.fromAmount, toAccountId: form.toAccountId, toAmount: form.kind === "OWN_TRANSFER" ? form.fromAmount : form.toAmount };
    for (const key of ["counterpartyName", "reference", "notes", "proofData"] as const) if (form[key]) body[key] = form[key];
    if (form.kind === "THIRD_PARTY") {
      if (form.referenceRate) body.referenceRate = form.referenceRate;
      if (Number(form.feeAmount) > 0) Object.assign(body, { feeAmount: form.feeAmount, feeCurrency: form.feeCurrency, feeAccountId: form.feeAccountId });
      if (form.checkSide) body.check = { side: form.checkSide, number: form.checkNumber, dueDate: form.checkDue, ...(form.checkBank ? { bankName: form.checkBank } : {}), ...(form.checkSide === "RECEIVED" && form.checkWallet ? { checkWalletAccountId: form.checkWallet } : {}) };
    }
    return body;
  }
  async function calculate(e: FormEvent) {
    e.preventDefault(); setSaving(true); setNotice(null);
    try { const body = payload(); setPreview(await apiFetch<Row>("/finance/exchanges/preview", { method: "POST", body: JSON.stringify(body) })); replay.current = { fingerprint: JSON.stringify(body), body: { ...body, idempotencyKey: crypto.randomUUID() } }; }
    catch (e) { fail(e); } finally { setSaving(false); }
  }
  async function confirm() {
    if (!preview?.ok || !replay.current || saving) return;
    setSaving(true);
    try {
      const result = await apiFetch<Row>("/finance/exchanges", { method: "POST", body: JSON.stringify(replay.current.body) });
      setOpen(false); setDetail(result); setNotice({ type: "success", message: "Operación registrada correctamente." }); await load();
    } catch (e) { fail(e); } finally { setSaving(false); }
  }
  async function show(id: string) { try { setReason(""); setDetail(await apiFetch<Row>(`/finance/exchanges/${id}`)); } catch (e) { fail(e); } }
  async function voidOperation() {
    if (!detail || !reason.trim() || saving || !window.confirm("¿Anular mediante reversiones auditadas? El historial se conserva.")) return;
    setSaving(true);
    try { setDetail(await apiFetch<Row>(`/finance/exchanges/${detail.id}/void`, { method: "POST", body: JSON.stringify({ reason: reason.trim() }) })); await load(); setNotice({ type: "success", message: "Operación anulada mediante reversiones." }); }
    catch (e) { fail(e); } finally { setSaving(false); }
  }
  const accountSelect = (key: "fromAccountId" | "toAccountId" | "feeAccountId", label: string, choices = liquid) => <div className="space-y-2"><Label htmlFor={key}>{label}</Label><select id={key} required className={selectClass} value={form[key]} onChange={e => update(key, e.target.value)}><option value="">Elegir cuenta</option>{choices.map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency} · {a.type === "CASH" ? "Efectivo" : "Transferencia"}</option>)}</select></div>;
  const field = (key: keyof ReturnType<typeof initial>, label: string, type = "text", required = false) => <div className="space-y-2"><Label htmlFor={key}>{label}</Label><Input id={key} type={type} required={required} value={form[key]} min={type === "number" ? "0.01" : undefined} step={key === "referenceRate" ? "0.000001" : "0.01"} max={type === "date" && key === "occurredAt" ? today() : undefined} onChange={e => update(key, e.target.value)} /></div>;
  return <div className="space-y-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold">Cambio de monedas</h1><p className="text-sm text-slate-500">Pesos y dólares, con cuentas y cotizaciones manuales.</p></div>{writable && <Button disabled={!configured || loading} onClick={() => { setForm(initial()); setPreview(null); replay.current = null; setOpen(true); }}><Plus className="mr-2 h-4 w-4" />Nueva operación</Button>}</div>
    {notice && <StatusMessage {...notice} />}
    {!loading && !configured && <Card><CardContent className="space-y-2 p-5"><h2 className="font-semibold">Configuración previa necesaria</h2><p className="text-sm text-slate-600">Configurá las cuentas reales de efectivo o banco y sus saldos conciliados antes de operar. Para cambios necesitás cuentas en pesos y dólares. No se crean cuentas ni movimientos automáticamente.</p><Link className="text-sm underline" href="/caja-bancos">Ir a Caja y bancos</Link></CardContent></Card>}
    <Card><CardContent className="space-y-4 p-4 sm:p-6">
      <h2 className="font-semibold">Historial de operaciones</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{([['q', 'Buscar contraparte, referencia o usuario', 'search'], ['dateFrom', 'Desde', 'date'], ['dateTo', 'Hasta', 'date']] as const).map(([key, label, type]) => <div key={key} className="space-y-1"><Label htmlFor={`filter-${key}`}>{label}</Label><Input id={`filter-${key}`} type={type} value={filters[key]} onChange={e => { setPage(1); setFilters(f => ({ ...f, [key]: e.target.value })); }} /></div>)}<div className="space-y-1"><Label htmlFor="filter-kind">Operación</Label><select id="filter-kind" className={selectClass} value={filters.kind} onChange={e => { setPage(1); setFilters(f => ({ ...f, kind: e.target.value })); }}><option value="">Todas</option><option value="THIRD_PARTY">Compra / venta de moneda</option><option value="OWN_TRANSFER">Transferencia propia</option></select></div><div className="space-y-1"><Label htmlFor="filter-status">Liquidación</Label><select id="filter-status" className={selectClass} value={filters.settlementStatus} onChange={e => { setPage(1); setFilters(f => ({ ...f, settlementStatus: e.target.value })); }}><option value="">Todos los estados</option>{["PENDING", "PARTIAL", "COMPLETED", "CANCELED", "VOIDED"].map(s => <option key={s} value={s}>{labels[s]}</option>)}</select></div></div>
      {loading ? <p className="text-sm text-slate-500">Cargando…</p> : !items.length ? <p className="py-8 text-center text-sm text-slate-500">No hay operaciones para estos filtros.</p> : <div className="divide-y">{items.map(item => <button key={item.id} className="flex w-full flex-wrap items-center justify-between gap-3 py-4 text-left hover:bg-slate-50" onClick={() => void show(item.id)}><div><p className="font-medium">{item.kind === "OWN_TRANSFER" ? "Transferencia propia" : "Cambio de monedas"} · {labels[item.settlementStatus]}</p><p className="text-sm text-slate-500">{formatDate(item.occurredAt)} · {item.counterpartyName || "Sin contraparte"} · {item.createdBy?.name || "Usuario registrado"}</p></div><div className="text-sm"><p>Entrega {money(item.fromAmount, item.fromCurrency)}</p><p>Recibe {money(item.toAmount, item.toCurrency)}</p></div><span className="text-sm underline">Ver detalle</span></button>)}</div>}
      <div className="flex items-center justify-end gap-3"><Button variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>Anterior</Button><span className="text-sm">{page} / {pages}</span><Button variant="outline" disabled={page >= pages || loading} onClick={() => setPage(p => p + 1)}>Siguiente</Button></div>
    </CardContent></Card>
    <Dialog open={open} onOpenChange={v => { if (!saving) setOpen(v); }}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Nueva operación</DialogTitle><DialogDescription>Desde la perspectiva de la agencia. Revisá los saldos antes de confirmar.</DialogDescription></DialogHeader>
      <form onSubmit={calculate} className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="kind">Tipo de operación</Label><select id="kind" className={selectClass} value={form.kind} onChange={e => update("kind", e.target.value)}><option value="THIRD_PARTY">Compra / venta de moneda</option><option value="OWN_TRANSFER">Transferencia entre cuentas propias</option></select></div>{field("occurredAt", "Fecha", "date", true)}</div>
        <div className="grid gap-4 sm:grid-cols-2"><fieldset className="space-y-3 rounded-xl border p-4"><legend className="px-1 font-medium">La agencia entrega</legend>{accountSelect("fromAccountId", "Desde qué cuenta", form.checkSide === "ISSUED" && form.kind === "THIRD_PARTY" ? liquid.filter(a => a.type === "BANK") : liquid)}{field("fromAmount", "Cuánto entrega", "number", true)}</fieldset><fieldset className="space-y-3 rounded-xl border p-4"><legend className="px-1 font-medium">La agencia recibe</legend>{accountSelect("toAccountId", "En qué cuenta", form.checkSide === "RECEIVED" && form.kind === "THIRD_PARTY" ? liquid.filter(a => a.type === "BANK") : liquid)}{form.kind === "THIRD_PARTY" ? field("toAmount", "Cuánto recibe", "number", true) : <p className="text-sm text-slate-500">Se recibe el mismo importe y moneda. No genera ingresos ni ganancias.</p>}</fieldset></div>
        {form.kind === "THIRD_PARTY" && <><div className="space-y-2"><Label htmlFor="checkSide">Medio de liquidación</Label><select id="checkSide" className={selectClass} value={form.checkSide} onChange={e => update("checkSide", e.target.value)}><option value="">Efectivo / transferencia según las cuentas</option><option value="RECEIVED">La agencia recibe un cheque</option><option value="ISSUED">La agencia entrega un cheque propio</option></select></div>{form.checkSide && <div className="space-y-3 rounded-xl bg-amber-50 p-4"><p className="text-sm">El cheque queda pendiente. No es dinero disponible: ambos importes y la comisión se liberan solo al acreditarse o debitarse en el banco elegido. Sin endoso automático.</p><div className="grid gap-3 sm:grid-cols-2">{field("checkNumber", "Número de cheque", "text", true)}{field("checkBank", "Banco del cheque")}{field("checkDue", "Vencimiento", "date", true)}{form.checkSide === "RECEIVED" && <div className="space-y-2"><Label htmlFor="checkWallet">Cartera de cheques</Label><select id="checkWallet" className={selectClass} required value={form.checkWallet} onChange={e => update("checkWallet", e.target.value)}><option value="">Elegir cartera</option>{accounts.filter(a => a.isActive && a.type === "CHECK_WALLET" && a.currency === accounts.find(x => x.id === form.toAccountId)?.currency).map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}</select><Link href="/cheques" className="text-xs underline">Gestionar estados en Cheques</Link></div>}</div></div>}</>}
        <details className="rounded-xl border p-4"><summary className="cursor-pointer text-sm font-medium">Datos adicionales y comisión opcional</summary><div className="mt-4 grid gap-3 sm:grid-cols-2">{field("counterpartyName", "Contraparte (opcional)")}{field("reference", "Referencia / comprobante (opcional)")}{field("notes", "Observaciones (opcional)")}{form.kind === "THIRD_PARTY" && <>{field("referenceRate", "Cotización de referencia manual (ARS por USD)", "number")}{field("feeAmount", "Comisión explícita (opcional)", "number")}<div className="space-y-2"><Label htmlFor="feeCurrency">Moneda de la comisión</Label><select id="feeCurrency" className={selectClass} value={form.feeCurrency} onChange={e => update("feeCurrency", e.target.value)}><option value="ARS">Pesos</option><option value="USD">Dólares</option></select></div>{Number(form.feeAmount) > 0 && accountSelect("feeAccountId", "Cuenta de la comisión", liquid.filter(a => a.currency === form.feeCurrency))}</>}<div className="space-y-2"><Label htmlFor="proof">Adjuntar comprobante (PNG, JPG o PDF; hasta 3 MiB)</Label><Input id="proof" type="file" accept="image/png,image/jpeg,application/pdf" onChange={async e => { const file = e.target.files?.[0]; update("proofData", ""); if (!file) return; if (file.size > 3 * 1024 * 1024) { fail(new Error("El comprobante supera 3 MiB.")); e.target.value = ""; return; } const reader = new FileReader(); reader.onload = () => update("proofData", String(reader.result)); reader.onerror = () => fail(new Error("No se pudo leer el comprobante.")); reader.readAsDataURL(file); }} /></div></div></details>
        <p className="text-xs text-slate-500">Cotización implícita = pesos / dólares ingresados manualmente. Sin fuentes externas. Rentabilidad «No determinada» sin referencia manual; la comisión se registra por separado. Nunca se considera ganancia el importe cambiado.</p>
        <Button type="submit" variant="outline" disabled={saving}><ArrowLeftRight className="mr-2 h-4 w-4" />Revisar saldos</Button>
        {preview && <section className="space-y-3 rounded-xl border p-4" aria-label="Vista previa"><h3 className="font-semibold">Vista previa</h3>{preview.issues?.map((issue: string) => <p key={issue} className="text-sm text-red-700" role="alert">{issue}</p>)}{form.kind === "THIRD_PARTY" && <p className="text-sm">Cotización implícita: {preview.implicitRate} ARS por USD · Rentabilidad: {preview.profitability?.label}{preview.profitability?.determined && ` · Diferencia de referencia: ${money(preview.profitability.spreadArs, "ARS")}`}</p>}{preview.previewAccounts?.map((a: Row) => <div key={a.id} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-medium">{a.name}</p><p>Antes: {money(a.balanceBefore, a.currency)} → Al confirmar: {money(a.balanceAfter, a.currency)}</p>{a.deferred && <p>Al liquidarse: {money(a.balanceAfterOnSettlement, a.currency)}</p>}</div>)}{preview.checkSettlement && <p className="text-sm">{preview.checkSettlement}</p>}<Button type="button" disabled={!preview.ok || saving} onClick={() => void confirm()}>{saving ? "Registrando…" : "Confirmar operación"}</Button></section>}
        {notice?.type === "error" && <StatusMessage {...notice} />}
      </form>
    </DialogContent></Dialog>
    <Dialog open={!!detail} onOpenChange={v => { if (!v && !saving) setDetail(null); }}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Detalle de operación</DialogTitle><DialogDescription>Historial permanente de la operación y sus liquidaciones.</DialogDescription></DialogHeader>{detail && <div className="space-y-4 text-sm"><p>{formatDate(detail.occurredAt)} · {detail.createdBy?.name} · {labels[detail.settlementStatus]}</p><div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border p-4"><p>Entrega · {detail.fromAccount.name}</p><p className="text-lg font-semibold">{money(detail.fromAmount, detail.fromCurrency)}</p></div><div className="rounded-xl border p-4"><p>Recibe · {detail.toAccount.name}</p><p className="text-lg font-semibold">{money(detail.toAmount, detail.toCurrency)}</p></div></div>{detail.kind === "THIRD_PARTY" ? <><p>Cotización histórica: {detail.implicitRate} ARS por USD</p><p>Rentabilidad: {detail.profitability.label}{detail.profitability.determined && ` · Diferencia: ${money(detail.profitability.spreadArs, "ARS")}`}</p><p>Comisión explícita: {detail.feeAmount ? money(detail.feeAmount, detail.feeCurrency) : "Sin comisión"}{detail.commissionAccount && ` · ${detail.commissionAccount.name}`}</p></> : <p>Transferencia propia: sin cotización, comisión ni ganancia.</p>}<p>Contraparte: {detail.counterpartyName || "—"} · Referencia: {detail.reference || "—"}</p>{detail.notes && <p>{detail.notes}</p>}{detail.proofUrl && <a href={detail.proofUrl} target="_blank" rel="noreferrer" className="underline">Ver comprobante</a>}<h3 className="font-semibold">Liquidación</h3>{detail.legs.map((l: Row) => <p key={l.id}>{l.direction === "INCOME" ? "Recibido" : "Entregado"}: {money(l.amount, l.currency)} · {labels[l.status]}{l.check && ` · Cheque ${l.check.number}: ${labels[l.check.status] || l.check.status}`}</p>)}{!!detail.checks.length && <Link href="/cheques" className="inline-block underline">Administrar acreditación o rechazo en Cheques</Link>}<details><summary className="cursor-pointer font-medium">Movimientos y auditoría</summary><div className="mt-3 space-y-2">{detail.movements.map((m: Row) => <p key={m.id}>{formatDateTime(m.occurredAt)} · {m.description} · {money(m.amount, m.currency)} · {m.account.name}</p>)}{detail.audit.map((a: Row) => <p key={a.id} className="text-xs text-slate-500">{formatDateTime(a.createdAt)} · {a.actor?.name || "Sistema"} · {a.action}</p>)}</div></details>{detail.status === "VOIDED" ? <p className="rounded-xl bg-slate-100 p-3">Anulada por {detail.voidedBy?.name}: {detail.voidReason}</p> : writable && <div className="space-y-2 border-t pt-4"><Label htmlFor="void-reason">Motivo de anulación</Label><Input id="void-reason" maxLength={300} value={reason} onChange={e => setReason(e.target.value)} /><Button variant="outline" disabled={saving || !reason.trim()} onClick={() => void voidOperation()}>Anular con reversiones</Button></div>}{notice?.type === "error" && <StatusMessage {...notice} />}</div>}</DialogContent></Dialog>
  </div>;
}
