import { AdditionalInfo } from './additional-info';

export function ModulePlaceholder({ title, description, plannedFeatures, notes }: { title: string; description: string; plannedFeatures: string[]; notes?: string }) {
  return <div className="space-y-6"><div><h1 className="text-2xl font-semibold">{title}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-ink-muted">{description}</p></div><div className="max-w-2xl rounded-2xl bg-surface-alt p-6"><h2 className="text-base font-semibold">Aún no disponible</h2><p className="mt-2 text-sm leading-6 text-ink-muted">Podés seguir trabajando con las herramientas actuales de la agencia. Esta opción no realiza ninguna operación.</p><AdditionalInfo><ul className="space-y-2 text-sm text-ink-muted">{plannedFeatures.map(feature => <li key={feature}>{feature}</li>)}</ul>{notes && <p className="mt-4 text-sm leading-6 text-ink-muted">{notes}</p>}</AdditionalInfo></div></div>;
}
