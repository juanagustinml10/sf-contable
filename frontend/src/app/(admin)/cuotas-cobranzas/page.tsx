import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function CuotasCobranzasPage() {
  return (
    <ModulePlaceholder
      title="Cuotas y cobranzas"
      description="Seguimiento de cuotas, vencimientos, pagos parciales y cobranzas pendientes para mantener el control de la cartera."
      plannedFeatures={[
        "Listado de cuotas por vencer, vencidas y pagadas.",
        "Registro de cobros totales y parciales.",
        "Aplicación de pagos a cuotas específicas.",
        "Cálculo de recargos por mora (configurable).",
        "Historial de cobranzas por cliente y por venta.",
        "Alertas de vencimientos y mora para seguimiento.",
      ]}
      notes="El método de cálculo de recargos por cuotas vencidas no está definido. Se dejará configurable en una etapa posterior."
    />
  );
}
