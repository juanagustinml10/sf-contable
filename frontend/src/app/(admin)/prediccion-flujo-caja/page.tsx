import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function PrediccionFlujoCajaPage() {
  return (
    <ModulePlaceholder
      title="Predicción de flujo de caja"
      description="Proyección de ingresos y egresos futuros para anticipar necesidades de efectivo y tomar decisiones con mayor información."
      plannedFeatures={[
        "Proyección basada en cuotas por cobrar y vencimientos.",
        "Inclusión de deudas, gastos previstos y compromisos.",
        "Uso de historial financiero para estimaciones.",
        "Escenarios por período (semanal/mensual).",
        "Indicadores de riesgo de liquidez.",
        "Visualizaciones y comparativo proyectado vs. real.",
      ]}
      notes="Estará disponible próximamente."
    />
  );
}
