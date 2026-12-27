"use client";

import { FormEvent, useEffect, useState } from 'react';
import { useAdminAuth } from '@/components/auth/auth-provider';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { StatusMessage } from '@/components/shared/status-message';

export function PortalContactSettings() {
  const { can } = useAdminAuth();
  const [number, setNumber] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'error' | 'success'; message: string } | null>(null);
  useEffect(() => { apiFetch<{ whatsappNumber: string }>('/portal-settings').then(r => { setNumber(r.whatsappNumber); setReady(true); }).catch(() => setNotice({ type: 'error', message: 'No se pudo cargar el contacto del portal.' })); }, []);
  async function save(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice(null);
    try { await apiFetch('/portal-settings', { method: 'PUT', body: JSON.stringify({ whatsappNumber: number }) }); setNotice({ type: 'success', message: 'Contacto del portal actualizado.' }); }
    catch (e) { setNotice({ type: 'error', message: e instanceof Error ? e.message : 'No se pudo guardar.' }); }
    finally { setBusy(false); }
  }
  return <section className="max-w-2xl space-y-4 rounded-2xl border border-surface-border p-5"><div><h2 className="font-semibold">Contacto del portal de clientes</h2><p className="mt-2 text-sm text-ink-muted">El botón «Contactar con SF MOTOS» abre WhatsApp. No envía mensajes automáticamente.</p></div><form onSubmit={save} className="space-y-3"><Label htmlFor="agency-whatsapp">Número de WhatsApp con código de país</Label><Input id="agency-whatsapp" value={number} onChange={e => setNumber(e.target.value)} inputMode="numeric" pattern="[0-9]{10,15}|^$" maxLength={15} disabled={!ready || busy || !can('config.write')} aria-describedby="agency-whatsapp-help" /><p id="agency-whatsapp-help" className="text-xs text-ink-muted">De 10 a 15 dígitos, sin espacios ni +. En Argentina, verificá el prefijo internacional y el 9 para celulares. Vacío deshabilita el acceso.</p>{can('config.write') && <Button type="submit" disabled={!ready || busy}>{busy ? 'Guardando…' : 'Guardar contacto'}</Button>}</form>{notice && <StatusMessage {...notice} />}</section>;
}
