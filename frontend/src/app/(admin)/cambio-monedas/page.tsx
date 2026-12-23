import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function CambioMonedasPage() {
  return (
    <ModulePlaceholder
      title="Cambio de monedas"
      description="Registro de operaciones de cambio entre ARS y USD con impacto en las cuentas correspondientes."
      plannedFeatures={[
        "Registro de compras/ventas de moneda.",
        "Cuentas de origen y destino (ARS/USD).",
        "Cotización registrada por operación.",
        "Comisiones o diferencias asociadas.",
        "Impacto automático en caja y bancos (etapa funcional).",
        "Historial de operaciones de cambio.",
      ]}
      notes="El manejo de cotizaciones de dólares no está definido. La arquitectura permitirá carga manual o integración futura."
    />
  );
}
