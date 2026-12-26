"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, LockKeyhole, KeyRound, ArrowRight, ShieldCheck, UserRound, AlertCircle, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const [showPassword, setShowPassword] = useState(false);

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
    <div className="flex min-h-svh flex-col bg-white text-[#202024] selection:bg-brand-soft selection:text-brand-dark">
      <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-5 py-5 sm:px-10 sm:py-7">
        <div className="flex min-w-0 items-center gap-3 sm:gap-4">
          <div className="relative h-[49px] w-[78px] shrink-0 overflow-hidden rounded-md bg-[#f7f7f7] sm:h-[58px] sm:w-[92px]">
            <Image
              src="/logo-sf-motos.jpeg"
              alt="Logo SF MOTOS"
              fill
              className="object-contain"
              sizes="(min-width: 640px) 92px, 78px"
              priority
            />
          </div>
          <div className="min-w-0 border-l border-[#e8e8eb] pl-3 sm:pl-4">
            <p className="text-[17px] font-bold tracking-[0.04em] sm:text-xl">SF MOTOS</p>
            <p className="mt-0.5 text-[12px] leading-5 text-[#65656f] sm:text-sm">Intelligence <span className="px-0.5 text-brand">·</span> Gestión empresarial</p>
          </div>
        </div>
        <div className="hidden items-center gap-2 text-xs font-medium text-[#65656f] sm:flex">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-brand" />
          Portal de acceso
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-[1120px] flex-1 items-center gap-12 px-4 py-5 min-[390px]:px-6 sm:px-10 sm:py-12 lg:grid-cols-[1fr_440px] lg:gap-16 lg:py-16 xl:gap-24">
        <aside className="hidden min-w-0 flex-col items-start lg:flex" aria-label="SF MOTOS Intelligence">
          <div className="mb-7 flex items-center gap-3">
            <span aria-hidden="true" className="h-[2px] w-8 bg-brand" />
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#65656f]">Una gestión más simple</p>
          </div>
          <h2 className="text-[54px] font-semibold leading-[1.06] tracking-[-0.045em] xl:text-[62px]">
            Todo en orden.<br />
            <span className="text-[#85858e]">Todo en un lugar.</span>
          </h2>
          <p className="mt-6 max-w-[350px] text-[17px] leading-7 text-[#65656f]">
            El día a día de tu agencia, conectado.<br />
            La información que necesitás, a tu alcance.
          </p>
          <div className="mt-12 w-full max-w-[360px] border-t border-[#e8e8eb]">
            <div className="flex items-start gap-4 border-b border-[#e8e8eb] py-5">
              <span aria-hidden="true" className="pt-0.5 font-mono text-[11px] text-brand">01</span>
              <div><p className="text-sm font-semibold">Para tu equipo</p><p className="mt-1 text-sm text-[#65656f]">Un espacio para administrar tu agencia.</p></div>
            </div>
            <div className="flex items-start gap-4 py-5">
              <span aria-hidden="true" className="pt-0.5 font-mono text-[11px] text-brand">02</span>
              <div><p className="text-sm font-semibold">Para tus clientes</p><p className="mt-1 text-sm text-[#65656f]">Su estado de cuenta, de forma privada.</p></div>
            </div>
          </div>
        </aside>

        <section className="mx-auto w-full min-w-0 max-w-[440px] overflow-hidden rounded-[22px] border border-[#e8e8eb] bg-white shadow-[0_2px_4px_rgba(24,24,27,0.02),0_16px_56px_-24px_rgba(24,24,27,0.16)]" aria-label="Ingresar a SF MOTOS Intelligence">
          <div className="px-5 pb-7 pt-5 min-[390px]:px-7 min-[390px]:pb-8 min-[390px]:pt-7 sm:px-8 sm:pb-9 sm:pt-8">
            <nav className="mb-7 grid grid-cols-2 gap-1 rounded-xl border border-[#ededf0] bg-[#f5f5f7] p-1" aria-label="Tipo de acceso">
              <button
                type="button"
                aria-pressed={mode === "admin"}
                aria-controls="admin-access"
                onClick={() => setMode("admin")}
                className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:text-sm ${mode === "admin" ? "bg-white text-[#202024] shadow-[0_1px_4px_rgba(0,0,0,0.08)]" : "text-[#65656f] hover:text-[#202024]"}`}
              >
                <ShieldCheck aria-hidden="true" className={`h-4 w-4 shrink-0 ${mode === "admin" ? "text-brand" : ""}`} />
                Administración
              </button>
              <button
                type="button"
                aria-pressed={mode === "cliente"}
                aria-controls="client-access"
                onClick={() => setMode("cliente")}
                className={`flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 py-2.5 text-[13px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:text-sm ${mode === "cliente" ? "bg-white text-[#202024] shadow-[0_1px_4px_rgba(0,0,0,0.08)]" : "text-[#65656f] hover:text-[#202024]"}`}
              >
                <UserRound aria-hidden="true" className={`h-4 w-4 shrink-0 ${mode === "cliente" ? "text-brand" : ""}`} />
                Soy cliente
              </button>
            </nav>

            <div id="admin-access" hidden={mode !== "admin"}>
              <div className="mb-7">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">Tu espacio de trabajo</p>
                <h1 className="text-[26px] font-semibold leading-[1.15] tracking-[-0.025em] min-[390px]:text-[29px]">Acceso administrativo</h1>
                <p className="mt-2.5 text-sm leading-6 text-[#65656f]">Ingresá con tu correo y contraseña para gestionar la agencia.</p>
              </div>

              <form onSubmit={handleAdminSubmit} className="space-y-5" aria-busy={submitting}>
                <div className="space-y-2">
                  <Label htmlFor="email" className="text-[13px] font-semibold text-[#3f3f46]">Correo electrónico</Label>
                  <div className="relative">
                    <Mail aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#85858e]" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="nombre@sfmotos.com"
                      className="h-[52px] rounded-xl border-[#dedee4] pl-11 text-base placeholder:text-[#94949d]"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      disabled={submitting}
                      aria-invalid={!!adminError}
                      aria-describedby={adminError ? "admin-error" : undefined}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password" className="text-[13px] font-semibold text-[#3f3f46]">Contraseña</Label>
                  <div className="relative">
                    <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#85858e]" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Ingresá tu contraseña"
                      className="h-[52px] rounded-xl border-[#dedee4] pl-11 pr-14 text-base placeholder:text-[#94949d]"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                      aria-invalid={!!adminError}
                      aria-describedby={adminError ? "admin-error" : undefined}
                    />
                    <button
                      type="button"
                      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      aria-pressed={showPassword}
                      aria-controls="password"
                      disabled={submitting}
                      onClick={() => setShowPassword(value => !value)}
                      className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[#65656f] hover:bg-[#f5f5f7] hover:text-[#202024] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
                    >
                      {showPassword ? <EyeOff aria-hidden="true" className="h-[18px] w-[18px]" /> : <Eye aria-hidden="true" className="h-[18px] w-[18px]" />}
                    </button>
                  </div>
                </div>

                {adminError && (
                  <p id="admin-error" role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-3 text-sm text-red-800">
                    <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    {adminError}
                  </p>
                )}

                <Button type="submit" className="h-[52px] w-full justify-between rounded-xl px-5 text-[15px] font-semibold shadow-[0_3px_8px_rgba(200,30,30,0.12)]" disabled={submitting}>
                  {submitting ? "Ingresando…" : "Iniciar sesión"}
                  <ArrowRight aria-hidden="true" className="h-[18px] w-[18px]" />
                </Button>
              </form>
              <p className="mt-5 text-center text-xs leading-5 text-[#71717b]">Acceso exclusivo para personal autorizado.</p>
            </div>

            <div id="client-access" hidden={mode !== "cliente"}>
              <div className="mb-7">
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-brand">Tu información, a mano</p>
                <h1 className="text-[26px] font-semibold leading-[1.15] tracking-[-0.025em] min-[390px]:text-[29px]">Consultar mi <br />estado de cuenta</h1>
                <p className="mt-2.5 text-sm leading-6 text-[#65656f]">Un acceso simple y privado a la información de tu cuenta.</p>
              </div>

              <form onSubmit={handleClientSubmit} className="space-y-5" aria-busy={submitting}>
                <div className="space-y-2">
                  <Label htmlFor="clientCode" className="text-[13px] font-semibold text-[#3f3f46]">Código privado de cliente</Label>
                  <div className="relative">
                    <KeyRound aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#85858e]" />
                    <Input
                      id="clientCode"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="000000000000"
                      maxLength={12}
                      className="h-14 rounded-xl border-[#dedee4] pl-11 text-lg tabular-nums tracking-[0.16em] placeholder:text-[#a0a0a9]"
                      value={clientCode}
                      onChange={(e) => setClientCode(e.target.value.replace(/\D/g, "").slice(0, 12))}
                      disabled={submitting}
                      aria-invalid={!!clientError}
                      aria-describedby={`client-code-help${clientError ? " client-error" : ""}`}
                    />
                  </div>
                  <p id="client-code-help" className="text-xs leading-5 text-[#71717b]">Ingresá los 12 dígitos que te entregó la agencia.</p>
                </div>

                {clientError && (
                  <p id="client-error" role="alert" className="flex items-start gap-2 rounded-xl border border-red-100 bg-red-50 px-3 py-3 text-sm text-red-800">
                    <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                    {clientError}
                  </p>
                )}

                <Button type="submit" className="h-[52px] w-full justify-between gap-2 rounded-xl px-4 text-[14px] font-semibold shadow-[0_3px_8px_rgba(200,30,30,0.12)] min-[390px]:px-5 min-[390px]:text-[15px]" disabled={submitting}>
                  {submitting ? "Validando…" : "Consultar estado de cuenta"}
                  <ArrowRight aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                </Button>
              </form>

              <p className="mt-5 text-center text-xs leading-5 text-[#71717b]">¿No tenés tu código? Solicitáselo a la agencia.<br />Recordá que es privado: no lo compartas.</p>
            </div>
          </div>
          <div className="flex items-center justify-center gap-2 border-t border-[#ededf0] bg-[#fafafa] px-4 py-4 text-[11px] font-medium tracking-wide text-[#71717b]">
            <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />
            Acceso privado <span aria-hidden="true" className="mx-0.5 text-[#c8c8ce]">/</span> SF MOTOS Intelligence
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-[1200px] flex-wrap items-center justify-center gap-x-4 gap-y-2 px-5 pb-5 pt-3 text-[11px] text-[#71717b] sm:justify-between sm:px-10 sm:pb-7 sm:pt-5">
        <p>© {new Date().getFullYear()} SF MOTOS. Todos los derechos reservados.</p>
        <p className="hidden items-center gap-2 sm:flex">
          <span aria-hidden="true" className="inline-block h-[2px] w-4 bg-brand" />
          Intelligence · Gestión empresarial
        </p>
      </footer>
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
