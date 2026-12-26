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
import { AdditionalInfo } from '@/components/shared/additional-info';
import { useQuickAction } from '@/lib/use-quick-action';
import { currencyLabel, displayLabel } from '@/lib/display-labels';
import { displayTotal, accountAmount } from '@/lib/operational-overview';

type Row = Record<string, any>;
type Section = "accounts" | "movements" | "payables" | "checks";
type Field = { key: string; label: string; type?: string; options?: { value: string; label: string }[]; optional?: boolean };
type Editor = { title: string; description: string; endpoint: string; method?: string; fields: Field[]; values: Row };
const today = () => new Date().toISOString().slice(0, 10);
const money = (value: any, currency: string) => value == null ? 'Sin información' : formatMoney(Number(value), currency, 2);
const currencies = [{ value: "ARS", label: "Pesos" }, { value: "USD", label: "Dólares" }];
const accountTypes = [{ value: "CASH", label: "Efectivo" }, { value: "BANK", label: "Banco" }, { value: "CHECK_WALLET", label: "Cartera de cheques" }];
const directions = [{ value: "INCOME", label: "Ingreso" }, { value: "EXPENSE", label: "Egreso" }];
const labels: Record<string, string> = { CASH: "Efectivo", BANK: "Banco", CHECK_WALLET: "Cartera de cheques", PENDING: "En cartera / pendiente", DEPOSITED: "Pendiente de acreditación", CLEARED: "Acreditado / debitado", DELIVERED: "Entregado", REJECTED: "Rechazado", CANCELED: "Anulado", REVERSED: "Revertido", CONFIRMED: "Confirmado", PARTIALLY_PAID: "Parcialmente pagada", PAID: "Pagada", OVERDUE: "Vencida", OPEN: "Abierta", RECEIVED: "Recibido", ISSUED: "Emitido", INCOME: "Ingreso", EXPENSE: "Egreso" };
const titles = { accounts: "Caja y bancos", movements: "Ingresos y gastos", payables: "Deudas de la agencia", checks: "Cheques" };
const selectClass = "w-full min-w-0 rounded-lg border border-surface-border bg-white px-3 py-2 text-sm";

function Status({ status }: { status: string }) {
  const variant = ["REJECTED", "OVERDUE"].includes(status) ? "danger" : ["PAID", "CLEARED", "CONFIRMED"].includes(status) ? "success" : status === "OPEN" || status === "DEPOSITED" ? "warning" : "outline";
  return <Badge variant={variant}>{labels[status] || 'Registrado'}</Badge>;
}

export function FinanceWorkspace({ section, view }: { section: Section; view?: 'audits' }) {
  const isAudits = view === 'audits';
  const { can } = useAdminAuth();
  const [summary, setSummary] = useState<Row | null>(null);
  const [cashFlow, setCashFlow] = useState<Row | null>(null);
  const [debtRows, setDebtRows] = useState<Row[] | null>(null);
  const [recent, setRecent] = useState<Row[] | null>(null);
  const [opening, setOpening] = useState<Row | null | undefined>(undefined);
  const [accounts, setAccounts] = useState<Row[]>([]);
  const [balances, setBalances] = useState<Row | null>(null);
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
    setBalances(null); setAccounts([]); setSummary(null); setCashFlow(null); setDebtRows(null); setRecent(null); setOpening(undefined);
    try {
      const params = new URLSearchParams({ page: String(page), limit: "15" });
      for (const [key, value] of Object.entries(filters)) if (value && (section === "movements" || (section === "payables" && ["q", "status", "currency"].includes(key)))) params.set(key, String(value));
      const accountData = can("finance.accounts.read") ? await apiFetch<Row>("/finance/accounts") : { items: [] };
      setAccounts(accountData.items);
      setBalances(accountData.totals || null);
      if (section === "accounts") {
        const period = new URLSearchParams();
        if (filters.dateFrom) period.set("dateFrom", filters.dateFrom);
        if (filters.dateTo) period.set("dateTo", filters.dateTo);
        if (!isAudits) {
          setSummary(null); setCashFlow(null); setDebtRows(null); setRecent(null);
          const read = async (allowed: boolean, request: () => Promise<void>) => { if (allowed) { try { await request(); } catch { setNotice({ type: 'error', message: 'Una parte del resumen no se pudo actualizar. Los datos faltantes no se consideran cero.' }); } } };
          await Promise.all([
            read(can('finance.accounts.read'), async () => setOpening(await apiFetch<Row | null>('/finance/opening'))),
            read(['accounts', 'movements', 'payables', 'checks'].every(s => can(`finance.${s}.read`)), async () => setSummary(await apiFetch<Row>(`/finance/summary?${period}`))),
            read(can('finance.movements.read'), async () => { setCashFlow(await apiFetch<Row>(`/finance/cash-flow?${period}`)); setRecent((await apiFetch<Row>('/finance/movements?limit=5')).items); }),
            read(can('finance.payables.read'), async () => { const rows: Row[] = []; for (let page = 1; ; page++) { const r = await apiFetch<Row>(`/finance/payables?limit=50&page=${page}`); rows.push(...r.items); if (page >= r.totalPages) break; } setDebtRows(rows.filter(p => p.balance > 0 && !['PAID', 'CANCELED'].includes(p.status))); }),
          ]);
        }
        if (can("finance.cash_audits.read")) setAudits((await apiFetch<Row>("/finance/cash-audits")).items);
      } else {
        const result = await apiFetch<Row>(`/finance/${section}?${params}`);
        setItems(result.items); setTotal(result.total ?? result.items.length); setPages(result.totalPages || 1);
        if (section === "movements") setCategories((await apiFetch<Row>("/finance/categories")).items);
      }
    } catch (error) { setNotice({ type: "error", message: error instanceof Error ? error.message : "No se pudieron cargar los datos." }); }
    finally { setLoading(false); }
  }, [section, page, filters, can, isAudits]);
  useEffect(() => { void load(); }, [load]);

  function open(next: Editor) { replay.current = { fingerprint: "", key: "" }; setNotice(null); setEditor(next); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editor || saving) return;
    if (!window.confirm("¿Confirmar la operación? Quedará registrada y no podrá eliminarse.")) return;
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
    open({ title: "Nueva cuenta financiera", description: "Definí el saldo con el que arranca esta cuenta. No se importan movimientos anteriores.", endpoint: "/finance/accounts", values: { name: "", type: "CASH", currency: "ARS", openingBalance: "0.00", openingDate: today(), bankName: "", notes: "" }, fields: [
      { key: "name", label: "Nombre" }, { key: "type", label: "Tipo de cuenta", options: accountTypes }, { key: "currency", label: "Moneda", options: currencies }, { key: "bankName", label: "Banco", optional: true }, { key: "openingBalance", label: "Saldo inicial", type: "number" }, { key: "openingDate", label: "Fecha de apertura", type: "date" }, { key: "notes", label: "Observaciones de conciliación", optional: true },
    ] });
  }
  function newMovement() {
    open({ title: "Registrar gasto", description: "Indicá qué pagaste, cuánto y desde qué cuenta. No vuelvas a cargar ventas ni cobros que el sistema ya registró.", endpoint: "/finance/movements", values: { direction: "EXPENSE", concept: "", accountId: "", currency: "ARS", categoryId: "", amount: "", occurredAt: today(), paymentMethod: "Efectivo", reference: "", notes: "", proofData: "" }, fields: [
      { key: "concept", label: "Concepto" }, { key: "amount", label: "Importe", type: "number" }, { key: "paymentMethod", label: "Medio de pago", options: [{ value: 'Efectivo', label: 'Efectivo' }, { value: 'Transferencia bancaria', label: 'Transferencia bancaria' }] }, { key: "accountId", label: "Cuenta financiera", options: options(liquid) }, { key: "currency", label: "Moneda", options: currencies }, { key: "categoryId", label: "Categoría", options: options(categories.filter(c => c.isActive)), optional: true }, { key: "occurredAt", label: "Fecha", type: "date" }, { key: "reference", label: "Referencia", optional: true }, { key: "proofData", label: "Comprobante (hasta 3 MiB)", type: "file", optional: true }, { key: "notes", label: "Observaciones", optional: true },
    ] });
  }
  function newTransfer() {
    open({ title: "Transferencia interna", description: "Pasá dinero entre tus propias cuentas de la misma moneda. No cuenta como ingreso ni gasto.", endpoint: "/finance/transfers", values: { fromAccountId: "", toAccountId: "", amount: "", currency: "ARS", occurredAt: today(), reference: "", notes: "" }, fields: [
      { key: "fromAccountId", label: "Cuenta de origen", options: options(liquid) }, { key: "toAccountId", label: "Cuenta de destino", options: options(liquid) }, { key: "amount", label: "Importe", type: "number" }, { key: "currency", label: "Moneda", options: currencies }, { key: "occurredAt", label: "Fecha", type: "date" }, { key: "reference", label: "Referencia", optional: true }, { key: "notes", label: "Observaciones", optional: true },
    ] });
  }
  function newIncome() { newMovement(); setEditor(current => current && ({ ...current, title: 'Registrar ingreso', values: { ...current.values, direction: 'INCOME' } })); }
  useQuickAction('gasto', newMovement, section === 'movements' && !loading && can('finance.movements.write'));
  useQuickAction('ingreso', newIncome, section === 'movements' && !loading && can('finance.movements.write'));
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
    if (c.exchangeId && status === 'DELIVERED') { setNotice({ type: 'error', message: 'Los cheques de Cambio de monedas no pueden endosarse ni entregarse a terceros.' }); return; }
    open({ title: status === "CLEARED" && c.type === "ISSUED" ? "Confirmar débito" : labels[status], description: `Cheque ${c.number}: ${money(c.amount, c.currency)}. Se registrará el cambio de estado.`, endpoint: `/finance/checks/${c.id}/status`, values: { status, settlementAccountId: c.type === "ISSUED" ? c.accountId : c.exchangeLeg?.accountId || "", reason: "" }, fields: [
      ...(status === "CLEARED" ? [{ key: "settlementAccountId", label: c.type === "ISSUED" ? "Banco emisor" : "Banco de acreditación", options: options(active.filter(a => a.type === "BANK" && a.currency === c.currency && (c.type !== "ISSUED" || a.id === c.accountId) && (!c.exchangeLeg || a.id === c.exchangeLeg.accountId))) }] : []),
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
    open({ title: "Revertir operación", description: "Se registra el ajuste equivalente sin borrar el movimiento original. Si es una transferencia o acreditación se ajustan ambas cuentas juntas.", endpoint: `/finance/movements/${m.id}/void`, values: { reason: "" }, fields: [{ key: "reason", label: "Motivo de reversión" }] });
  }
  function filterField(key: string, label: string, choices?: { value: string; label: string }[], type = "text") {
    return <div key={key} className="min-w-0"><Label htmlFor={`filter-${key}`}>{label}</Label>{choices ? <select id={`filter-${key}`} className={selectClass} value={filters[key]} onChange={e => setFilter(key, e.target.value)}><option value="">Todos</option>{choices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : <Input id={`filter-${key}`} type={type} value={filters[key]} onChange={e => setFilter(key, e.target.value)} />}</div>;
  }
  const shownChecks = items.filter(c => (!filters.status || c.status === filters.status) && (!filters.currency || c.currency === filters.currency) && (!filters.type || c.type === filters.type) && (!filters.q || `${c.number} ${c.bankName} ${c.issuerName} ${c.beneficiaryName}`.toLowerCase().includes(filters.q.toLowerCase())));

  function changeValue(key: string, value: string) {
    setEditor(current => {
      if (!current) return current;
      const values = { ...current.values, [key]: value };
      if (['accountId', 'fromAccountId'].includes(key)) {
        const account = accounts.find(a => a.id === value);
        if (account) { if ('currency' in values) values.currency = account.currency; if (key === 'fromAccountId') values.toAccountId = ''; }
      }
      if (key === 'paymentMethod' && current.endpoint === '/finance/movements') { values.accountId = ''; values.reference = ''; values.proofData = ''; }
      if (key === 'currency' || key === 'type') { values.accountId = ''; if (key === 'type' && value !== 'BANK') values.bankName = ''; }
      return { ...current, values };
    });
  }
  const manualEditor = editor?.endpoint === '/finance/movements';
  const transferEditor = editor?.endpoint === '/finance/transfers';
  const editorFields = editor?.fields.filter(f => {
    if (f.key === 'bankName' && editor.endpoint === '/finance/accounts') return editor.values.type === 'BANK';
    if (f.key === 'currency' && (manualEditor || transferEditor)) return false;
    if (f.key === 'issuerName') return editor.values.type === 'RECEIVED';
    if (f.key === 'beneficiaryName') return editor.values.type === 'ISSUED';
    return true;
  }) || [];
  const isExtra = (field: Field) => {
    if (manualEditor && editor?.values.paymentMethod === 'Transferencia bancaria' && ['reference', 'proofData'].includes(field.key)) return false;
    if (['occurredAt', 'paidAt', 'issueDate', 'openingDate'].includes(field.key)) return false;
    return field.optional;
  };
  function editorField(field: Field) {
    if (!editor) return null;
    let choices = field.options;
    if (field.key === 'categoryId') choices = options(categories.filter(c => c.isActive && c.kind === editor.values.direction));
    if (manualEditor && field.key === 'accountId') choices = options(liquid.filter(a => a.type === (editor.values.paymentMethod === 'Efectivo' ? 'CASH' : 'BANK')));
    if (transferEditor && field.key === 'toAccountId') choices = options(liquid.filter(a => a.currency === editor.values.currency && a.id !== editor.values.fromAccountId));
    if (editor.endpoint === '/finance/checks' && field.key === 'accountId') choices = options(active.filter(a => a.currency === editor.values.currency && a.type === (editor.values.type === 'RECEIVED' ? 'CHECK_WALLET' : 'BANK')));
    return <div key={field.key} className="min-w-0 space-y-1.5"><Label htmlFor={`edit-${field.key}`}>{field.label}{field.optional ? ' (opcional)' : ''}</Label>{choices ? <select id={`edit-${field.key}`} className={selectClass} required={!field.optional} value={editor.values[field.key] || ''} onChange={e => changeValue(field.key, e.target.value)}><option value="">Seleccionar</option>{choices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select> : field.type === 'file' ? <Input id={`edit-${field.key}`} type="file" accept={field.key === 'photoData' ? 'image/png,image/jpeg,image/webp' : 'image/png,image/jpeg,image/webp,application/pdf'} onChange={async e => {
      const file = e.target.files?.[0]; if (!file) return;
      if (file.size > 3 * 1024 * 1024) { setNotice({ type: 'error', message: 'El archivo supera 3 MiB.' }); e.target.value = ''; return; }
      const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });
      changeValue(field.key, data);
    }} /> : <Input id={`edit-${field.key}`} type={field.type || 'text'} required={!field.optional} min={field.type === 'number' ? '0' : undefined} step={field.type === 'number' ? '0.01' : undefined} value={editor.values[field.key] || ''} onChange={e => changeValue(field.key, e.target.value)} />}</div>;
  }
  const auditsPanel = <section className="space-y-4"><h2 className="text-base font-semibold">Arqueos y cierres de caja</h2><div className="grid gap-4 lg:grid-cols-2">{!audits.length && <p className="text-sm text-ink-muted">Sin arqueos registrados.</p>}{audits.map(a => <div key={a.id} className="space-y-3 rounded-2xl bg-surface-alt p-5 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{a.account.name} ({a.account.currency})</strong><Status status={a.status} /></div><p className="text-xs text-ink-muted">{formatDateTime(a.createdAt)} · {a.createdBy?.name}</p><div className="grid grid-cols-2 gap-3">{[['Saldo inicial', a.openingBalance], ['Ingresos', a.periodIncome], ['Egresos', a.periodExpense], ['Saldo esperado', a.expectedBalance], ['Importe contado', a.status === 'OPEN' ? null : a.countedBalance], ['Diferencia', a.status === 'OPEN' ? null : a.difference]].map(([label, value]) => <p key={label} className="min-w-0 break-words">{label}<br /><strong>{value == null ? 'Pendiente de conteo' : money(value, a.account.currency)}</strong></p>)}</div>{a.status !== 'OPEN' && <p className={`rounded-xl p-3 font-semibold ${Number(a.difference) < 0 ? 'bg-red-50 text-red-800' : Number(a.difference) > 0 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'}`}>{Number(a.difference) < 0 ? 'Faltante' : Number(a.difference) > 0 ? 'Sobrante' : 'Sin diferencias'} · {money(a.difference, a.account.currency)}</p>}{a.notes && <AdditionalInfo><p>{a.notes}</p></AdditionalInfo>}{a.status === 'OPEN' && can('finance.cash_audits.write') && <Button onClick={() => open({ title: 'Cerrar caja', description: 'Contá el dinero. Las diferencias se guardan sin cambiar el saldo.', endpoint: `/finance/cash-audits/${a.id}/close`, values: { countedBalance: '', notes: '' }, fields: [{ key: 'countedBalance', label: 'Dinero contado', type: 'number' }, { key: 'notes', label: 'Observaciones', optional: true }] })}>Confirmar cierre</Button>}</div>)}</div></section>;

  return <div className="space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div><h1 className="text-2xl font-semibold text-ink">{isAudits ? 'Arqueos' : titles[section]}</h1><p className="mt-1 text-sm text-ink-muted">{isAudits ? 'Abrí tu caja, contá el dinero y cerrá el día.' : 'Tu dinero, organizado por cuenta y moneda.'}</p></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={load} disabled={loading}><RefreshCw className="h-4 w-4" /> Actualizar</Button>
        {section === "accounts" && !isAudits && can("finance.movements.write") && <Button variant="secondary" onClick={newTransfer}>Transferir</Button>}
        {section === 'accounts' && !isAudits && can('finance.movements.write') && <><Button variant="outline" onClick={newIncome}>Registrar ingreso</Button><Button variant="outline" onClick={newMovement}>Registrar gasto</Button></>}
        {section === 'movements' && can('finance.movements.write') && <Button variant="outline" onClick={newIncome}>Registrar ingreso</Button>}
        {!isAudits && can(`finance.${section}.write`) && <Button onClick={{ accounts: newAccount, movements: newMovement, payables: newPayable, checks: newCheck }[section]}><Plus className="h-4 w-4" />{{ accounts: "Nueva cuenta", movements: "Registrar gasto", payables: "Nueva deuda", checks: "Nuevo cheque" }[section]}</Button>}
      </div>
    </div>
    {notice && <StatusMessage type={notice.type} message={notice.message} />}
    <details className="additional-info" open><summary>Buscar y filtrar</summary><div className="grid gap-3 py-3 sm:grid-cols-2 lg:grid-cols-4">
      {section !== "accounts" && filterField("q", "Buscar")}
      {section !== "accounts" && filterField("currency", "Moneda", currencies)}
      {(section === "accounts" || section === "movements") && <>{filterField("dateFrom", "Desde", undefined, "date")}{filterField("dateTo", "Hasta", undefined, "date")}</>}
      {section === "movements" && <>{filterField("direction", "Tipo", directions)}{filterField("accountId", "Cuenta", options(accounts))}{filterField("categoryId", "Categoría", options(categories))}</>}
      {section === "payables" && filterField("status", "Estado", ["PENDING", "PARTIALLY_PAID", "PAID", "OVERDUE"].map(value => ({ value, label: value === "PENDING" ? "Pendiente" : labels[value] })))}
      {section === "checks" && <>{filterField("status", "Estado", ["PENDING", "DEPOSITED", "CLEARED", "DELIVERED", "REJECTED", "CANCELED"].map(value => ({ value, label: labels[value] })))}{filterField("type", "Tipo de cheque", [{ value: "RECEIVED", label: "Recibido" }, { value: "ISSUED", label: "Emitido" }])}</>}
    </div></details>
    {loading && <p className="text-sm text-ink-muted" role="status">Cargando información financiera…</p>}

    {section === "accounts" && !isAudits && <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {currencies.map(c => <Card key={c.value}><CardContent className="p-5"><p className="text-sm text-ink-muted">Dinero disponible · {currencyLabel(c.value)}</p><p className="mt-2 break-words text-2xl font-semibold text-ink">{accountAmount(balances ? { items: accounts, totals: balances } : null, c.value)}</p><p className="mt-2 text-xs text-ink-muted">Efectivo: {accountAmount(balances ? { items: accounts, totals: balances } : null, c.value, 'cash')}</p><p className="mt-1 text-xs text-ink-muted">Bancos: {accountAmount(balances ? { items: accounts, totals: balances } : null, c.value, 'bank')}</p></CardContent></Card>)}
        <Card><CardContent className="space-y-2 p-5"><p className="text-sm text-ink-muted">Cheques en cartera · no son dinero disponible</p>{currencies.map(c => <p key={c.value} className="break-words font-semibold">{currencyLabel(c.value)}: {accountAmount(balances ? { items: accounts, totals: balances } : null, c.value, 'checks')}</p>)}</CardContent></Card>
        <Card><CardContent className="space-y-2 p-5"><p className="text-sm text-ink-muted">Obligaciones pendientes</p>{currencies.map(c => <p key={c.value} className="break-words font-semibold">{currencyLabel(c.value)}: {debtRows ? money(displayTotal(debtRows, c.value, 'balance'), c.value) : 'Sin información autorizada'}</p>)}</CardContent></Card>
      </div>
      <AdditionalInfo><div className="space-y-3 text-sm"><h2 className="font-medium">Saldos iniciales y operaciones anteriores</h2>
        <p>Las ventas, compras y cobranzas nuevas ya se actualizan automáticamente. Revisá los registros anteriores antes de incluirlos en una cuenta, para no contar dos veces el mismo dinero.</p>
        {opening === undefined ? <p>Fecha de inicio: sin información disponible.</p> : opening ? <p>Inicio: <strong>{formatDate(opening.openingDate)}</strong> · {opening.reconciliationNotes}</p> : <><p className="text-amber-800">Todavía no se confirmó la fecha de inicio de la agencia. Revisá los saldos anteriores antes de continuar.</p>{can("config.write") && can("finance.accounts.write") && <Button variant="secondary" onClick={() => open({ title: "Confirmar fecha de inicio", description: "La fecha y las notas serán inalterables. Revisá efectivo, bancos, cheques e históricos antes de confirmar.", endpoint: "/finance/opening", values: { openingDate: today(), reconciliationNotes: "" }, fields: [{ key: "openingDate", label: "Fecha de inicio", type: "date" }, { key: "reconciliationNotes", label: "Notas sobre saldos anteriores" }] })}>Confirmar fecha de inicio</Button>}</>}
      </div></AdditionalInfo>
      <div className="grid gap-4 lg:grid-cols-2">
        {accounts.map(a => <Card key={a.id}><CardContent className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold text-ink">{a.name}</h2><Badge variant={a.isActive ? "success" : "outline"}>{a.isActive ? "Activa" : "Inactiva"}</Badge></div><p className="text-sm text-ink-muted">{labels[a.type] || 'Cuenta'} · {currencyLabel(a.currency)} {a.bankName && `· ${a.bankName}`}</p><p className="text-2xl font-semibold">{money(a.currentBalance, a.currency)}</p><p className="text-xs text-ink-muted">Apertura {formatDate(a.openingDate)} · Saldo inicial {money(a.openingBalance, a.currency)}</p><div className="flex flex-wrap gap-2">
          {can("finance.movements.read") && <Button size="sm" variant="secondary" onClick={() => history(a.id, `Historial: ${a.name}`)}>Historial</Button>}
          {can("finance.accounts.write") && <Button size="sm" variant="secondary" onClick={() => open({ title: "Administrar cuenta", description: "El saldo, la moneda y la fecha de inicio no se editan. Para desactivar la cuenta, primero debe quedar sin saldo pendiente.", endpoint: `/finance/accounts/${a.id}`, method: "PATCH", values: { name: a.name, bankName: a.bankName || "", isActive: String(a.isActive), notes: a.notes || "" }, fields: [{ key: "name", label: "Nombre" }, { key: "bankName", label: "Banco", optional: true }, { key: "isActive", label: "Estado", options: [{ value: "true", label: "Activa" }, { value: "false", label: "Inactiva" }] }, { key: "notes", label: "Observaciones", optional: true }] })}>Administrar</Button>}
          {a.type === "CASH" && a.isActive && can("finance.cash_audits.write") && !audits.some(s => s.accountId === a.id && s.status === "OPEN") && <Button size="sm" onClick={() => open({ title: "Abrir caja", description: `${a.name} · Saldo de apertura ${money(a.currentBalance, a.currency)}. Los movimientos quedan registrados durante la sesión.`, endpoint: "/finance/cash-audits/open", values: { accountId: a.id, notes: "" }, fields: [{ key: "notes", label: "Observaciones", optional: true }] })}>Abrir arqueo</Button>}
        </div></CardContent></Card>)}
      </div>
      {balances && !accounts.length && !loading && <p className="text-sm text-ink-muted">No hay cuentas financieras configuradas. Creá una para comenzar.</p>}
      <Card><CardHeader><CardTitle>Ingresos y gastos del período</CardTitle></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{currencies.map(c => <div key={c.value}><p className="font-medium">{currencyLabel(c.value)}</p><p className="text-emerald-700">Ingresos: {money(cashFlow?.period.income[c.value], c.value)}</p><p className="text-red-700">Gastos: {money(cashFlow?.period.expense[c.value], c.value)}</p></div>)}{can('finance.read') && <Link href="/reportes" className="text-sm text-brand">Ver resumen en Reportes →</Link>}</CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2"><Card><CardHeader><CardTitle>Próximos vencimientos</CardTitle></CardHeader><CardContent className="space-y-3">{debtRows ? debtRows.slice(0, 5).map((p: Row) => <div key={p.id} className="border-b border-surface-border pb-2 text-sm"><strong>{p.creditorName}</strong> · {money(p.balance, p.currency)}<p className="text-ink-muted">Pago de la agencia · {p.dueDate ? formatDate(p.dueDate) : 'Sin vencimiento'}</p></div>) : <p className="text-sm text-ink-muted">Obligaciones: sin información autorizada.</p>}{debtRows?.length === 0 && <p className="text-sm text-ink-muted">Sin obligaciones pendientes.</p>}{summary?.checks.upcoming.map((c: Row) => <div key={c.id} className="text-sm">Cheque a cobrar {c.number} · {money(c.amount, c.currency)} · {formatDate(c.dueDate)} <Status status={c.status} /></div>)}</CardContent></Card>
        <Card><CardHeader><CardTitle>Últimos movimientos</CardTitle></CardHeader><CardContent className="space-y-3">{recent ? recent.length ? recent.map((m: Row) => <MovementCard key={m.id} movement={m} />) : <p className="text-sm text-ink-muted">Sin movimientos registrados.</p> : <p className="text-sm text-ink-muted">Sin información autorizada.</p>}{can('finance.movements.read') && <Link href="/ingresos-egresos" className="text-sm underline">Ver todos los movimientos</Link>}</CardContent></Card></div>
      {can('finance.cash_audits.read') && <Link href="/arqueos" className="inline-flex min-h-11 items-center text-sm font-medium text-brand">Ver arqueos y cierres de caja →</Link>}
    </>}
    {isAudits && <><div className="flex flex-wrap gap-3">{accounts.filter(a => a.type === 'CASH' && a.isActive && !audits.some(s => s.accountId === a.id && s.status === 'OPEN')).map(a => can('finance.cash_audits.write') && <Button key={a.id} variant="outline" onClick={() => open({ title: 'Abrir caja', description: a.name, endpoint: '/finance/cash-audits/open', values: { accountId: a.id, notes: '' }, fields: [{ key: 'notes', label: 'Observaciones', optional: true }] })}>Abrir {a.name}</Button>)}</div>{auditsPanel}</>}

    {section === "movements" && <>
      {can("finance.movements.write") && <AdditionalInfo><div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => open({ title: "Nueva categoría", description: "Elegí cómo organizar tus movimientos.", endpoint: "/finance/categories", values: { name: "", kind: "EXPENSE" }, fields: [{ key: "name", label: "Nombre" }, { key: "kind", label: "Tipo", options: directions }] })}>Nueva categoría</Button><Button variant="secondary" onClick={() => setDetail({ title: "Administrar categorías", rows: categories })}>Administrar categorías</Button></div></AdditionalInfo>}
      <div className="grid gap-4 lg:grid-cols-2">{items.map(m => <Card key={m.id}><CardContent className="space-y-3 p-5"><MovementCard movement={m} />{m.status === "CONFIRMED" && !["OPENING_BALANCE", "REVERSAL", "CHECK_CUSTODY_IN", "CHECK_CUSTODY_OUT"].includes(m.type) && can("finance.movements.write") && <Button size="sm" variant="secondary" onClick={() => reverse(m)}>Revertir operación</Button>}</CardContent></Card>)}</div>
    </>}
    {section === "payables" && <div className="grid gap-4 lg:grid-cols-2">{items.map(p => <Card key={p.id}><CardContent className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{p.creditorName}</h2><Status status={p.status} /></div><p className="text-sm">{p.description}</p><p className="text-sm text-ink-muted">Generada {formatDate(p.issueDate)} · Vence {p.dueDate ? formatDate(p.dueDate) : "sin fecha"}</p><p>Total {money(p.totalAmount, p.currency)} · Pagado {money(p.paidAmount, p.currency)}</p><p className="text-xl font-semibold">Pendiente {money(p.balance, p.currency)}</p><p className="text-sm text-ink-muted">{p.notes}</p><div className="flex flex-wrap gap-2">{can("finance.payables.write") && !["PAID", "CANCELED"].includes(p.status) && <><Button size="sm" onClick={() => pay(p)}>Registrar pago</Button><Button size="sm" variant="secondary" onClick={() => open({ title: "Editar obligación", description: "El importe no se modifica; los pagos tienen su propio historial.", endpoint: `/finance/payables/${p.id}`, method: "PATCH", values: { creditorName: p.creditorName, description: p.description, dueDate: p.dueDate?.slice(0, 10) || "", notes: p.notes || "" }, fields: [{ key: "creditorName", label: "Acreedor" }, { key: "description", label: "Concepto" }, { key: "dueDate", label: "Vencimiento", type: "date", optional: true }, { key: "notes", label: "Observaciones", optional: true }] })}>Editar</Button></>}{can("finance.movements.read") && <Button size="sm" variant="secondary" onClick={() => history("", `Pagos: ${p.creditorName}`, p.id)}>Historial de pagos</Button>}</div></CardContent></Card>)}</div>}
    {section === 'checks' && <div className="grid gap-4 lg:grid-cols-2">{shownChecks.map(c => {
      const canManage = can('finance.checks.write') && (!c.payment || can('sales.write')) && (!c.payableId || can('finance.payables.write')) && (!c.exchangeId || can('finance.exchanges.write'));
      const pending = c.financiallyManaged && ['PENDING', 'DEPOSITED'].includes(c.status);
      return <Card key={c.id}><CardContent className="space-y-3 p-5"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold">Cheque {c.number}</h2><Status status={c.status} /></div><p className="text-sm text-ink-muted">{displayLabel(c.type)} · {c.bankName} · {c.type === 'RECEIVED' ? c.issuerName : c.beneficiaryName}</p><p className="metric-value text-2xl font-semibold">{money(c.amount, c.currency)}</p><p className="text-sm">Vence {formatDate(c.dueDate)}</p><p className="text-xs text-ink-muted">{c.account?.name}{c.settlementAccount?.name && ` → ${c.settlementAccount.name}`}</p>{c.payment && <p className="text-xs text-ink-muted">Venta <Link href={`/ventas?venta=${c.payment.saleId}`} className="underline">{c.payment.sale?.saleNumber}</Link>{!c.financiallyManaged && ' · Necesita revisar el registro anterior'}</p>}{c.payableId && <p className="text-xs text-ink-muted">Vinculado al pago de un proveedor.</p>}<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setDetail({ title: `Historial cheque ${c.number}`, rows: c.history })}>Historial</Button>{canManage && pending && <>{c.type === 'RECEIVED' && c.status === 'PENDING' && <Button variant="outline" onClick={() => checkStatus(c, 'DEPOSITED')}>Depositar</Button>}<Button onClick={() => checkStatus(c, 'CLEARED')}>{c.type === 'RECEIVED' ? 'Acreditar' : 'Confirmar débito'}</Button></>}{canManage && c.type === 'ISSUED' && c.status === 'DELIVERED' && <Button onClick={() => checkStatus(c, 'CLEARED')}>Confirmar débito</Button>}</div><AdditionalInfo title="Más opciones">{c.issueDate && <p className="text-sm">Emitido el {formatDate(c.issueDate)}</p>}{c.photoUrl && <a href={c.photoUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm underline">Ver fotografía</a>}<div className="flex flex-wrap gap-2">{canManage && pending && <>{!c.payment && <Button variant="outline" onClick={() => checkStatus(c, 'DELIVERED')}>Entregar</Button>}<Button variant="outline" onClick={() => checkStatus(c, 'REJECTED')}>Rechazar</Button><Button variant="outline" onClick={() => checkStatus(c, 'CANCELED')}>Anular</Button></>}{canManage && c.status === 'CLEARED' && (c.payment || c.payableId) && <Button variant="outline" onClick={() => checkStatus(c, 'REJECTED')}>Rechazar y revertir</Button>}</div></AdditionalInfo></CardContent></Card>;
    })}</div>}
    {section !== "accounts" && !loading && !(section === "checks" ? shownChecks : items).length && <p className="text-sm text-ink-muted">Sin registros para los filtros seleccionados.</p>}
    {["movements", "payables"].includes(section) && <Pagination page={page} totalPages={pages} total={total} onChange={setPage} />}

    <Dialog open={!!editor} onOpenChange={value => { if (!value && !saving) setEditor(null); }}><DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto"><DialogHeader><DialogTitle>{editor?.title}</DialogTitle><DialogDescription>{editor?.description}</DialogDescription></DialogHeader>
      {editor?.endpoint.match(/^\/finance\/payables\/[^/]+\/payments$/) && can('finance.checks.write') && <Button type="button" variant="outline" onClick={() => { const p = items.find(p => editor.endpoint === `/finance/payables/${p.id}/payments`); if (p) issuePayableCheck(p); }}>Pagar con cheque emitido</Button>}
      {editor && <form onSubmit={submit} className="space-y-4"><div className="grid gap-4">{editorFields.filter(f => !isExtra(f)).map(editorField)}</div>{editorFields.some(isExtra) && <AdditionalInfo><div className="grid gap-4">{editorFields.filter(isExtra).map(editorField)}</div></AdditionalInfo>}{manualEditor && editor.values.accountId && <p className="rounded-xl bg-surface-alt p-3 text-sm">{editor.values.direction === 'EXPENSE' ? 'Se descontarán' : 'Ingresarán'} {money(editor.values.amount, editor.values.currency)} · {accounts.find(a => a.id === editor.values.accountId)?.name}</p>}{notice?.type === "error" && <StatusMessage type="error" message={notice.message} />}<div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={saving} onClick={() => setEditor(null)}>Cancelar</Button><Button type="submit" disabled={saving}>{saving ? "Guardando…" : "Confirmar"}</Button></div></form>}
    </DialogContent></Dialog>
    <Dialog open={!!detail} onOpenChange={value => { if (!value) setDetail(null); }}><DialogContent><DialogHeader><DialogTitle>{detail?.title}</DialogTitle><DialogDescription>Los registros y sus correcciones se conservan en el historial.</DialogDescription></DialogHeader><div className="mt-4 space-y-4">{!detail?.rows.length && <p className="text-sm text-ink-muted">Sin registros.</p>}{detail?.rows.map((row, index) => <div key={row.id || index} className="rounded-xl bg-surface-alt p-3 text-sm">{row.direction ? <MovementCard movement={row} /> : row.kind ? <><p>{row.name} · {displayLabel(row.kind)} · {row.isActive ? 'Activa' : 'Inactiva'}</p>{can('finance.movements.write') && <Button variant="outline" onClick={() => { setDetail(null); open({ title: 'Editar categoría', description: 'Los movimientos anteriores conservan su historial.', endpoint: `/finance/categories/${row.id}`, method: 'PATCH', values: { name: row.name, isActive: String(row.isActive) }, fields: [{ key: 'name', label: 'Nombre' }, { key: 'isActive', label: 'Estado', options: [{ value: 'true', label: 'Activa' }, { value: 'false', label: 'Inactiva' }] }] }); }}>Editar / desactivar</Button>}</> : <><p className="text-xs text-ink-muted">{formatDateTime(row.createdAt)} · Registrado por administración</p><p className="mt-2">{row.before?.status && `${displayLabel(row.before.status)} → `}{displayLabel(row.after?.status || row.action)}</p><p className="mt-1">{row.after?.reason}</p></>}</div>)}</div></DialogContent></Dialog>
  </div>;
}

function MovementCard({ movement: m }: { movement: Row }) {
  return <div className="space-y-2 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong className="break-words">{m.description}</strong><Status status={m.status} /></div><p className={m.direction === 'INCOME' ? 'font-semibold text-emerald-700' : 'font-semibold text-ink'}>{m.direction === 'INCOME' ? '+' : '−'} {money(m.amount, m.currency)}</p><p className="text-xs text-ink-muted">{formatDateTime(m.occurredAt)} · {m.account?.name}</p><AdditionalInfo title="Ver detalle"><p>{m.category?.name || displayLabel(m.sourceType || m.type)}</p><p>{m.createdBy?.name} {m.paymentMethod && `· ${m.paymentMethod}`} {m.reference && `· ${m.reference}`}</p>{m.notes && <p>{m.notes}</p>}{m.proofUrl && <a href={m.proofUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center underline">Ver comprobante</a>}</AdditionalInfo></div>;
}
