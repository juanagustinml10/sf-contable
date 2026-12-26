"use client";

import { useEffect, useId, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/utils";

type Account = { id: string; name: string; type: string; currency: string; isActive: boolean; currentBalance: number };

export function AccountSelect({ value, onChange, currency, method, label = "Cuenta financiera", autoSelect = false }: { value: string; onChange: (value: string) => void; currency: string; method: string; label?: string; autoSelect?: boolean }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState("");
  const id = useId();
  useEffect(() => { apiFetch<{ items: Account[] }>("/finance/accounts").then(r => setAccounts(r.items)).catch(e => setError(e.message)); }, []);
  const type = method === "CASH" ? "CASH" : method === "CHECK" ? "CHECK_WALLET" : "BANK";
  const compatible = accounts.filter(a => a.isActive && a.currency === currency && a.type === type);
  useEffect(() => { if (value && !compatible.some(a => a.id === value)) onChange(""); }, [value, currency, method, accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (autoSelect && !value && compatible.length === 1) onChange(compatible[0].id); }, [autoSelect, value, currency, method, accounts]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="min-w-0 space-y-1.5"><label htmlFor={id} className="text-sm font-medium">{method === "CHECK" ? "Cartera de cheques (no disponible)" : label}</label><select id={id} required value={value} onChange={e => onChange(e.target.value)} className="h-11 w-full min-w-0 rounded-lg border border-surface-border bg-white px-3 text-sm"><option value="">Seleccionar cuenta · {currency}</option>{compatible.map(a => <option key={a.id} value={a.id}>{a.name} · {formatMoney(a.currentBalance, a.currency)}</option>)}</select>{error && <p className="text-xs text-red-700">{error}</p>}</div>;
}

/** Retain a request key across retries; changed form data starts a different request. */
export function useOperationKey(open: boolean) {
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  useEffect(() => { if (open) request.current = null; }, [open]);
  return (payload: Record<string, unknown>) => {
    const fingerprint = JSON.stringify(payload);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, key: crypto.randomUUID() };
    return { ...payload, idempotencyKey: request.current.key };
  };
}
