import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function CajaBancosPage() {
  return (
    <ModulePlaceholder
      title="Caja y bancos"
      description="Visión consolidada de la disponibilidad de dinero en efectivo y cuentas bancarias, en pesos y dólares."
      plannedFeatures={[
        "Múltiples cuentas: caja y bancos en ARS y USD.",
        "Saldo operativo basado en movimientos confirmados.",
        "Transferencias internas entre cuentas.",
        "Arqueos de caja con diferencia esperada/contada.",
        "Historial de movimientos por cuenta.",
        "Separación entre capital disponible, por cobrar e invertido en motos.",
      ]}
    />
  );
}
