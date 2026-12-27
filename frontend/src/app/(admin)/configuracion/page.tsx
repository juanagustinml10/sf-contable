"use client";
import { ModuleHeader } from '@/components/layout/module-header';

import Link from 'next/link';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { AdditionalInfo } from '@/components/shared/additional-info';
import { PortalContactSettings } from '@/components/clients/portal-contact-settings';

export default function ConfiguracionPage() {
  const { can } = useAdminAuth();
  const links = [
    { title: 'Usuarios y permisos', text: 'Quién puede entrar y qué puede hacer.', href: '/usuarios', permission: 'users.read' },
    { title: 'Cuentas de la agencia', text: 'Efectivo, bancos y saldos iniciales.', href: '/caja-bancos', permission: 'finance.accounts.read' },
    { title: 'Revisar operaciones anteriores', text: 'Identificar registros anteriores sin duplicar dinero.', href: '/conciliacion', permission: 'finance.movements.read' },
  ].filter(i => can(i.permission));
  return <div className="space-y-7"><ModuleHeader title="Configuración" /><PortalContactSettings /><div className="grid gap-4 lg:grid-cols-3">{links.map(i => <Link key={i.href} href={i.href} className="rounded-2xl bg-surface-alt p-5"><h2 className="text-base font-semibold">{i.title}</h2><p className="mt-2 text-sm leading-6 text-ink-muted">{i.text}</p><p className="mt-5 text-sm font-medium text-brand">Abrir →</p></Link>)}</div><section className="max-w-2xl"><h2 className="text-base font-semibold">Seguridad y actividad</h2><p className="mt-2 text-sm leading-6 text-ink-muted">Cada operación conserva su historial. Podés consultarlo en clientes, motos, ventas, cuentas y cheques. Los permisos se administran desde Usuarios y permisos.</p></section><AdditionalInfo><p className="text-sm leading-6 text-ink-muted">El asistente y las notificaciones mantienen su acceso en estas pestañas, pero aún no están habilitados. No se aplican intereses ni conversiones de moneda automáticamente.</p></AdditionalInfo></div>;
}
