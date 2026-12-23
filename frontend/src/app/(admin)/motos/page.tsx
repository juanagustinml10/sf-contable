import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function MotosPage() {
  return (
    <ModulePlaceholder
      title="Motos"
      description="Catálogo interno de unidades para controlar stock, costos y disponibilidad. No se publicará como catálogo web."
      plannedFeatures={[
        "Registro de motos con marca, modelo, año, color y datos de identificación.",
        "Ingreso con precio de compra opcional y precio de venta obligatorio.",
        "Estados: disponible, reservada, vendida e inactiva.",
        "Distinción entre capital invertido en motos y ganancia.",
        "Historial de movimientos y vinculación con ventas.",
        "Búsqueda por unidad, estado y características.",
      ]}
    />
  );
}
