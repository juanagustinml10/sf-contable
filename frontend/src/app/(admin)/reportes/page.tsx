import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ReportesPage() {
  return (
    <ModulePlaceholder
      title="Reportes"
      description="Reportes operativos y financieros para analizar ventas, cobranzas, deudas, caja y rendimiento del negocio."
      plannedFeatures={[
        "Reportes de ventas, cobranzas y morosidad.",
        "Reportes de ingresos, egresos y rentabilidad.",
        "Reportes de stock y capital invertido en motos.",
        "Filtros por período, cliente, cuenta y estado.",
        "Exportación a PDF y Excel.",
        "Indicadores listos para toma de decisiones.",
      ]}
    />
  );
}
