"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw, Search, ChevronRight, SlidersHorizontal } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { SupplierFormDialog } from "@/components/suppliers/supplier-form-dialog";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { formatDate } from "@/lib/utils";
import type { Paginated, SupplierRow } from "@/types/entities";

export default function ProveedoresPage() {
  const { can } = useAdminAuth();
  const canWrite = can("suppliers.write");

  const [items, setItems] = useState<SupplierRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "INACTIVE" | "ALL">("ACTIVE");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const LIMIT = 10;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: String(LIMIT), status });
      if (appliedSearch) params.set("q", appliedSearch);
      const data = await apiFetch<Paginated<SupplierRow>>(`/suppliers?${params.toString()}`);
      setItems(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudieron cargar los proveedores." });
    } finally {
      setLoading(false);
    }
  }, [page, status, appliedSearch]);

  useEffect(() => { load(); }, [load]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(search.trim());
  }

  function clearFilters() {
    setSearch("");
    setAppliedSearch("");
    setStatus("ACTIVE");
    setPage(1);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Proveedores y agencias</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Registro de proveedores donde SF MOTOS adquiere sus motos.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10">
            <RefreshCw className="h-4 w-4" />
          </Button>
          {canWrite && (
            <Button onClick={() => setFormOpen(true)} className="flex-1 sm:flex-none">
              <Plus className="h-4 w-4" />Nuevo proveedor
            </Button>
          )}
        </div>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <Card>
        <CardHeader>
          <CardTitle>Buscar proveedores</CardTitle>
          <CardDescription>Por nombre, CUIT, teléfono, correo o persona de contacto.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nombre, CUIT, teléfono o contacto"
                  aria-label="Buscar proveedores"
                  className="pl-9"
                />
              </div>
              <Button type="submit" className="min-h-11">Buscar</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-ink-subtle" />
              <Label htmlFor="supplier-status" className="sr-only">Estado</Label>
              <select
                id="supplier-status"
                value={status}
                onChange={(e) => { setStatus(e.target.value as "ACTIVE" | "INACTIVE" | "ALL"); setPage(1); }}
                className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="ACTIVE">Activos</option>
                <option value="INACTIVE">Archivados</option>
                <option value="ALL">Todos</option>
              </select>
              {(appliedSearch || status !== "ACTIVE") && (
                <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>Limpiar filtros</Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Listado de proveedores</CardTitle>
          <CardDescription>El archivado conserva todo el historial comercial.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-ink-muted">Cargando proveedores…</p>
          ) : items.length === 0 ? (
            <EmptyState
              title={appliedSearch || status !== "ACTIVE" ? "Sin resultados" : "Todavía no hay proveedores registrados"}
              description={
                appliedSearch || status !== "ACTIVE"
                  ? "Probá con otro término o cambiá el filtro de estado."
                  : "Cargá proveedores y agencias para organizar las compras de motos."
              }
            />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {items.map((s) => (
                  <div key={s.id} className="rounded-lg border border-surface-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/proveedores/${s.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand">
                          {s.name}
                        </Link>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          {s.phone}{s.cuit ? ` · CUIT ${s.cuit}` : ""}
                        </p>
                      </div>
                      <Badge variant={s.isActive ? "success" : "outline"}>
                        {s.isActive ? "Activo" : "Archivado"}
                      </Badge>
                    </div>
                    {s.contactName && <p className="mt-1 text-xs text-ink-subtle">Contacto: {s.contactName}</p>}
                    <div className="mt-3">
                      <Button asChild variant="outline" size="sm" className="min-h-10 w-full">
                        <Link href={`/proveedores/${s.id}`}>Ver ficha <ChevronRight className="h-3.5 w-3.5" /></Link>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead>
                    <tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                      <th className="pb-3 pr-4 font-medium">Proveedor</th>
                      <th className="pb-3 pr-4 font-medium">CUIT</th>
                      <th className="pb-3 pr-4 font-medium">Contacto</th>
                      <th className="pb-3 pr-4 font-medium">Alta</th>
                      <th className="pb-3 pr-4 font-medium">Estado</th>
                      <th className="pb-3 text-right font-medium">Acción</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((s) => (
                      <tr key={s.id} className="border-b border-surface-border last:border-0">
                        <td className="py-3 pr-4 font-medium text-ink">
                          <Link href={`/proveedores/${s.id}`} className="hover:text-brand">{s.name}</Link>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{s.cuit ?? "—"}</td>
                        <td className="py-3 pr-4 text-ink-muted">
                          <p className="whitespace-nowrap">{s.phone}</p>
                          <p className="text-xs text-ink-subtle">{s.contactName || s.email || "—"}</p>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{formatDate(s.createdAt)}</td>
                        <td className="py-3 pr-4">
                          <Badge variant={s.isActive ? "success" : "outline"}>
                            {s.isActive ? "Activo" : "Archivado"}
                          </Badge>
                        </td>
                        <td className="py-3 text-right">
                          <Button asChild variant="outline" size="sm">
                            <Link href={`/proveedores/${s.id}`}>Ver ficha</Link>
                          </Button>
                        </td>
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

      <SupplierFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        onSaved={() => {
          setNotice({ type: "success", message: "Proveedor creado correctamente." });
          setPage(1);
          setStatus("ACTIVE");
          load();
        }}
      />
    </div>
  );
}
