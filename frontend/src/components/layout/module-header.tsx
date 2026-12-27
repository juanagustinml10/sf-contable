import { SectionTabs } from './section-tabs';

/** Shared hierarchy: module identity/actions first, contextual navigation below. */
export function ModuleHeader({ title, actions, description, children, activeQuery }: { title: React.ReactNode; actions?: React.ReactNode; description?: React.ReactNode; children?: React.ReactNode; activeQuery?: Readonly<Record<string, string>> }) {
  return <header className="module-header">
    <div className="module-header__heading">
      <div className="min-w-0"><h1 className="break-words text-2xl font-semibold tracking-tight text-ink">{title}</h1>{description && <p className="mt-1.5 max-w-3xl text-sm leading-6 text-ink-muted">{description}</p>}{children}</div>
      {actions && <div className="module-header__actions">{actions}</div>}
    </div>
    <SectionTabs activeQuery={activeQuery} />
  </header>;
}
