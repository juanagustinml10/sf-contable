import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ChequesPage() {
  return (
    <ModulePlaceholder
      title="Cheques"
      description="Administración de cheques recibidos y emitidos, con seguimiento de vencimientos y estados."
      plannedFeatures={[
        "Registro de cheques recibidos y emitidos.",
        "Estados: pendiente, depositado, acreditado, rechazado, entregado.",
        "Vencimientos y alertas.",
        "Vinculación con cobranzas, pagos y cuentas.",
        "Adjuntos/comprobantes (etapa posterior).",
        "Historial y trazabilidad por cheque.",
      ]}
    />
  );
}
