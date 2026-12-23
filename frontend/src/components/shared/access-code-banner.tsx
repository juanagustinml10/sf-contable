"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type AccessCodeBannerProps = {
  clientName: string;
  code: string;
  onDismiss: () => void;
};

export function AccessCodeBanner({ clientName, code, onDismiss }: AccessCodeBannerProps) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl border border-green-200 bg-green-50 p-4 sm:p-5" role="status">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm font-semibold text-green-900">
            <KeyRound className="h-4 w-4 shrink-0" />
            Código privado de {clientName}
          </p>
          <p className="mt-1 text-xs leading-5 text-green-800">
            Copialo y entregalo al cliente ahora. Este código se muestra una sola vez y no queda guardado en texto plano.
          </p>
          <p className="mt-3 select-all break-all font-mono text-xl font-semibold tracking-[0.14em] text-green-950 sm:text-2xl">
            {code}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={copy} className="min-h-10 flex-1 sm:flex-none">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Copiado" : "Copiar código"}
          </Button>
          <Button variant="ghost" size="sm" onClick={onDismiss} aria-label="Ocultar código" className="min-h-10">
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
