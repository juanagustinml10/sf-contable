import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function IngresosEgresosPage() {
  return (
    <ModulePlaceholder
      title="Ingresos y egresos"
      description="Control de movimientos financieros reales para conocer la situación económica de la agencia con trazabilidad."
      plannedFeatures={[
        "Registro de ingresos y egresos con categoría y cuenta.",
        "Asociación a ventas, cobranzas, proveedores o gastos operativos.",
        "Filtros por fecha, tipo, categoría y cuenta.",
        "Distinción entre ingresos cobrados y ventas realizadas.",
        "Movimientos auditables y protegidos contra duplicaciones.",
        "Exportación a PDF y Excel (etapa posterior).",
      ]}
    />
  );
}
