"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Plus,
  KeyRound,
  Ban,
  RefreshCw,
  Search,
  ChevronRight,
  SlidersHorizontal,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { StatusMessage } from "@/components/shared/status-message";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { AccessCodeBanner } from "@/components/shared/access-code-banner";
import { ClientFormDialog } from "@/components/clients/client-form-dialog";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import { formatDate } from "@/lib/utils";
import type { ClientRow, Paginated } from "@/types/entities";
import { useQuickAction } from '@/lib/use-quick-action';

export default function ClientesPage() {
  const { can } = useAdminAuth();
  const canWrite = can("clients.write");
  const canManageAccess = can("clients.manage_access");

  const [clients, setClients] = useState<ClientRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  useQuickAction('nuevo', () => setFormOpen(true), canWrite);
  const [generatedCode, setGeneratedCode] = useState<{ client: string; code: string } | null>(null);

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
      const params = new URLSearchParams({
        page: String(page),
        limit: String(LIMIT),
        status,
      });
      if (appliedSearch) params.set("q", appliedSearch);
      const data = await apiFetch<Paginated<ClientRow>>(`/clients?${params.toString()}`);
      setClients(data.items);
      setTotal(data.total);
      setTotalPages(data.totalPages);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudieron cargar los clientes." });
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

  async function regenerateCode(client: ClientRow) {
    setNotice(null);
    try {
      const data = await apiFetch<{ code: string }>(`/clients/${client.id}/access-code`, { method: "POST" });
      setGeneratedCode({ client: `${client.firstName} ${client.lastName}`, code: data.code });
      setNotice({ type: "success", message: "Código generado. Las sesiones anteriores del cliente fueron cerradas." });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "No se pudo generar el código." });
    }
  }

  async function revokeCode(client: ClientRow) {
    setNotice(null);
    try {
      await apiFetch(`/clients/${client.id}/access-code/revoke`, { method: "POST" });
      setNotice({ type: "success", message: "Acceso al portal revocado." });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "No se pudo revocar el acceso." });
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Clientes</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Registro, fichas y códigos privados de acceso al portal.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={load} aria-label="Recargar" className="min-h-10 min-w-10">
            <RefreshCw className="h-4 w-4" />
          </Button>
          {canWrite && (
            <Button onClick={() => setFormOpen(true)} className="flex-1 sm:flex-none">
              <Plus className="h-4 w-4" />Nuevo cliente
            </Button>
          )}
        </div>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      {generatedCode && (
        <AccessCodeBanner
          clientName={generatedCode.client}
          code={generatedCode.code}
          onDismiss={() => setGeneratedCode(null)}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Buscar clientes</CardTitle>
          <CardDescription>Por nombre, apellido, DNI o teléfono.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSearch} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Nombre, apellido, DNI o teléfono"
                  aria-label="Buscar clientes"
                  className="pl-9"
                />
              </div>
              <Button type="submit" className="min-h-11">Buscar</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-ink-subtle" />
              <Label htmlFor="client-status" className="sr-only">Estado</Label>
              <select
                id="client-status"
                value={status}
                onChange={(e) => { setStatus(e.target.value as "ACTIVE" | "INACTIVE" | "ALL"); setPage(1); }}
                className="h-10 rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
              >
                <option value="ACTIVE">Activos</option>
                <option value="INACTIVE">Archivados</option>
                <option value="ALL">Todos</option>
              </select>
              {(appliedSearch || status !== "ACTIVE") && (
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
          <CardTitle>Listado de clientes</CardTitle>
          <CardDescription>
            El código de acceso nunca se muestra en el listado; se entrega una sola vez al generarlo.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <p className="py-8 text-center text-sm text-ink-muted">Cargando clientes…</p>
          ) : clients.length === 0 ? (
            <EmptyState
              title={appliedSearch || status !== "ACTIVE" ? "Sin resultados" : "Todavía no hay clientes registrados"}
              description={
                appliedSearch || status !== "ACTIVE"
                  ? "Probá con otro término o cambiá el filtro de estado."
                  : "Cargá el primer cliente para habilitar su ficha y código de acceso."
              }
            />
          ) : (
            <>
              {/* Tarjetas mobile-first */}
              <div className="space-y-3 md:hidden">
                {clients.map((c) => (
                  <div key={c.id} className="rounded-lg border border-surface-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <Link href={`/clientes/${c.id}`} className="block truncate text-sm font-semibold text-ink hover:text-brand">
                          {c.lastName}, {c.firstName}
                        </Link>
                        <p className="mt-0.5 text-xs text-ink-muted">
                          DNI {c.documentNumber} · {c.phone}
                        </p>
                      </div>
                      <Badge variant={c.status === "ACTIVE" ? (c.accessCodeActive ? "success" : "warning") : "outline"}>
                        {c.status === "ACTIVE" ? (c.accessCodeActive ? "Activo" : "Sin acceso") : "Archivado"}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-ink-subtle">{c.address}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Button asChild variant="outline" size="sm" className="min-h-10">
                        <Link href={`/clientes/${c.id}`}>
                          Ver ficha <ChevronRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                      {canManageAccess && c.status === "ACTIVE" && (
                        <>
                          <Button variant="outline" size="sm" className="min-h-10" onClick={() => regenerateCode(c)}>
                            <KeyRound className="h-3.5 w-3.5" />
                            {c.accessCodeActive ? "Regenerar" : "Generar"}
                          </Button>
                          {c.accessCodeActive && (
                            <Button variant="ghost" size="sm" className="min-h-10" onClick={() => revokeCode(c)}>
                              <Ban className="h-3.5 w-3.5" />Revocar
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Tabla escritorio */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead>
                    <tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                      <th className="pb-3 pr-4 font-medium">Cliente</th>
                      <th className="pb-3 pr-4 font-medium">DNI</th>
                      <th className="pb-3 pr-4 font-medium">Contacto</th>
                      <th className="pb-3 pr-4 font-medium">Registro</th>
                      <th className="pb-3 pr-4 font-medium">Estado</th>
                      <th className="pb-3 text-right font-medium">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((c) => (
                      <tr key={c.id} className="border-b border-surface-border last:border-0">
                        <td className="py-3 pr-4">
                          <Link href={`/clientes/${c.id}`} className="font-medium text-ink hover:text-brand">
                            {c.lastName}, {c.firstName}
                          </Link>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{c.documentNumber}</td>
                        <td className="py-3 pr-4 text-ink-muted">
                          <p className="whitespace-nowrap">{c.phone}</p>
                          <p className="max-w-[220px] truncate text-xs text-ink-subtle">{c.address}</p>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted whitespace-nowrap">{formatDate(c.createdAt)}</td>
                        <td className="py-3 pr-4">
                          <Badge variant={c.status === "ACTIVE" ? (c.accessCodeActive ? "success" : "warning") : "outline"}>
                            {c.status === "ACTIVE" ? (c.accessCodeActive ? "Activo" : "Sin acceso") : "Archivado"}
                          </Badge>
                        </td>
                        <td className="py-3">
                          <div className="flex justify-end gap-2">
                            <Button asChild variant="outline" size="sm">
                              <Link href={`/clientes/${c.id}`}>Ver ficha</Link>
                            </Button>
                            {canManageAccess && c.status === "ACTIVE" && (
                              <>
                                <Button variant="outline" size="sm" onClick={() => regenerateCode(c)}>
                                  <KeyRound className="h-3.5 w-3.5" />
                                  {c.accessCodeActive ? "Regenerar" : "Generar"}
                                </Button>
                                {c.accessCodeActive && (
                                  <Button variant="ghost" size="sm" onClick={() => revokeCode(c)}>Revocar</Button>
                                )}
                              </>
                            )}
                          </div>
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

      <ClientFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        onSaved={({ client, accessCode }) => {
          setNotice({ type: "success", message: "Cliente creado correctamente." });
          if (accessCode) {
            setGeneratedCode({ client: `${client.firstName} ${client.lastName}`, code: accessCode });
          }
          setPage(1);
          setStatus("ACTIVE");
          load();
        }}
      />
    </div>
  );
}
