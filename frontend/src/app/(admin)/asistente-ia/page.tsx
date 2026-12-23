import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function AsistenteIAPage() {
  return (
    <ModulePlaceholder
      title="Asistente IA"
      description="Asistente interno para consultar información del negocio en lenguaje natural y agilizar tareas administrativas."
      plannedFeatures={[
        "Consultas sobre ventas, cobranzas y estado de caja.",
        "Resúmenes automáticos de situación financiera.",
        "Detección de alertas relevantes (mora, vencimientos, caja baja).",
        "Accesos guiados a acciones frecuentes.",
        "Respuestas con contexto de datos reales del sistema.",
        "Permisos y auditoría de uso (etapa posterior).",
      ]}
      notes="No se implementará lógica de IA en esta etapa. Se deja la ruta y el espacio de interfaz previstos."
    />
  );
}
