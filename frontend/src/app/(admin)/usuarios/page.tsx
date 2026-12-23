"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, UserCheck, UserX, KeyRound, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { StatusMessage } from "@/components/shared/status-message";
import { apiFetch } from "@/lib/api";
import { useAdminAuth } from "@/components/auth/auth-provider";
import type { ManagedUser, RoleInfo } from "@/types/auth";

type UserFormState = {
  name: string;
  email: string;
  password: string;
  roleId: string;
  status: "ACTIVE" | "INACTIVE";
};

const EMPTY_FORM: UserFormState = { name: "", email: "", password: "", roleId: "", status: "ACTIVE" };

export default function UsuariosPage() {
  const { can } = useAdminAuth();
  const canWrite = can("users.write");
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [roles, setRoles] = useState<RoleInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<UserFormState>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [newPassword, setNewPassword] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [usersData, rolesData] = await Promise.all([
        apiFetch<ManagedUser[]>("/users"),
        apiFetch<RoleInfo[]>("/users/roles"),
      ]);
      setUsers(usersData);
      setRoles(rolesData);
    } catch (e) {
      setNotice({ type: "error", message: e instanceof Error ? e.message : "No se pudieron cargar los usuarios." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, roleId: roles.find((r) => r.code === "EMPLEADO")?.id || "" });
    setFormOpen(true);
  }

  function openEdit(u: ManagedUser) {
    setEditingId(u.id);
    setForm({ name: u.name, email: u.email, password: "", roleId: u.role.id, status: u.status });
    setFormOpen(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setNotice(null);
    try {
      if (editingId) {
        await apiFetch(`/users/${editingId}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            roleId: form.roleId,
            status: form.status,
          }),
        });
        setNotice({ type: "success", message: "Usuario actualizado correctamente." });
      } else {
        await apiFetch("/users", {
          method: "POST",
          body: JSON.stringify({
            name: form.name,
            email: form.email,
            password: form.password,
            roleId: form.roleId,
          }),
        });
        setNotice({ type: "success", message: "Usuario creado correctamente." });
      }
      setFormOpen(false);
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "No se pudo guardar el usuario." });
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleStatus(u: ManagedUser) {
    setNotice(null);
    try {
      await apiFetch(`/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: u.status === "ACTIVE" ? "INACTIVE" : "ACTIVE" }),
      });
      setNotice({ type: "success", message: `Usuario ${u.status === "ACTIVE" ? "desactivado" : "activado"}.` });
      await load();
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "No se pudo cambiar el estado." });
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget) return;
    setSubmitting(true);
    setNotice(null);
    try {
      await apiFetch(`/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ newPassword }),
      });
      setNotice({ type: "success", message: `Contraseña restablecida para ${resetTarget.email}. Las sesiones activas fueron cerradas.` });
      setResetTarget(null);
      setNewPassword("");
    } catch (err) {
      setNotice({ type: "error", message: err instanceof Error ? err.message : "No se pudo restablecer la contraseña." });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink">Usuarios</h1>
          <p className="mt-2 text-sm text-ink-muted">
            Administración de usuarios internos, roles y acceso al sistema.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={load} aria-label="Recargar">
            <RefreshCw className="h-4 w-4" />
          </Button>
          {canWrite && (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Nuevo usuario
            </Button>
          )}
        </div>
      </div>

      {notice && <StatusMessage type={notice.type} message={notice.message} onClose={() => setNotice(null)} />}

      <Card>
        <CardHeader>
          <CardTitle>Usuarios del sistema</CardTitle>
          <CardDescription className="mt-1">Los permisos se validan en el backend según el rol asignado.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-8 text-center text-sm text-ink-muted">Cargando usuarios…</p>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="space-y-3 md:hidden">
                {users.map((u) => (
                  <div key={u.id} className="rounded-lg border border-surface-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink">{u.name}</p>
                        <p className="truncate text-xs text-ink-muted">{u.email}</p>
                      </div>
                      <Badge variant={u.status === "ACTIVE" ? "success" : "outline"}>
                        {u.status === "ACTIVE" ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>
                    <p className="mt-2 text-xs text-ink-muted">Rol: <span className="font-medium text-ink">{u.role.name}</span></p>
                    {canWrite && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" onClick={() => openEdit(u)}><Pencil className="h-3.5 w-3.5" />Editar</Button>
                        <Button variant="outline" size="sm" onClick={() => toggleStatus(u)}>
                          {u.status === "ACTIVE" ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                          {u.status === "ACTIVE" ? "Desactivar" : "Activar"}
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => { setResetTarget(u); setNewPassword(""); }}>
                          <KeyRound className="h-3.5 w-3.5" />Contraseña
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead>
                    <tr className="border-b border-surface-border text-left text-xs uppercase tracking-wide text-ink-subtle">
                      <th className="pb-3 pr-4 font-medium">Usuario</th>
                      <th className="pb-3 pr-4 font-medium">Rol</th>
                      <th className="pb-3 pr-4 font-medium">Estado</th>
                      <th className="pb-3 pr-4 font-medium">Último ingreso</th>
                      {canWrite && <th className="pb-3 text-right font-medium">Acciones</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id} className="border-b border-surface-border last:border-0">
                        <td className="py-3 pr-4">
                          <p className="font-medium text-ink">{u.name}</p>
                          <p className="text-xs text-ink-muted">{u.email}</p>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted">{u.role.name}</td>
                        <td className="py-3 pr-4">
                          <Badge variant={u.status === "ACTIVE" ? "success" : "outline"}>
                            {u.status === "ACTIVE" ? "Activo" : "Inactivo"}
                          </Badge>
                        </td>
                        <td className="py-3 pr-4 text-ink-muted">
                          {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString("es-AR") : "—"}
                        </td>
                        {canWrite && (
                          <td className="py-3">
                            <div className="flex items-center justify-end gap-2">
                              <Button variant="outline" size="sm" onClick={() => openEdit(u)}><Pencil className="h-3.5 w-3.5" />Editar</Button>
                              <Button variant="outline" size="sm" onClick={() => toggleStatus(u)}>
                                {u.status === "ACTIVE" ? "Desactivar" : "Activar"}
                              </Button>
                              <Button variant="outline" size="sm" onClick={() => { setResetTarget(u); setNewPassword(""); }}>
                                <KeyRound className="h-3.5 w-3.5" />Contraseña
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Crear / Editar usuario */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent>
          <DialogTitle>{editingId ? "Editar usuario" : "Nuevo usuario"}</DialogTitle>
          <DialogDescription>
            {editingId ? "Modificá los datos, rol o estado del usuario." : "Completá los datos para crear un acceso administrativo."}
          </DialogDescription>
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="u-name">Nombre y apellido</Label>
              <Input id="u-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-email">Correo electrónico</Label>
              <Input id="u-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-role">Rol</Label>
              <select
                id="u-role"
                required
                className="flex h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
                value={form.roleId}
                onChange={(e) => setForm({ ...form, roleId: e.target.value })}
              >
                <option value="">Seleccioná un rol</option>
                {roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            {!editingId && (
              <div className="space-y-2">
                <Label htmlFor="u-pass">Contraseña inicial</Label>
                <Input id="u-pass" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                <p className="text-xs text-ink-subtle">Mínimo 8 caracteres.</p>
              </div>
            )}
            {editingId && (
              <div className="space-y-2">
                <Label htmlFor="u-status">Estado</Label>
                <select
                  id="u-status"
                  className="flex h-11 w-full rounded-lg border border-surface-border bg-white px-3 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand/20"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as "ACTIVE" | "INACTIVE" })}
                >
                  <option value="ACTIVE">Activo</option>
                  <option value="INACTIVE">Inactivo</option>
                </select>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>Cancelar</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Guardando…" : "Guardar"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Restablecer contraseña */}
      <Dialog open={Boolean(resetTarget)} onOpenChange={(v) => !v && setResetTarget(null)}>
        <DialogContent>
          <DialogTitle>Restablecer contraseña</DialogTitle>
          <DialogDescription>
            Se cerrarán todas las sesiones activas de {resetTarget?.email}.
          </DialogDescription>
          <form onSubmit={handleResetPassword} className="mt-5 space-y-4">
            <div className="space-y-2">
              <Label htmlFor="u-newpass">Nueva contraseña</Label>
              <Input id="u-newpass" type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              <p className="text-xs text-ink-subtle">Mínimo 8 caracteres.</p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setResetTarget(null)}>Cancelar</Button>
              <Button type="submit" disabled={submitting}>{submitting ? "Aplicando…" : "Restablecer"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
