"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StatusMessage } from "@/components/shared/status-message";
import { Pagination } from "@/components/shared/pagination";
import { apiFetch } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/utils";
import { useAdminAuth } from "@/components/auth/auth-provider";

type Row = Record<string, any>;
type Section = "accounts" | "movements" | "payables" | "checks";
type Field = { key: string; label: string; type?: string; options?: { value: string; label: string }[]; optional?: boolean };
type Editor = { title: string; description: string; endpoint: string; method?: string; fields: Field[]; values: Row };
const today = () => new Date().toISOString().slice(0, 10);
const money = (value: any, currency: string) => formatMoney(Number(value || 0), currency, 2);
const currencies = [{ value: "ARS", label: "Pesos (ARS)" }, { value: "USD", label: "Dólares (USD)" }];
const accountTypes = [{ value: "CASH", label: "Efectivo" }, { value: "BANK", label: "Banco" }, { value: "CHECK_WALLET", label: "Cartera de cheques" }];
const directions = [{ value: "INCOME", label: "Ingreso" }, { value: "EXPENSE", label: "Egreso" }];
const labels: Record<string, string> = { CASH: "Efectivo", BANK: "Banco", CHECK_WALLET: "Cartera de cheques", PENDING: "En cartera / pendiente", DEPOSITED: "Pendiente de acreditación", CLEARED: "Acreditado / debitado", DELIVERED: "Entregado", REJECTED: "Rechazado", CANCELED: "Anulado", REVERSED: "Revertido", CONFIRMED: "Confirmado", PARTIALLY_PAID: "Parcialmente pagada", PAID: "Pagada", OVERDUE: "Vencida", OPEN: "Abierta", RECEIVED: "Recibido", ISSUED: "Emitido", INCOME: "Ingreso", EXPENSE: "Egreso" };
const titles = { accounts: "Caja y bancos", movements: "Ingresos y egresos", payables: "Cuentas por pagar", checks: "Cheques" };
const selectClass = "w-full min-w-0 rounded-lg border border-surface-border bg-white px-3 py-2 text-sm";

function Status({ status }: { status: string }) {
  const variant = ["REJECTED", "OVERDUE"].includes(status) ? "danger" : ["PAID", "CLEARED", "CONFIRMED"].includes(status) ? "success" : status === "OPEN" || status === "DEPOSITED" ? "warning" : "outline";
  return <Badge variant={variant}>{labels[status] || status}</Badge>;
}

export function FinanceWorkspace({ section }: { section: Section }) {
  const { can } = useAdminAuth();
  const [summary, setSummary] = useState<Row | null>(null);
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [categories, setCategories] = useState<Row[]>([]);
  const [audits, setAudits] = useState<Row[]>([]);
  const [items, setItems] = useState<Row[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [filters, setFilters] = useState<Row>({ q: "", accountId: "", categoryId: "", currency: "", direction: "", dateFrom: "", dateTo: "", status: "", type: "" });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [detail, setDetail] = useState<{ title: string; rows: Row[] } | null>(null);
  const replay = useRef<{ fingerprint: string; key: string; body?: Row }>({ fingerprint: "", key: "" });
  const setFilter = (key: string, value: string) => { setPage(1); setFilters(f => ({ ...f, [key]: value })); };
  const options = (rows: Row[]) => rows.map(a => ({ value: a.id, label: `${a.name} (${a.currency || (a.kind === "INCOME" ? "Ingreso" : "Egreso")})` }));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "15" });
      for (const [key, value] of Object.entries(filters)) if (value && (section === "movements" || (section === "payables" && ["q", "status", "currency"].includes(key)))) params.set(key, String(value));
      const accountData = can("finance.accounts.read") ? await apiFetch<Row>("/finance/accounts") : { items: [] };
      setAccounts(accountData.items);
      if (section === "accounts") {
        const period = new URLSearchParams();
        if (filters.dateFrom) period.set("dateFrom", filters.dateFrom);
        if (filters.dateTo) period.set("dateTo", filters.dateTo);
        setSummary(await apiFetch<Row>(`/finance/summary?${period}`));
        if (can("finance.cash_audits.read")) setAudits((await apiFetch<Row>("/finance/cash-audits")).items);
      } else {
        const result = await apiFetch<Row>(`/finance/${section}?${params}`);
        setItems(result.items); setTotal(result.total ?? result.items.length); setPages(result.totalPages || 1);
        if (section === "movements") setCategories((await apiFetch<Row>("/finance/categories")).items);
      }
    } catch (error) { setNotice({ type: "error", message: error instanceof Error ? error.message : "No se pudieron cargar los datos." }); }
    finally { setLoading(false); }
  }, [section, page, filters, can]);
  useEffect(() => { void load(); }, [load]);

  function open(next: Editor) { replay.current = { fingerprint: "", key: "" }; setNotice(null); setEditor(next); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editor || saving) return;
    if (!window.confirm("¿Confirmar la operación? Los movimientos quedan auditados y no pueden eliminarse.")) return;
    setSaving(true); setNotice(null);
    try {
      let body: Row = {};
      for (const [key, value] of Object.entries(editor.values)) {
        if (value !== "" || (editor.method === "PATCH" && ["notes", "bankName"].includes(key))) body[key] = value;
      }
      if (body.isActive !== undefined) body.isActive = body.isActive === "true";
      if (body.occurredAt === today()) body.occurredAt = new Date().toISOString();
      if (body.paidAt === today()) body.paidAt = new Date().toISOString();
      // Reuse the key after a lost response; regenerate only if the user changes the payload.
      const fingerprint = JSON.stringify({ endpoint: editor.endpoint, body: editor.values });
      if (replay.current.fingerprint !== fingerprint) replay.current = { fingerprint, key: crypto.randomUUID(), body };
      else if (replay.current.body) body = replay.current.body;
      const supportsKey = editor.method !== "PATCH" && !editor.endpoint.includes("categories") && !editor.endpoint.endsWith("/void");
      if (supportsKey) body.idempotencyKey = replay.current.key;
      await apiFetch(editor.endpoint, { method: editor.method || "POST", body: JSON.stringify(body) });
      setEditor(null); setNotice({ type: "success", message: "Operación registrada correctamente." });
      await load();
    } catch (error) { setNotice({ type: "error", message: error instanceof Error ? error.message : "No se pudo registrar la operación." }); }
    finally { setSaving(false); }
  }

  const active = accounts.filter(a => a.isActive);
  const liquid = active.filter(a => a.type === "CASH" || a.type === "BANK");
  function newAccount() {
    open({ title: "Nueva cuenta financiera", description: "La apertura es un movimiento auditable, no un ingreso comercial. No se importan operaciones históricas.", endpoint: "/finance/accounts", values: { name: "", type: "CASH", currency: "ARS", openingBalance: "0.00", openingDate: today(), bankName: "", notes: "" }, fields: [
      { key: "name", label: "Nombre" }, { key: "type", label: "Tipo de cuenta", options: accountTypes }, { key: "currency", label: "Moneda", options: currencies }, { key: "bankName", label: "Banco", optional: true }, { key: "openingBalance", label: "Saldo inicial", type: "number" }, { key: "openingDate", label: "Fecha de apertura", type: "date" }, { key: "notes", label: "Observaciones de conciliación", optional: true },
    ] });
  }
  function newMovement() {
    open({ title: "Nuevo movimiento", description: "Registrá solo operaciones manuales. Los cobros y compras de etapas anteriores todavía no se integran automáticamente.", endpoint: "/finance/movements", values: { direction: "EXPENSE", concept: "", accountId: "", currency: "ARS", categoryId: "", amount: "", occurredAt: today(), paymentMethod: "Efectivo", reference: "", notes: "", proofData: "" }, fields: [
      { key: "direction", label: "Tipo", options: directions }, { key: "concept", label: "Concepto" }, { key: "accountId", label: "Cuenta financiera", options: options(liquid) }, { key: "currency", label: "Moneda", options: currencies }, { key: "categoryId", label: "Categoría", options: options(categories.filter(c => c.isActive)), optional: true }, { key: "amount", label: "Importe", type: "number" }, { key: "occurredAt", label: "Fecha", type: "date" }, { key: "paymentMethod", label: "Medio de pago" }, { key: "reference", label: "Referencia", optional: true }, { key: "proofData", label: "Comprobante (hasta 3 MiB)", type: "file", optional: true }, { key: "notes", label: "Observaciones", optional: true },
    ] });
  }
  function newTransfer() {
    open({ title: "Transferencia interna", description: "Una sola transacción entre efectivo y bancos de igual moneda. No constituye ingreso ni egreso comercial.", endpoint: "/finance/transfers", values: { fromAccountId: "", toAccountId: "", amount: "", currency: "ARS", occurredAt: today(), reference: "", notes: "" }, fields: [
      { key: "fromAccountId", label: "Cuenta de origen", options: options(liquid) }, { key: "toAccountId", label: "Cuenta de destino", options: options(liquid) }, { key: "amount", label: "Importe", type: "number" }, { key: "currency", label: "Moneda", options: currencies }, { key: "occurredAt", label: "Fecha", type: "date" }, { key: "reference", label: "Referencia", optional: true }, { key: "notes", label: "Observaciones", optional: true },
    ] });
  }
  function newPayable() {
    open({ title: "Nueva deuda", description: "Registrar una obligación no retira dinero. El egreso se registra una única vez cuando se paga.", endpoint: "/finance/payables", values: { creditorName: "", creditorPhone: "", description: "", totalAmount: "", currency: "ARS", issueDate: today(), dueDate: "", category: "", notes: "" }, fields: [
      { key: "creditorName", label: "Acreedor / proveedor / persona" }, { key: "creditorPhone", label: "Teléfono para futuros avisos", optional: true }, { key: "description", label: "Concepto" }, { key: "totalAmount", label: "Importe total", type: "number" }, { key: "currency", label: "Moneda", options: currencies }, { key: "issueDate", label: "Fecha de generación", type: "date" }, { key: "dueDate", label: "Vencimiento", type: "date", optional: true }, { key: "category", label: "Categoría", optional: true }, { key: "notes", label: "Observaciones / contacto para avisos", optional: true },
    ] });
  }
  function newCheck() {
    open({ title: "Nuevo cheque manual", description: "Los recibidos ingresan a cartera, no a dinero disponible. Los emitidos se debitan solo al confirmar el débito bancario.", endpoint: "/finance/checks", values: { type: "RECEIVED", number: "", bankName: "", issuerName: "", beneficiaryName: "", amount: "", currency: "ARS", issueDate: today(), dueDate: today(), accountId: "", reference: "", notes: "", photoData: "" }, fields: [
      { key: "type", label: "Tipo", options: [{ value: "RECEIVED", label: "Recibido" }, { value: "ISSUED", label: "Emitido" }] }, { key: "number", label: "Número de cheque" }, { key: "bankName", label: "Banco" }, { key: "issuerName", label: "Emisor", optional: true }, { key: "beneficiaryName", label: "Beneficiario", optional: true }, { key: "amount", label: "Importe", type: "number" }, { key: "currency", label: "Moneda", options: currencies }, { key: "accountId", label: "Cartera / banco emisor", options: options(active) }, { key: "issueDate", label: "Emisión", type: "date" }, { key: "dueDate", label: "Vencimiento", type: "date" }, { key: "reference", label: "Operación / referencia", optional: true }, { key: "photoData", label: "Fotografía (hasta 3 MiB)", type: "file", optional: true }, { key: "notes", label: "Observaciones", optional: true },
    ] });
  }
  function pay(p: Row) {
    open({ title: "Pago de deuda", description: `${p.creditorName}. Pendiente: ${money(p.balance, p.currency)}. La cuenta y la deuda se actualizan juntas.`, endpoint: `/finance/payables/${p.id}/payments`, values: { accountId: "", amount: String(p.balance), paidAt: today(), notes: "" }, fields: [
      { key: "accountId", label: "Cuenta utilizada", options: options(liquid.filter(a => a.currency === p.currency)) }, { key: "amount", label: "Importe", type: "number" }, { key: "paidAt", label: "Fecha del pago", type: "date" }, { key: "notes", label: "Observaciones", optional: true },
    ] });
  }
  function issuePayableCheck(p: Row) {
    open({ title: 'Emitir cheque a proveedor', description: `${p.creditorName} · Pendiente ${money(p.balance, p.currency)}. La deuda solo se reduce al confirmar el débito bancario.`, endpoint: '/finance/checks', values: { type: 'ISSUED', payableId: p.id, beneficiaryName: p.creditorName, number: '', bankName: '', amount: String(p.balance), currency: p.currency, accountId: '', issueDate: today(), dueDate: today() }, fields: [{ key: 'number', label: 'Número de cheque' }, { key: 'bankName', label: 'Banco' }, { key: 'accountId', label: 'Banco emisor', options: options(active.filter(a => a.type === 'BANK' && a.currency === p.currency)) }, { key: 'amount', label: 'Importe', type: 'number' }, { key: 'issueDate', label: 'Emisión', type: 'date' }, { key: 'dueDate', label: 'Vencimiento', type: 'date' }] });
  }
  function checkStatus(c: Row, status: string) {
    open({ title: status === "CLEARED" && c.type === "ISSUED" ? "Confirmar débito" : labels[status], description: `Cheque ${c.number}: ${money(c.amount, c.currency)}. La operación queda auditada.`, endpoint: `/finance/checks/${c.id}/status`, values: { status, settlementAccountId: c.type === "ISSUED" ? c.accountId : "", reason: "" }, fields: [
      ...(status === "CLEARED" ? [{ key: "settlementAccountId", label: c.type === "ISSUED" ? "Banco emisor" : "Banco de acreditación", options: options(active.filter(a => a.type === "BANK" && a.currency === c.currency && (c.type !== "ISSUED" || a.id === c.accountId))) }] : []),
      { key: "reason", label: "Motivo / observaciones", optional: !["REJECTED", "CANCELED"].includes(status) },
    ] });
  }
  async function history(accountId: string, title: string, payableId?: string) {
    try {
      const params = new URLSearchParams({ limit: "100" });
      if (accountId) params.set("accountId", accountId);
      if (payableId) params.set("payableId", payableId);
      setDetail({ title, rows: (await apiFetch<Row>(`/finance/movements?${params}`)).items });
    } catch (error) { setNotice({ type: "error", message: error instanceof Error ? error.message : "No se pudo consultar el historial." }); }
  }
  function reverse(m: Row) {
    open({ title: "Revertir operación", description: "Se agrega una contrapartida sin modificar el asiento original. Si es una transferencia o acreditación se revierten ambas cuentas juntas.", endpoint: `/finance/movements/${m.id}/void`, values: { reason: "" }, fields: [{ key: "reason", label: "Motivo de reversión" }] });
  }
  function filterField(key: string, label: string, choices?: { value: string; label: string }[], type = "text") {
    return <div key={key} className="min-w-0"><Label htmlFor={`filter-${key}`}>{label}</Label>{choices ? <select id={`filter-${key}`} className={selectClass} value={filters[key]} onChange={e => setFilter(key, e.target.value)}><option value="">Todos</option>{choices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : <Input id={`filter-${key}`} type={type} value={filters[key]} onChange={e => setFilter(key, e.target.value)} />}</div>;
  }
  const shownChecks = items.filter(c => (!filters.status || c.status === filters.status) && (!filters.currency || c.currency === filters.currency) && (!filters.type || c.type === filters.type) && (!filters.q || `${c.number} ${c.bankName} ${c.issuerName} ${c.beneficiaryName}`.toLowerCase().includes(filters.q.toLowerCase())));

  return <div className="space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h1 className="text-2xl font-semibold text-ink">{titles[section]}</h1><p className="mt-1 text-sm text-ink-muted">Saldos reales y trazables. Pesos y dólares por separado, sin conversiones automáticas.</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={load} disabled={loading}><RefreshCw className="h-4 w-4" /> Actualizar</Button>
        {section === "accounts" && can("finance.movements.write") && <Button variant="secondary" onClick={newTransfer}>Transferir</Button>}
        {can(`finance.${section}.write`) && <Button onClick={{ accounts: newAccount, movements: newMovement, payables: newPayable, checks: newCheck }[section]}><Plus className="h-4 w-4" />{{ accounts: "Nueva cuenta", movements: "Nuevo movimiento", payables: "Nueva deuda", checks: "Nuevo cheque" }[section]}</Button>}
      </div>
    </div>
    {notice && <StatusMessage type={notice.type} message={notice.message} />}
    <Card><CardContent className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
      {section !== "accounts" && filterField("q", "Buscar")}
      {section !== "accounts" && filterField("currency", "Moneda", currencies)}
      {(section === "accounts" || section === "movements") && <>{filterField("dateFrom", "Desde", undefined, "date")}{filterField("dateTo", "Hasta", undefined, "date")}</>}
      {section === "movements" && <>{filterField("direction", "Tipo", directions)}{filterField("accountId", "Cuenta", options(accounts))}{filterField("categoryId", "Categoría", options(categories))}</>}
      {section === "payables" && filterField("status", "Estado", ["PENDING", "PARTIALLY_PAID", "PAID", "OVERDUE"].map(value => ({ value, label: value === "PENDING" ? "Pendiente" : labels[value] })))}
      {section === "checks" && <>{filterField("status", "Estado", ["PENDING", "DEPOSITED", "CLEARED", "DELIVERED", "REJECTED", "CANCELED"].map(value => ({ value, label: labels[value] })))}{filterField("type", "Tipo de cheque", [{ value: "RECEIVED", label: "Recibido" }, { value: "ISSUED", label: "Emitido" }])}</>}
    </CardContent></Card>
    {loading && <p className="text-sm text-ink-muted" role="status">Cargando información financiera…</p>}

    {section === "accounts" && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {currencies.map(c => <Card key={c.value}><CardContent className="p-5"><p className="text-sm text-ink-muted">Disponible {c.value}</p><p className="mt-2 text-2xl font-semibold text-ink">{money(summary?.totals[c.value].available, c.value)}</p><p className="mt-2 text-xs text-ink-muted">Efectivo: {money(summary?.totals[c.value].cash, c.value)} · Bancos: {money(summary?.totals[c.value].bank, c.value)}</p></CardContent></Card>)}
        <Card><CardContent className="space-y-2 p-5"><p className="text-sm text-ink-muted">Cartera de cheques (no disponible)</p>{currencies.map(c => <p key={c.value} className="font-semibold">{money(summary?.totals[c.value].checks, c.value)}</p>)}</CardContent></Card>
        <Card><CardContent className="space-y-2 p-5"><p className="text-sm text-ink-muted">Obligaciones pendientes</p>{currencies.map(c => <p key={c.value} className="font-semibold">{money(summary?.debts.totals[c.value], c.value)}</p>)}</CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>Apertura y conciliación financiera</CardTitle></CardHeader><CardContent className="space-y-3 text-sm">
        <p>Ventas, cobros y compras anteriores no generan movimientos automáticos en esta etapa. No vuelvas a cargar como ingresos los importes incluidos en los saldos iniciales.</p>
        {summary?.opening ? <p>Apertura: <strong>{formatDate(summary.opening.openingDate)}</strong> · {summary.opening.reconciliationNotes}</p> : <><p className="text-amber-800">Acta general de apertura pendiente. Cada cuenta aplica su propia fecha de corte.</p>{can("config.write") && can("finance.accounts.write") && <Button variant="secondary" onClick={() => open({ title: "Confirmar apertura financiera", description: "La fecha y el acta serán inalterables. Conciliá efectivo, bancos, cheques e históricos antes de confirmar.", endpoint: "/finance/opening", values: { openingDate: today(), reconciliationNotes: "" }, fields: [{ key: "openingDate", label: "Fecha de apertura", type: "date" }, { key: "reconciliationNotes", label: "Acta de conciliación / históricos incluidos" }] })}>Registrar acta de apertura</Button>}</>}
      </CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        {accounts.map(a => <Card key={a.id}><CardContent className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-ink">{a.name}</h2><Badge variant={a.isActive ? "success" : "outline"}>{a.isActive ? "Activa" : "Inactiva"}</Badge></div><p className="text-sm text-ink-muted">{labels[a.type] || a.type} · {a.currency} {a.bankName && `· ${a.bankName}`}</p><p className="text-2xl font-semibold">{money(a.currentBalance, a.currency)}</p><p className="text-xs text-ink-muted">Apertura {formatDate(a.openingDate)} · Saldo inicial {money(a.openingBalance, a.currency)}</p><div className="flex flex-wrap gap-2">
          {can("finance.movements.read") && <Button size="sm" variant="secondary" onClick={() => history(a.id, `Historial: ${a.name}`)}>Historial</Button>}
          {can("finance.accounts.write") && <Button size="sm" variant="secondary" onClick={() => open({ title: "Administrar cuenta", description: "El saldo, la moneda y la fecha de apertura no se editan. Para desactivar, el saldo debe estar conciliado en cero.", endpoint: `/finance/accounts/${a.id}`, method: "PATCH", values: { name: a.name, bankName: a.bankName || "", isActive: String(a.isActive), notes: a.notes || "" }, fields: [{ key: "name", label: "Nombre" }, { key: "bankName", label: "Banco", optional: true }, { key: "isActive", label: "Estado", options: [{ value: "true", label: "Activa" }, { value: "false", label: "Inactiva" }] }, { key: "notes", label: "Observaciones", optional: true }] })}>Administrar</Button>}
          {a.type === "CASH" && a.isActive && can("finance.cash_audits.write") && !audits.some(s => s.accountId === a.id && s.status === "OPEN") && <Button size="sm" onClick={() => open({ title: "Abrir caja", description: `${a.name} · Saldo de apertura ${money(a.currentBalance, a.currency)}. Los movimientos quedan registrados durante la sesión.`, endpoint: "/finance/cash-audits/open", values: { accountId: a.id, notes: "" }, fields: [{ key: "notes", label: "Observaciones", optional: true }] })}>Abrir arqueo</Button>}
        </div></CardContent></Card>)}
      </div>
      {!accounts.length && !loading && <p className="text-sm text-ink-muted">No hay cuentas financieras. Creá una para comenzar.</p>}
      <Card><CardHeader><CardTitle>Ingresos y egresos del período</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{currencies.map(c => <div key={c.value}><p className="font-medium">{c.value}</p><p className="text-emerald-700">Ingresos: {money(summary?.period.income[c.value], c.value)}</p><p className="text-red-700">Egresos: {money(summary?.period.expense[c.value], c.value)}</p></div>)}<p className="text-xs text-ink-muted sm:col-span-2">Excluye apertura, transferencias internas y traslados de cheques. Por defecto: mes actual.</p></CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle>Próximos vencimientos</CardTitle></CardHeader><CardContent className="space-y-3">{summary?.debts.items.map((p: Row) => <div key={p.id} className="border-b border-surface-border pb-2 text-sm"><strong>{p.creditorName}</strong> · {money(p.balance, p.currency)}<p className="text-ink-muted">{p.description} · {p.dueDate ? formatDate(p.dueDate) : "Sin vencimiento"}</p></div>)}{summary?.checks.upcoming.map((c: Row) => <div key={c.id} className="text-sm">Cheque {c.number} · {money(c.amount, c.currency)} · {formatDate(c.dueDate)} <Status status={c.status} /></div>)}{!summary?.debts.items.length && !summary?.checks.upcoming.length && <p className="text-sm text-ink-muted">Sin vencimientos registrados.</p>}</CardContent></Card>
        <Card><CardHeader><CardTitle>Últimos movimientos</CardTitle></CardHeader><CardContent className="space-y-3">{summary?.lastMovements.slice(0, 8).map((m: Row) => <MovementCard key={m.id} movement={m} />)}<Link href="/ingresos-egresos" className="text-sm underline">Ver todos los movimientos</Link></CardContent></Card></div>
      {can("finance.cash_audits.read") && <Card><CardHeader><CardTitle>Arqueos y cierres de caja</CardTitle></CardHeader><CardContent className="grid gap-4 md:grid-cols-2">{!audits.length && <p className="text-sm text-ink-muted">Sin arqueos registrados.</p>}{audits.map(a => <div key={a.id} className="space-y-2 rounded-xl border border-surface-border p-4 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{a.account.name} ({a.account.currency})</strong><Status status={a.status} /></div><p>{formatDateTime(a.createdAt)} · {a.createdBy?.name}</p><p>Apertura: {money(a.openingBalance, a.account.currency)} · Ingresos: {money(a.periodIncome, a.account.currency)} · Egresos: {money(a.periodExpense, a.account.currency)}</p><p>Esperado {money(a.expectedBalance, a.account.currency)} · Contado {money(a.countedBalance, a.account.currency)}</p><p className={Number(a.difference) === 0 ? "text-emerald-700" : "text-amber-800"}>Diferencia: {money(a.difference, a.account.currency)} ({Number(a.difference) < 0 ? "faltante" : Number(a.difference) > 0 ? "sobrante" : "sin diferencia"})</p><p className="text-ink-muted">{a.notes}</p>{a.status === "OPEN" && can("finance.cash_audits.write") && <Button size="sm" onClick={() => open({ title: "Cerrar caja", description: "Ingresá el dinero contado físicamente. La diferencia queda registrada sin ajustar saldos.", endpoint: `/finance/cash-audits/${a.id}/close`, values: { countedBalance: "", notes: "" }, fields: [{ key: "countedBalance", label: "Dinero contado", type: "number" }, { key: "notes", label: "Observaciones", optional: true }] })}>Confirmar cierre</Button>}</div>)}</CardContent></Card>}
    </>}

    {section === "movements" && <>
      {can("finance.movements.write") && <Card><CardContent className="flex flex-wrap gap-2 p-4"><Button variant="secondary" onClick={() => open({ title: "Nueva categoría", description: "Clasificación personalizada de movimientos.", endpoint: "/finance/categories", values: { name: "", kind: "EXPENSE" }, fields: [{ key: "name", label: "Nombre" }, { key: "kind", label: "Tipo", options: directions }] })}>Nueva categoría</Button><Button variant="secondary" onClick={() => setDetail({ title: "Administrar categorías", rows: categories })}>Administrar categorías</Button></CardContent></Card>}
      <div className="grid gap-4 lg:grid-cols-2">{items.map(m => <Card key={m.id}><CardContent className="space-y-3 p-5"><MovementCard movement={m} />{m.status === "CONFIRMED" && !["OPENING_BALANCE", "REVERSAL", "CHECK_CUSTODY_IN", "CHECK_CUSTODY_OUT"].includes(m.type) && can("finance.movements.write") && <Button size="sm" variant="secondary" onClick={() => reverse(m)}>Revertir operación</Button>}</CardContent></Card>)}</div>
    </>}
    {section === "payables" && <div className="grid gap-4 lg:grid-cols-2">{items.map(p => <Card key={p.id}><CardContent className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{p.creditorName}</h2><Status status={p.status} /></div><p className="text-sm">{p.description}</p><p className="text-sm text-ink-muted">Generada {formatDate(p.issueDate)} · Vence {p.dueDate ? formatDate(p.dueDate) : "sin fecha"}</p><p>Total {money(p.totalAmount, p.currency)} · Pagado {money(p.paidAmount, p.currency)}</p><p className="text-xl font-semibold">Pendiente {money(p.balance, p.currency)}</p><p className="text-sm text-ink-muted">{p.notes}</p><div className="flex flex-wrap gap-2">{can("finance.payables.write") && !["PAID", "CANCELED"].includes(p.status) && <><Button size="sm" onClick={() => pay(p)}>Registrar pago</Button><Button size="sm" variant="secondary" onClick={() => open({ title: "Editar obligación", description: "El importe no se modifica; los pagos tienen su propio historial.", endpoint: `/finance/payables/${p.id}`, method: "PATCH", values: { creditorName: p.creditorName, description: p.description, dueDate: p.dueDate?.slice(0, 10) || "", notes: p.notes || "" }, fields: [{ key: "creditorName", label: "Acreedor" }, { key: "description", label: "Concepto" }, { key: "dueDate", label: "Vencimiento", type: "date", optional: true }, { key: "notes", label: "Observaciones", optional: true }] })}>Editar</Button></>}{can("finance.movements.read") && <Button size="sm" variant="secondary" onClick={() => history("", `Pagos: ${p.creditorName}`, p.id)}>Historial de pagos</Button>}</div></CardContent></Card>)}</div>}
    {section === "checks" && <div className="grid gap-4 lg:grid-cols-2">{shownChecks.map(c => <Card key={c.id}><CardContent className="space-y-3 p-5"><div className="flex flex-wrap justify-between gap-2"><h2 className="font-semibold">Cheque {c.number}</h2><Status status={c.status} /></div><p className="text-sm">{labels[c.type]} · {c.bankName} · {c.type === "RECEIVED" ? c.issuerName : c.beneficiaryName}</p><p className="text-xl font-semibold">{money(c.amount, c.currency)}</p><p className="text-sm">Emisión {c.issueDate ? formatDate(c.issueDate) : "sin fecha"} · Vence {formatDate(c.dueDate)}</p><p className="text-sm text-ink-muted">{c.account?.name} {c.settlementAccount?.name && `→ ${c.settlementAccount.name}`}</p>{c.photoUrl && <a href={c.photoUrl} target="_blank" rel="noreferrer" className="text-sm underline">Ver fotografía protegida</a>}{c.payment && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Vinculado a venta <Link className="underline" href="/ventas">{c.payment.sale?.saleNumber}</Link>. {c.financiallyManaged ? 'Integrado con cartera, banco y cobranza.' : 'Histórico: requiere conciliación administrativa.'}</p>}{c.payableId && <p className="break-all text-xs text-ink-muted">Obligación de proveedor: {c.payableId}</p>}<div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => setDetail({ title: `Historial cheque ${c.number}`, rows: c.history })}>Historial</Button>{can("finance.checks.write") && (!c.payment || can('sales.write')) && c.financiallyManaged && !["CLEARED", "CANCELED", "REJECTED", "DELIVERED"].includes(c.status) && <>
        {c.type === "RECEIVED" && c.status === "PENDING" && <Button size="sm" variant="secondary" onClick={() => checkStatus(c, "DEPOSITED")}>Depositar</Button>}<Button size="sm" onClick={() => checkStatus(c, "CLEARED")}>{c.type === "RECEIVED" ? "Acreditar" : "Confirmar débito"}</Button>{!c.payment && <Button size="sm" variant="secondary" onClick={() => checkStatus(c, "DELIVERED")}>Entregar</Button>}<Button size="sm" variant="secondary" onClick={() => checkStatus(c, "REJECTED")}>Rechazar</Button><Button size="sm" variant="secondary" onClick={() => checkStatus(c, "CANCELED")}>Anular</Button>
      </>}{can("finance.checks.write") && c.type === "ISSUED" && c.status === "DELIVERED" && <Button size="sm" onClick={() => checkStatus(c, "CLEARED")}>Confirmar débito</Button>}{can('finance.checks.write') && c.status === 'CLEARED' && (c.payment || c.payableId) && <Button size="sm" variant="secondary" onClick={() => checkStatus(c, 'REJECTED')}>Rechazar y revertir</Button>}</div></CardContent></Card>)}</div>}
    {section !== "accounts" && !loading && !(section === "checks" ? shownChecks : items).length && <p className="text-sm text-ink-muted">Sin registros para los filtros seleccionados.</p>}
    {["movements", "payables"].includes(section) && <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />}

    <Dialog open={!!editor} onOpenChange={value => { if (!value && !saving) setEditor(null); }}><DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto"><DialogHeader><DialogTitle>{editor?.title}</DialogTitle><DialogDescription>{editor?.description}</DialogDescription></DialogHeader>
      {editor?.endpoint.match(/^\/finance\/payables\/[^/]+\/payments$/) && can('finance.checks.write') && <Button type="button" variant="outline" onClick={() => { const p = items.find(p => editor.endpoint === `/finance/payables/${p.id}/payments`); if (p) issuePayableCheck(p); }}>Pagar con cheque emitido</Button>}
      {editor && <form onSubmit={submit} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2">{editor.fields.map(field => {
        let choices = field.options;
        if (field.key === "categoryId") choices = options(categories.filter(c => c.isActive && c.kind === editor.values.direction));
        if (editor.endpoint === "/finance/checks" && field.key === "accountId") choices = options(active.filter(a => a.currency === editor.values.currency && a.type === (editor.values.type === "RECEIVED" ? "CHECK_WALLET" : "BANK")));
        return <div key={field.key} className="min-w-0"><Label htmlFor={`edit-${field.key}`}>{field.label}{field.optional ? " (opcional)" : ""}</Label>{choices ? <select className={selectClass} id={`edit-${field.key}`} value={editor.values[field.key] || ""} required={!field.optional} onChange={e => setEditor(current => current && ({ ...current, values: { ...current.values, [field.key]: e.target.value, ...(field.key === "direction" ? { categoryId: "" } : {}) } }))}><option value="">Seleccionar</option>{choices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : field.type === "file" ? <Input id={`edit-${field.key}`} type="file" accept={field.key === "photoData" ? "image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/webp,application/pdf"} onChange={async e => {
          const file = e.target.files?.[0]; if (!file) return;
          if (file.size > 3 * 1024 * 1024) { setNotice({ type: "error", message: "El archivo supera 3 MiB." }); e.target.value = ""; return; }
          const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
          setEditor(current => current && ({ ...current, values: { ...current.values, [field.key]: data } }));
        }} /> : <Input id={`edit-${field.key}`} type={field.type || "text"} required={!field.optional} min={field.type === "number" ? "0" : undefined} step={field.type === "number" ? "0.01" : undefined} value={editor.values[field.key] || ""} onChange={e => setEditor(current => current && ({ ...current, values: { ...current.values, [field.key]: e.target.value } }))} />}</div>;
      })}</div>{notice?.type === "error" && <StatusMessage type="error" message={notice.message} />}<div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={saving} onClick={() => setEditor(null)}>Cancelar</Button><Button type="submit" disabled={saving}>{saving ? "Guardando…" : "Confirmar"}</Button></div></form>}
    </DialogContent></Dialog>
    <Dialog open={!!detail} onOpenChange={value => { if (!value) setDetail(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto"><DialogHeader><DialogTitle>{detail?.title}</DialogTitle><DialogDescription>Historial auditable. Los registros financieros no se eliminan.</DialogDescription></DialogHeader><div className="space-y-4">{!detail?.rows.length && <p className="text-sm text-ink-muted">Sin registros.</p>}{detail?.rows.map((row, index) => <div key={row.id || index} className="rounded-lg border border-surface-border p-3 text-sm">{row.direction ? <MovementCard movement={row} /> : row.kind ? <><p>{row.name} · {labels[row.kind]} · {row.isActive ? "Activa" : "Inactiva"}</p><Button size="sm" variant="secondary" onClick={() => { setDetail(null); open({ title: "Editar categoría", description: "Los movimientos existentes conservan su historial.", endpoint: `/finance/categories/${row.id}`, method: "PATCH", values: { name: row.name, isActive: String(row.isActive) }, fields: [{ key: "name", label: "Nombre" }, { key: "isActive", label: "Estado", options: [{ value: "true", label: "Activa" }, { value: "false", label: "Inactiva" }] }] }); }}>Editar / desactivar</Button></> : <><p>{formatDateTime(row.createdAt)} · Usuario {row.actorUserId || "Sistema"}</p><p>{row.before?.status && `${labels[row.before.status] || row.before.status} → `}{row.after?.status ? labels[row.after.status] || row.after.status : row.action}</p><p>{row.after?.reason}</p></>}</div>)}</div></DialogContent></Dialog>
  </div>;
}

function MovementCard({ movement: m }: { movement: Row }) {
  return <div className="space-y-1 border-b border-surface-border pb-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong className="break-words">{m.description}</strong><Status status={m.status} /></div><p className={m.direction === "INCOME" ? "font-semibold text-emerald-700" : "font-semibold text-red-700"}>{m.direction === "INCOME" ? "+" : "−"} {money(m.amount, m.currency)}</p><p className="text-ink-muted">{formatDateTime(m.occurredAt)} · {m.account?.name} · {m.category?.name || m.sourceType || m.type}</p><p className="text-xs text-ink-muted">{m.createdBy?.name} {m.paymentMethod && `· ${m.paymentMethod}`} {m.reference && `· ${m.reference}`}</p>{m.notes && <p className="text-xs">{m.notes}</p>}{m.proofUrl && <a href={m.proofUrl} target="_blank" rel="noreferrer" className="underline">Ver comprobante protegido</a>}</div>;
}
