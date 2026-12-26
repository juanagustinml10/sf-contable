# Recuperación del rediseño administrativo

## Alcance

Se mantiene la estética administrativa y la navegación en siete secciones, con
pestañas contextuales y navegación inferior móvil. No se restaura HEAD ni se
reconstruye el sistema. No se cambian migraciones, permisos de escritura ni los
flujos de cambio de monedas de la Etapa 8.

## Comparación

| Área | Rediseño excesivamente simplificado | Corrección |
| --- | --- | --- |
| Inicio | Sin gráficos ni selector de período | Gráfico de seis meses, seis períodos y selector ARS/USD |
| Indicadores | Ingresos sin comparación, deuda sin clientes, vencidas solo cantidad | Comparación cuando la base anterior es positiva, importe y clientes con deuda, importe y cantidad de cuotas vencidas |
| Dinero | Un total agregado | Total por moneda, efectivo/bancos ARS y USD y cuentas individuales |
| Seguimiento | Cobranzas y pagos mezclados | Bloques independientes para cuotas por cobrar y pagos de la agencia |
| Actividad e inventario | Fuera del inicio | Últimos cinco movimientos, motos por estado y capital conocido por moneda |
| Caja y bancos | Período, vencimientos y movimientos plegados | Bloques visibles y accesos a ingreso, gasto y transferencia |
| Arqueos | Sin descriptor de diferencia; ingresos/egresos plegados | Faltante/sobrante/sin diferencias y seis valores visibles; un arqueo abierto indica conteo pendiente |
| Formularios | Fechas y ciertos datos de cobro plegados | Fechas visibles y datos de transferencia/cheque automáticos según el medio |
| Fichas | Identificadores e historiales ocultos | Códigos internos en fichas e historiales accesibles, sin confundirlos con el código privado del portal |
| Reportes | Barras resumidas | Indicadores por moneda y gráficos reutilizados con datos reales |
| Navegación | Cierre de sesión solo en menú | Notificaciones autorizadas y cierre de sesión en cabecera, sin duplicar el menú |

## Origen y significado de los datos

- `GET /finance/cash-flow?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD` requiere
  `finance.movements.read`. Devuelve solo agregados comerciales por moneda:
  período actual, período anterior y seis meses hasta el cierre seleccionado.
  No requiere ni devuelve cuentas, deudas ni cheques de otros permisos.
- Un mes calendario completo se compara con el mes calendario anterior completo.
  Los demás rangos se comparan con el rango inmediatamente anterior de igual
  duración. Si el ingreso anterior no es positivo no se calcula un porcentaje.
- Los importes comerciales usan `Prisma.Decimal`. Las reversiones descuentan del
  rubro original en su fecha de registro, incluso si corresponden a otro mes;
  no se convierten automáticamente en ingresos o egresos de otro rubro.
- Se excluyen aperturas, transferencias internas, custodia de cheques y capital
  intercambiado. También se excluyen acreditaciones/débitos de cheques vinculados
  a cambios, aunque el movimiento solo tenga `checkId` y no `exchangeId`.
- El resumen existente y el gráfico comparten el mismo filtro comercial.
  Las comisiones de cambio siguen informadas por separado en el resumen; no se
  mezclan con las ventas ni se trata el capital de cambio como ganancia.
- Cada mes puede tener ceros reales. Una consulta fallida o no autorizada no se
  transforma en cero. Una cuenta no configurada se distingue de una con saldo
  cero. Los saldos disponibles excluyen cheques en cartera.
- Ingresos y egresos responden al período. Cartera, cuotas vencidas, obligaciones,
  saldos e inventario son la situación **actual**, expresamente identificada en
  pantalla. Las ventas consideradas son confirmadas; los clientes con deuda se
  cuentan una vez por moneda. Las cuotas anuladas no integran la mora.
- El capital de motos conserva la definición existente: costo conocido de las
  unidades disponibles, separado por moneda. Los costos desconocidos no se
  reemplazan por cero. Vendidas es el total acumulado, no ventas del período.
- Los gráficos ofrecen una tabla desplegable de importes mensuales para consultar
  valores exactos; el gráfico permanece visible sin abrir ese detalle.
- No se importa ni se usa ningún `DEMO_*`.

## Seguridad y conservación

Las consultas se habilitan individualmente por permiso. `GET /finance/summary`
conserva sus cuatro permisos originales; no se relajó para dibujar el dashboard.
Se agregaron verificaciones de roles con solo cuentas y con solo movimientos.
Los formularios mantienen idempotencia, validaciones backend, generación editable
de cuotas e integraciones comerciales/financieras existentes.

Las pruebas se ejecutan exclusivamente contra `sf_motos_intelligence_test`. Los
fixtures históricos no se eliminan del libro inalterable: el harness recrea su
base aislada. Se corrigieron fixtures temporales de Etapa 6 para no registrar una
operación en una caja cerrada ni depender de sincronía de milisegundos entre
procesos; no se debilitó la prohibición de movimientos futuros o retroactivos.

## Pendiente, sin datos inventados

- Ganancia neta: **No disponible** hasta definir e implementar su cálculo completo.
- Predicción de flujo de caja, asistente IA y notificaciones automáticas:
  accesos conservados, sin implementar etapas futuras.
- Exportación PDF/Excel: botones visibles marcados **Próximamente**, deshabilitados.
- Se preserva el desarrollo existente de la Etapa 8, incluida su interfaz actual,
  controladores, servicios, permisos y migraciones; no se considera eliminado.

## Verificación

Se contrastaron las suites de integración y navegador con la base
aislada, incluidos los casos de serie mensual, reversiones entre períodos,
capital cambiario mediante cheques, filtros, permisos y formularios. La prueba
de interfaz recorre las pantallas en 320, 390, 768 y 1440 px y guarda capturas
temporales; comprueba desbordes, errores JavaScript y respuestas de la API.

Comandos: `npm run test:browser` en backend, `node --test test/acceso.browser.mjs`
y `npm run build` en frontend. Resultados definitivos al pie.

Las pruebas puras de límites de calendario (incluido febrero bisiesto), distinción
entre cero/sin cuentas/sin datos y sumas por moneda se pueden ejecutar también con
`node --test test/dashboard.presentation.mjs` desde backend.

### Resultado verificado — 26/12/2026

- Integración y navegador: **141/141** (12 suites, incluidas las Etapas 2 a 8).
- Presentación: **3/3**; acceso administrativo/portal: **8/8**. Total: **152/152**.
- `npm run build` de frontend: exitoso, 26 rutas. Backend compilado por el harness.
- `npx tsc --noEmit`: sin errores en frontend y backend.
- Navegador real: pantallas y fichas en 320, 390, 768 y 1440 px, sin desbordes;
  indicadores contrastados con API, gráfico visible, filtros y permisos mínimos.
- Capturas de la pasada final:
  `C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-redesign-mQ4h1u`.
- Servicios operativos: frontend `/acceso`, backend `/api/health` y proxy
  frontend `/api/health`, todos HTTP 200 en puertos 3000/3001.
- Sin commits y sin despliegues. No se avanzó con etapas futuras.
