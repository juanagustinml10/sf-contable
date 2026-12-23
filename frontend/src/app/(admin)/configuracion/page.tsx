import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function ConfiguracionPage() {
  return (
    <ModulePlaceholder
      title="Configuración"
      description="Parámetros generales del sistema para adaptar la operación de la agencia sin modificar código."
      plannedFeatures={[
        "Datos de la agencia y parámetros generales.",
        "Configuración de recargos por mora (pendiente de definición).",
        "Modalidad de financiación (pendiente de definición).",
        "Manejo de cotización USD/ARS (pendiente de definición).",
        "Plantillas y preferencias de notificaciones.",
        "Configuraciones de seguridad y respaldos.",
      ]}
      notes="Los aspectos pendientes (recargos, financiación y cotización USD) no se definirán en esta etapa; se dejarán parametrizables."
    />
  );
}
