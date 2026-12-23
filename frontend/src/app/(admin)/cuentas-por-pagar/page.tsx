import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function CuentasPorPagarPage() {
  return (
    <ModulePlaceholder
      title="Cuentas por pagar"
      description="Gestión de deudas y obligaciones de la agencia para anticipar vencimientos y organizar pagos."
      plannedFeatures={[
        "Registro de obligaciones con proveedor, monto y vencimiento.",
        "Estados: pendiente, parcial, pagada, vencida.",
        "Pagos parciales y totales.",
        "Impacto en caja/bancos y flujo de caja.",
        "Alertas de próximos vencimientos.",
        "Historial de pagos por obligación.",
      ]}
    />
  );
}
