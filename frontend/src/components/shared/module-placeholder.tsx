import { Construction, CheckCircle2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type ModulePlaceholderProps = {
  title: string;
  description: string;
  plannedFeatures: string[];
  notes?: string;
};

export function ModulePlaceholder({
  title,
  description,
  plannedFeatures,
  notes,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          <Badge variant="outline">Planificado · Etapa 2+</Badge>
        </div>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink-muted">{description}</p>
      </div>

      <Card>
        <CardContent className="p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-ink">
              <Construction className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-ink">Alcance previsto</h2>
              <p className="mt-1 text-sm text-ink-muted">
                Esta sección ya está contemplada en la navegación y la arquitectura del sistema. Su funcionalidad se implementará en las próximas etapas.
              </p>
            </div>
          </div>

          <ul className="mt-5 grid gap-3 sm:grid-cols-2">
            {plannedFeatures.map((feature) => (
              <li key={feature} className="flex items-start gap-3 rounded-lg border border-surface-border bg-surface-alt px-4 py-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
                <span className="text-sm text-ink">{feature}</span>
              </li>
            ))}
          </ul>

          {notes && (
            <div className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              {notes}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
