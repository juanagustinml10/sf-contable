"use client";
import { useSearchParams } from 'next/navigation';
import { useQuickAction } from '@/lib/use-quick-action';

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  ChevronRight,
  Lock,
  Unlock,
  Archive,
  RotateCcw,
  Bike,
  CircleHelp,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { MotorcycleFormDialog, loadMotorcycleSuppliers } from "@/components/motorcycles/motorcycle-form-dialog";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { formatDate, formatMoney } from "@/lib/utils";
import { currencyLabel } from "@/lib/display-labels";
import type { MotorcycleListResponse, MotorcycleRow, MotorcycleStatus, SupplierRow } from "@/types/entities";

function statusBadge(status: MotorcycleStatus) {
  if (status === "AVAILABLE") return <Badge variant="success">Disponible</Badge>;
  if (status === "RESERVED") return <Badge variant="warning">Reservada</Badge>;
  if (status === "SOLD") return <Badge variant="brand">Vendida</Badge>;
  return <Badge variant="outline">Archivada</Badge>;
}

function Thumb({ moto }: { moto: MotorcycleRow }) {
  if (!moto.photoUrl) {
    return (
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-surface-alt text-ink-subtle">
        <Bike className="h-5 w-5" />
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api${moto.photoUrl}`}
      alt={`${moto.brand} ${moto.model}`}
      className="h-12 w-12 shrink-0 rounded-lg object-cover"
    />
  );
}

export default function MotosPage() {
  const { can } = useAdminAuth();
  const canWrite = can("motorcycles.write");

  const [data, setData] = useState<MotorcycleListResponse | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<MotorcycleRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const routeQuery = useSearchParams();
  const routeStatus = routeQuery.get('estado');
  const [status, setStatus] = useState<"ACTIVE" | "ALL" | MotorcycleStatus>(() => routeStatus && ['AVAILABLE', 'SOLD', 'ALL', 'RESERVED', 'INACTIVE'].includes(routeStatus) ? routeStatus as MotorcycleStatus | 'ALL' : 'AVAILABLE');
  useEffect(() => { if (routeStatus && ['AVAILABLE', 'SOLD', 'ALL', 'RESERVED', 'INACTIVE'].includes(routeStatus)) { setStatus(routeStatus as MotorcycleStatus | 'ALL'); setPage(1); } }, [routeStatus]);
  useQuickAction('nueva', () => { setEditing(null); setFormOpen(true); }, canWrite);
  const [supplierId, setSupplierId] = useState("");
  const [page, setPage] = useState(1);
  const LIMIT = 10;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT), status });
      if (appliedSearch) params.set("q", appliedSearch);
      if (supplierId) params.set("supplierId", supplierId);
      const result = await apiFetch<MotorcycleListResponse>(`/motorcycles?${params.toString()}`);
      setData(result);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudieron cargar las motos." });
    } finally {
      setLoading(false);
    }
  }, [page, status, appliedSearch, supplierId]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    loadMotorcycleSuppliers()
      .then(setSuppliers)
      .catch(() => setSuppliers([]));
  }, []);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  function clearFilters() {
    setSearch("");
    setAppliedSearch("");
    setStatus("AVAILABLE");
    setSupplierId("");
    setPage(1);
  }

  async function runAction(moto: MotorcycleRow, action: "reserve" | "release-reservation" | "archive" | "restore") {
    setBusyId(moto.id);
    setNotice(null);
    try {
      await apiFetch(`/motorcycles/${moto.id}/${action}`, { method: "POST" });
      const messages = {
        reserve: "Moto reservada correctamente.",
        "release-reservation": "Reserva liberada; la unidad vuelve a estar disponible.",
        archive: "Moto archivada sin perder su historial.",
        restore: "Moto reactivada como disponible.",
      };
      setNotice({ type: "success", message: messages[action] });
      await load();
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudo completar la acción." });
    } finally {
      setBusyId(null);
    }
  }

  const stats = data?.stats;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Motos</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Tus motos, una por una. Consultá disponibilidad, precios y costos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10">
            <RefreshCw className="h-4 w-4" />
          </Button>
          {canWrite && (
            <Button
              onClick={() => { setEditing(null); setFormOpen(true); }}
              className="flex-1 sm:flex-none"
            >
              <Plus className="h-4 w-4" />Ingresar moto
            </Button>
          )}
        </div>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Disponibles</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{stats?.available ?? "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Reservadas</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{stats?.reserved ?? "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Vendidas</p>
            <p className="mt-1 text-2xl font-semibold text-ink">{stats?.sold ?? "—"}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-ink-muted">Capital invertido conocido (disponibles)</p>
            {stats && stats.knownCapitalByCurrency.length > 0 ? (
              <div className="mt-1 space-y-0.5">
                {stats.knownCapitalByCurrency.map((c) => (
                  <p key={c.currency} className="text-lg font-semibold text-ink">
                    {formatMoney(c.amount, c.currency, 2)}
                  </p>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm text-ink-subtle">Sin costo registrado</p>
            )}
          </CardContent>
        </Card>
      </div>

      {stats && stats.availableWithUnknownCost > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">
          <CircleHelp className="h-4 w-4 shrink-0" />
          <span>
            {stats.availableWithUnknownCost} unidad{stats.availableWithUnknownCost === 1 ? "" : "es"} disponible{stats.availableWithUnknownCost === 1 ? "" : "s"} con costo de adquisición desconocido: no se incluyen en el capital invertido ni se asume costo cero.
          </span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Buscar y filtrar</CardTitle>
          <CardDescription>Por marca, modelo, chasis o número de motor.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Marca, modelo, chasis o motor"
                  aria-label="Buscar motos"
                  className="pl-9"
                />
              </div>
              <Button type="submit" className="min-h-11">Buscar</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-ink-subtle" />
              <Label htmlFor="moto-status-filter" className="sr-only">Estado</Label>
              <select
                id="moto-status-filter"
                value={status}
                onChange={(e) => { setStatus(e.target.value as "ACTIVE" | "ALL" | MotorcycleStatus); setPage(1); }}
                className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="ACTIVE">Activas (sin archivadas)</option>
                <option value="AVAILABLE">Disponibles</option>
                <option value="RESERVED">Reservadas</option>
                <option value="SOLD">Vendidas</option>
                <option value="INACTIVE">Archivadas</option>
                <option value="ALL">Todas</option>
              </select>
              <Label htmlFor="moto-supplier-filter" className="sr-only">Proveedor</Label>
              <select
                id="moto-supplier-filter"
                value={supplierId}
                onChange={(e) => { setSupplierId(e.target.value); setPage(1); }}
                className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="">Todos los proveedores</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              {(appliedSearch || status !== "ACTIVE" || supplierId) && (
                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Unidades registradas</CardTitle>
          <CardDescription>Accedé a la ficha individual para ver costos, precios e historial.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-ink-muted">Cargando motos…</p>
          ) : !data || data.items.length === 0 ? (
            <EmptyState
              title={appliedSearch || status !== "ACTIVE" || supplierId ? "Sin resultados" : "Todavía no hay motos registradas"}
              description={
                appliedSearch || status !== "ACTIVE" || supplierId
                  ? "Probá con otro término o cambiá los filtros."
                  : "Ingresá la primera unidad con «Ingresar moto»."
              }
            />
          ) : (
            <>
              {/* Tarjetas mobile-first */}
              <div className="space-y-3 md:hidden">
                {data.items.map((m) => (
                  <div key={m.id} className="rounded-lg border border-surface-border p-4">
                    <div className="flex items-start gap-3">
                      <Thumb moto={m} />
                      <div className="min-w-0 flex-1">
                        <Link href={`/motos/${m.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand">
                          {m.brand} {m.model}
                        </Link>
                        <p className="text-xs text-ink-muted">{m.year || 'Año sin indicar'} · {currencyLabel(m.currency)}</p>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {statusBadge(m.status)}
                          {m.purchasePrice === null && <Badge variant="warning">Costo desconocido</Badge>}
                        </div>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className="text-ink-muted">Precio referencia</span>
                      <span className="font-semibold text-ink">{formatMoney(m.salePrice, m.currency, 2)}</span>
                    </div>
                    <p className="mt-1 text-xs text-ink-subtle">
                      Ingreso {formatDate(m.entryDate)}{m.supplier ? ` · ${m.supplier.name}` : ""}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button asChild variant="outline" size="sm" className="min-h-10">
                        <Link href={`/motos/${m.id}`}>Ver ficha <ChevronRight className="h-3.5 w-3.5" /></Link>
                      </Button>
                      {canWrite && m.status !== "SOLD" && m.status !== "INACTIVE" && (
                        <Button variant="outline" size="sm" className="min-h-10" disabled={busyId === m.id} onClick={() => { setEditing(m); setFormOpen(true); }}>
                          Editar
                        </Button>
                      )}
                      {canWrite && m.status === "AVAILABLE" && (
                        <Button variant="outline" size="sm" className="min-h-10" disabled={busyId === m.id} onClick={() => runAction(m, "reserve")}>
                          <Lock className="h-3.5 w-3.5" />Reservar
                        </Button>
                      )}
                      {canWrite && m.status === "RESERVED" && (
                        <Button variant="outline" size="sm" className="min-h-10" disabled={busyId === m.id} onClick={() => runAction(m, "release-reservation")}>
                          <Unlock className="h-3.5 w-3.5" />Liberar reserva
                        </Button>
                      )}
                      {canWrite && m.status !== "INACTIVE" && m.status !== "SOLD" && (
                        <Button variant="ghost" size="sm" className="min-h-10" disabled={busyId === m.id} onClick={() => runAction(m, "archive")}>
                          <Archive className="h-3.5 w-3.5" />Archivar
                        </Button>
                      )}
                      {canWrite && m.status === "INACTIVE" && (
                        <Button variant="ghost" size="sm" className="min-h-10" disabled={busyId === m.id} onClick={() => runAction(m, "restore")}>
                          <RotateCcw className="h-3.5 w-3.5" />Reactivar
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tabla escritorio */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead>
                    <tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                      <th className="pb-3 pr-4 font-medium">Unidad</th>
                      <th className="pb-3 pr-4 font-medium">Ingreso</th>
                      <th className="pb-3 pr-4 font-medium">Proveedor</th>
                      <th className="pb-3 pr-4 font-medium">Costo</th>
                      <th className="pb-3 pr-4 font-medium">Precio referencia</th>
                      <th className="pb-3 pr-4 font-medium">Estado</th>
                      <th className="pb-3 text-right font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((m) => (
                      <tr key={m.id} className="border-b border-surface-border last:border-0">
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-3">
                            <Thumb moto={m} />
                            <div>
                              <Link href={`/motos/${m.id}`} className="font-medium text-ink hover:text-brand">
                                {m.brand} {m.model}
                              </Link>
                              <p className="text-xs text-ink-subtle">
                                {m.year || 'Año sin indicar'}{m.color ? ` · ${m.color}` : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{formatDate(m.entryDate)}</td>
                        <td className="py-3 pr-4 text-ink-muted">{m.supplier?.name ?? "—"}</td>
                        <td className="py-3 pr-4 whitespace-nowrap">
                          {m.purchasePrice === null ? (
                            <Badge variant="warning">Desconocido</Badge>
                          ) : (
                            <span className="text-ink-muted">{formatMoney(m.purchasePrice, m.currency, 2)}</span>
                          )}
                        </td>
                        <td className="py-3 pr-4 font-semibold text-ink whitespace-nowrap">{formatMoney(m.salePrice, m.currency, 2)}</td>
                        <td className="py-3 pr-4">{statusBadge(m.status)}</td>
                        <td className="py-3">
                          <div className="flex justify-end gap-1.5">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/motos/${m.id}`}>Ficha</Link>
                            </Button>
                            {canWrite && m.status !== "SOLD" && m.status !== "INACTIVE" && (
                              <Button variant="outline" size="sm" disabled={busyId === m.id} onClick={() => { setEditing(m); setFormOpen(true); }}>
                                Editar
                              </Button>
                            )}
                            {canWrite && m.status === "AVAILABLE" && (
                              <Button variant="outline" size="sm" disabled={busyId === m.id} onClick={() => runAction(m, "reserve")}>
                                Reservar
                              </Button>
                            )}
                            {canWrite && m.status === "RESERVED" && (
                              <Button variant="outline" size="sm" disabled={busyId === m.id} onClick={() => runAction(m, "release-reservation")}>
                                Liberar
                              </Button>
                            )}
                            {canWrite && m.status !== "INACTIVE" && m.status !== "SOLD" && (
                              <Button variant="ghost" size="sm" disabled={busyId === m.id} onClick={() => runAction(m, "archive")}>
                                Archivar
                              </Button>
                            )}
                            {canWrite && m.status === "INACTIVE" && (
                              <Button variant="ghost" size="sm" disabled={busyId === m.id} onClick={() => runAction(m, "restore")}>
                                Reactivar
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination page={page} totalPages={data.totalPages} total={data.total} onChange={setPage} />
            </>
          )}
        </CardContent>
      </Card>

      <MotorcycleFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        motorcycle={editing}
        suppliers={suppliers}
        onSaved={() => {
          setNotice({ type: "success", message: editing ? "Moto actualizada correctamente." : "Moto ingresada correctamente." });
          load();
        }}
      />
    </div>
  );
}
