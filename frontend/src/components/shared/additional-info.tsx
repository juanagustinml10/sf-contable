"use client";

import { useRef } from 'react';

/** Collapsed fields stay mounted: values are preserved, and invalid fields reveal themselves. */
export function AdditionalInfo({ children, open = false, title = 'Información adicional' }: { children: React.ReactNode; open?: boolean; title?: string }) {
  const details = useRef<HTMLDetailsElement>(null);
  return <details className="additional-info" ref={details} open={open || undefined} onInvalidCapture={() => { if (details.current) details.current.open = true; }}><summary>{title}</summary><div className="additional-content space-y-4">{children}</div></details>;
}
