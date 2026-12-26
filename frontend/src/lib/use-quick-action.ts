"use client";

import { useEffect, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export function useQuickAction(action: string, handler: () => void, enabled = true) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const callback = useRef(handler); callback.current = handler;
  const requested = params.get('accion');
  const query = params.toString();
  useEffect(() => {
    if (!enabled || requested !== action) return;
    callback.current();
    const next = new URLSearchParams(query); next.delete('accion');
    router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
  }, [action, enabled, requested, pathname, query, router]);
}
