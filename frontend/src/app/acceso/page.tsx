"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Lock, KeyRound, ArrowRight, ShieldCheck, UserRound, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { useAdminAuth, useClientAuth } from "@/components/auth/auth-provider";
import { LoadingScreen } from "@/components/auth/route-guards";

type AccessMode = "admin" | "cliente";

function AccesoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode: AccessMode = searchParams.get("modo") === "cliente" ? "cliente" : "admin";
  const [mode, setMode] = useState<AccessMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [clientCode, setClientCode] = useState("");
  const [adminError, setAdminError] = useState("");
  const [clientError, setClientError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { user: adminUser, loading: adminLoading, login: loginAdmin } = useAdminAuth();
  const { client, loading: clientLoading, login: loginClient } = useClientAuth();

  useEffect(() => {
    if (!adminLoading && adminUser) router.replace("/dashboard");
  }, [adminLoading, adminUser, router]);

  useEffect(() => {
    if (!clientLoading && client) router.replace("/portal/estado-cuenta");
  }, [clientLoading, client, router]);

  async function handleAdminSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAdminError("");
    if (!email.trim() || !password.trim()) {
      setAdminError("Ingresá tu correo y contraseña para continuar.");
      return;
    }
    setSubmitting(true);
    try {
      await loginAdmin(email.trim(), password);
      router.replace("/dashboard");
    } catch (error) {
      setAdminError(error instanceof Error ? error.message : "No se pudo iniciar sesión.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleClientSubmit(e: React.FormEvent) {
    e.preventDefault();
    setClientError("");
    const normalized = clientCode.replace(/\s+/g, "");
    if (!/^\d{12}$/.test(normalized)) {
      setClientError("Ingresá el código de 12 dígitos que te entregó la agencia.");
      return;
    }
    setSubmitting(true);
    try {
      await loginClient(normalized);
      setClientCode("");
      router.replace("/portal/estado-cuenta");
    } catch (error) {
      setClientError(error instanceof Error ? error.message : "No se pudo validar el código.");
    } finally {
      setSubmitting(false);
    }
  }

  if (adminLoading || clientLoading) return <LoadingScreen />;

  return (
    <div className="min-h-screen bg-[#F7F8FA] px-4 py-8 sm:px-6 sm:py-12">
      <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
        {/* Encabezado */}
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="relative mb-4 h-20 w-20 overflow-hidden rounded-2xl border border-surface-border bg-white shadow-card sm:h-24 sm:w-24">
            <Image
              src="/logo-sf-motos.jpeg"
              alt="Logo SF MOTOS"
              fill
              className="object-contain p-1.5"
              sizes="96px"
              priority
            />
          </div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">SF MOTOS</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Intelligence
          </h1>
          <p className="mt-1 text-sm text-ink-muted">Gestión empresarial</p>
        </div>

        {/* Selector de tipo de acceso */}
        <div className="mb-6 grid w-full max-w-xl grid-cols-2 gap-2 rounded-xl border border-surface-border bg-white p-1 shadow-card">
          <button
            type="button"
            onClick={() => setMode("admin")}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
              mode === "admin"
                ? "bg-gray-900 text-white"
                : "text-ink-muted hover:bg-gray-50 hover:text-ink"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            <span className="leading-tight">Acceso administrativo</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("cliente")}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-3 text-sm font-medium transition-colors ${
              mode === "cliente"
                ? "bg-gray-900 text-white"
                : "text-ink-muted hover:bg-gray-50 hover:text-ink"
            }`}
          >
            <UserRound className="h-4 w-4" />
            <span className="leading-tight">Soy cliente</span>
          </button>
        </div>

        <div className="grid w-full max-w-5xl gap-6 lg:grid-cols-2">
          {/* Acceso administrativo */}
          <Card className={mode === "admin" ? "border-gray-300" : "hidden lg:block lg:opacity-70"}>
            <CardContent className="p-6 sm:p-7">
              <div className="mb-6">
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100 text-ink">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <h2 className="text-lg font-semibold text-ink">Acceso administrativo</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Ingresá con tu correo y contraseña para gestionar la agencia.
                </p>
              </div>

              <form onSubmit={handleAdminSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Correo electrónico</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="nombre@sfmotos.com"
                      className="pl-10"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Contraseña</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                    <Input
                      id="password"
                      type="password"
                      autoComplete="current-password"
                      placeholder="Ingresá tu contraseña"
                      className="pl-10"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                    />
                  </div>
                </div>

                {adminError && (
                  <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    {adminError}
                  </p>
                )}

                <Button type="submit" className="h-11 w-full bg-gray-900 hover:bg-black" disabled={submitting}>
                  {submitting ? "Ingresando…" : "Ingresar al panel"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>
            </CardContent>
          </Card>

          {/* Acceso cliente */}
          <Card className={mode === "cliente" ? "border-gray-300" : "hidden lg:block lg:opacity-70"}>
            <CardContent className="p-6 sm:p-7">
              <div className="mb-6">
                <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-brand-soft text-brand">
                  <UserRound className="h-5 w-5" />
                </div>
                <h2 className="text-lg font-semibold text-ink">Consultar mi estado de cuenta</h2>
                <p className="mt-1 text-sm text-ink-muted">
                  Ingresá únicamente el código numérico de 12 dígitos que te entregó la agencia.
                </p>
              </div>

              <form onSubmit={handleClientSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="clientCode">Código de acceso</Label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                    <Input
                      id="clientCode"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="000000000000"
                      maxLength={12}
                      className="pl-10 tracking-[0.12em]"
                      value={clientCode}
                      onChange={(e) => setClientCode(e.target.value.replace(/\D/g, "").slice(0, 12))}
                      disabled={submitting}
                    />
                  </div>
                  <p className="text-xs text-ink-subtle">
                    Código privado, aleatorio y único. No compartas este código con terceros.
                  </p>
                </div>

                {clientError && (
                  <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    {clientError}
                  </p>
                )}

                <Button type="submit" className="h-11 w-full" disabled={submitting}>
                  {submitting ? "Validando…" : "Consultar estado de cuenta"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="mt-5 rounded-lg bg-surface-alt px-3 py-3 text-xs leading-5 text-ink-muted">
                Si no tenés tu código o no podés ingresar, comunicate con la agencia para recibir ayuda.
              </div>
            </CardContent>
          </Card>
        </div>

        <p className="mt-8 text-center text-xs text-ink-subtle">
          © {new Date().getFullYear()} SF MOTOS. Sistema de uso interno.
        </p>
      </div>
    </div>
  );
}

export default function AccesoPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <AccesoContent />
    </Suspense>
  );
}
