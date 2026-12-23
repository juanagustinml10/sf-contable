import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function VentasPage() {
  return (
    <ModulePlaceholder
      title="Ventas"
      description="Registro de operaciones de venta conectadas con clientes, motos, cobranzas y movimientos financieros."
      plannedFeatures={[
        "Registro de ventas al contado y financiadas.",
        "Selección de cliente y moto desde el sistema.",
        "Modificación del precio final sin alterar el precio original del catálogo.",
        "Registro de anticipo y condiciones de financiación.",
        "Generación de cuotas y vencimientos para ventas financiadas.",
        "Distinción entre venta realizada e ingresos efectivamente cobrados.",
      ]}
      notes="La modalidad definitiva de financiación se configurará más adelante. La estructura quedará preparada para parametrizarla."
    />
  );
}
