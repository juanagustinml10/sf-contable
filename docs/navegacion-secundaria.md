# Navegación secundaria administrativa

## Componentes

- `frontend/src/components/layout/module-header.tsx`: cabecera reutilizable con
  título, acciones compactas y navegación contextual debajo. La descripción es
  opcional y se reserva para aclaraciones operativas, no frases de presentación.
- `frontend/src/components/layout/section-tabs.tsx`: enlaces con aspecto de
  botones segmentados, iconos Lucide y selección roja SF MOTOS. En fichas que
  conservan una cabecera especializada se reutiliza directamente `SectionTabs`.
- Los estilos `module-header*` y `module-tabs*` viven en `globals.css`.

```tsx
<ModuleHeader
  title="Motos"
  actions={<Button onClick={openForm}>Ingresar moto</Button>}
/>
```

## Conservación de comportamiento

La fuente de accesos sigue siendo `navigation.ts`: no se duplicaron ni cambiaron
rutas, etiquetas ni permisos. Cada enlace se filtra con el mismo `can` y conserva
su `href`. No se modificaron formularios, cálculos, integraciones ni base operativa.
Las acciones mantienen sus handlers y sus condiciones de autorización originales.

Se usa `nav` y `aria-current="page"` porque los accesos navegan entre URLs, no
entre paneles locales. Se conservan navegación de teclado, apertura de enlaces
y foco visible; no se simula un `tablist` sin sus correspondientes paneles.

## Móvil

La franja tiene scroll horizontal propio, sin ampliar el ancho de la página ni
partir los textos de las pestañas. Las pestañas tienen una altura táctil mínima
de 44 px. La pestaña activa se revela desplazando solamente la franja, sin mover
la página verticalmente. Se respeta la preferencia de movimiento reducido.

## Cobertura

Aplicado a Motos y proveedores (incluidas fichas), Ventas, Cuotas y cobranzas,
Historial de pagos, Caja y bancos, Ingresos y gastos, Deudas de la agencia,
Cheques, Arqueos, Cambio de monedas, Conciliación, Reportes, Configuración,
Usuarios y módulos planificados. Las secciones con un único acceso autorizado
siguen sin mostrar navegación secundaria redundante.

Las pruebas de `backend/test/redesign.browser.mjs` comprueban posición bajo el
título, iconos, color activo, selección por URL, foco/Enter, scroll independiente,
permisos y ausencia de desbordes en 320, 390, 768 y 1440 px.
