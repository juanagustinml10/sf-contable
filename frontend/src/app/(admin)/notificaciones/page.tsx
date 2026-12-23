import { ModulePlaceholder } from "@/components/shared/module-placeholder";

export default function NotificacionesPage() {
  return (
    <ModulePlaceholder
      title="Notificaciones"
      description="Centro de notificaciones y recordatorios para clientes y equipo interno, con foco en cobranzas y vencimientos."
      plannedFeatures={[
        "Recordatorios de cuotas próximas a vencer.",
        "Avisos de cuotas vencidas.",
        "Notificaciones de vencimientos de la agencia.",
        "Integración con WhatsApp (etapa posterior).",
        "Plantillas de mensajes configurables.",
        "Historial de envíos y estado de entrega.",
      ]}
      notes="La integración con WhatsApp se planificará más adelante. No se enviarán mensajes reales en esta etapa."
    />
  );
}
