# Etapa 7 — Integración comercial y financiera

## Verificación previa

Antes de integrar se ejecutó el backend compilado y el harness PostgreSQL independiente: **72/72 pruebas de Etapas 2–6 y 6/6 flujos Chromium aprobados**. No se encontraron fallas bloqueantes en esa verificación. Se conservaron cambios ajenos preexistentes de la pantalla de acceso, pruebas y archivos locales.

## Operaciones integradas

- **Venta:** registra unidad vendida, cliente, plan acordado y pagos dentro de `FinanceService.execute()`. Solo el pago confirmado produce ingreso; no el precio financiado. Contado puede tener un pago parcial o quedar pendiente; el saldo se muestra explícitamente.
- **Cobranza:** cuenta obligatoria compatible con moneda/medio (CASH, BANK_TRANSFER, CHECK). Requiere clave persistente. Cuotas parciales/completas, imputación específica, anticipos y cancelación por pago del saldo. No agrega intereses ni recargos.
- **Anticipo:** propósito `DOWN_PAYMENT` persistido, separado de las cuotas. Un cheque por anticipo acreditado no paga nuevamente la primera cuota. Un anticipo acordado aún impago se cubre antes de las cuotas en una cobranza automática sin cuota seleccionada.
- **Compra:** `INITIAL_STOCK` no genera egresos/deudas. `PAID`, `PARTIAL`, `CREDIT` requieren proveedor activo y costo positivo conocido. Se crea una compra y una obligación por el costo completo, con su importe abonado y vencimiento; solo se registra egreso por lo efectivamente pagado. Esta obligación completa permite restituir deuda al revertir el pago inicial. No se crea un segundo gasto al pagar el saldo.
- **Costo desconocido:** ingreso como stock inicial, costo nulo y sin movimientos ficticios. Registrar una compra financiada sin costo se rechaza con explicación.
- **Proveedor:** historial de compras, unidades, total comprado/abonado por moneda, deuda, próximos vencimientos y pagos realmente confirmados. Las reversiones restan del total abonado y restablecen la obligación.
- **Cheques recibidos de cliente:** cartera separada del disponible; acreditación atómica cartera → banco + confirmación del pago + imputación de cuotas. El rechazo pendiente retira cartera y anula la expectativa de pago; después de acreditar, revierte banco/cartera y restaura deuda/cuotas. Conserva imputaciones históricas y auditoría.
- **Cheques emitidos a proveedor:** vinculación a obligación; emisión/entrega comprometen saldo de deuda, sin débito anticipado. La acreditación debita banco y reduce deuda una sola vez. Pagos directos no pueden consumir el saldo ya comprometido por cheques pendientes. Rechazo de débito restituye banco y deuda auditadamente.
- **Rentabilidad:** adquisición + costos directos documentados; muestra referencia, precio acordado y ganancia comercial, separada del cobro real. Reparaciones, traslados, mantenimiento y otros costos pueden vincular un egreso existente o registrar uno nuevo, nunca ambos. Los costos documentados sin pago también pueden registrarse expresamente. Un egreso revertido deja de integrar el costo. Costo desconocido o monedas diferentes: ganancia nula/no calculable, no cero ficticio.

## Reversiones

- Cobros se revierten **desde Ventas**, no desde asientos aislados: contrapartidas, deuda, cuotas, estado y auditoría quedan juntos. Se exige motivo; falta de fondos revierte toda la solicitud.
- Pagos de obligaciones se revierten desde su movimiento/historial. Restituyen saldo pendiente sin modificar el original.
- Venta solo puede anularse una vez revertidos todos sus pagos activos. No se elimina historial; libera la unidad si sigue vendida. Se corrigió la restricción anterior que impedía revender una unidad de una venta anulada: ahora solo una venta **activa** por moto.
- Cheques de cliente integrados no pueden endosarse/entregarse como si fueran pagos cobrados. Ese circuito no está implementado; se rechaza para no anticipar el cobro ni ocultar deuda. Cheques manuales conservan la entrega de Etapa 6.

## Conciliación administrativa

Pantalla `/conciliacion`. `GET /api/finance/reconciliation` identifica pagos confirmados sin libro, cheques pendientes sin cartera y compras heredadas sin modalidad. También devuelve las resoluciones inalterables.

Tratamientos, siempre con cuenta, evidencia, usuario e idempotencia:

1. `LINKED`: vincular movimiento confirmado existente, no revertido, con mismo importe/cuenta/moneda/sentido y sin otro origen. No modifica el movimiento ni vuelve a mover dinero.
2. `OPENING`: reconocer inclusión en apertura de una cuenta, sin ingreso/egreso. Valida fecha del origen y, para cheques, capacidad de la cartera inicial no asignada. Una reversión posterior de cobro incluido en apertura se registra en el período actual.
3. `POSTED`: registrar faltante con fecha contable explícita, respetando apertura/cierres, saldo y moneda. Solo se admite importe efectivamente documentado; una compra heredada sin `initialPaidAmount` conocido no permite fabricar un pago.

La migración no asigna cuentas, no resuelve pendientes y no genera backfill. La conciliación no afirma que un histórico sin comprobantes esté validado: requiere revisión administrativa real. Una resolución no se edita ni elimina. Ante una clasificación errónea se necesita un procedimiento correctivo supervisado; no se ofrece sobrescritura silenciosa.

## Integridad

`FinanceService.execute()` conserva el bloqueo asesor transaccional de la agencia, idempotencia en `FinancialOperation`, huella canónica, resultado y auditoría en la misma transacción. `post()` sigue siendo la única primitiva para dinero; bloquea cuentas y valida Decimal, moneda, período abierto y fondos. No hay un saldo corriente editable ni un proveedor financiero paralelo.

Referencias: `paymentId`, `saleId`, `motorcycleId`, `payableId`, `checkId`, `reversalOfId`, `Purchase` y `OperationReconciliation`. Índice único parcial impide un segundo ingreso de cobro por pago; claves únicas de movimientos y reversiones siguen vigentes. Las imputaciones de pagos anulados se conservan como historia, pero la deuda y los totales solo consideran pagos confirmados.

Las fechas de correcciones son actuales; no se modifica un período cerrado. La cuenta/moneda/proveedor de una adquisición integrada no se puede modificar como un precio de catálogo. No hay conversiones ARS/USD, descubierto bancario ni parámetros de financiación implícitos.

## Contratos de API

Todos los endpoints administrativos requieren sesión y los POST/PATCH también CSRF.

| Método / ruta | Campos / comportamiento | Permisos |
| --- | --- | --- |
| POST `/api/sales` | Contrato anterior + `accountId` en cada pago; `idempotencyKey` requerido | `sales.write` + `finance.movements.write` |
| POST `/api/sales/:id/payments` | `accountId`, medio, moneda, importe, fecha, cuota opcional e idempotencia | `sales.write` + `finance.movements.write` |
| POST `/api/sales/payments/:id/confirm-collection` | `accountId` bancario requerido; fecha e idempotencia opcionales | `sales.write`, `finance.checks.write`, `finance.movements.write` |
| POST `/api/sales/payments/:id/void` | Motivo requerido por servicio, contrapartida + dominio | `sales.write` + `finance.movements.write` |
| POST `/api/motorcycles` | `funding`, `paidAmount`, `accountId`, `paymentMethod`, `dueDate`, `idempotencyKey` | `motorcycles.write`; compras: también `finance.payables.write` y `finance.movements.write` |
| GET `/api/suppliers/:id` | Compras/pagos/deuda/vencimientos reales | `suppliers.read` |
| POST `/api/finance/checks` | Contrato anterior + `payableId` opcional para cheque emitido | `finance.checks.write`; obligación: también `finance.payables.write` |
| POST `/api/finance/checks/:id/status` | Circuito unificado; banco al acreditar | `finance.checks.write`; cobro cliente: también `sales.write`; obligación: también `finance.payables.write` |
| GET `/api/finance/reconciliation` | Pendientes y resoluciones | `finance.movements.read` |
| POST `/api/finance/reconciliation` | `sourceType` PAYMENT/CHECK/PURCHASE, `sourceId`, `resolution`, `accountId`, `movementId` según modo, `occurredAt` si POSTED, `reason`, `idempotencyKey` | `config.write` + `finance.movements.write` |
| POST `/api/finance/motorcycle-costs` | `motorcycleId`, concepto, importe Decimal string, moneda, fecha, `movementId` **o** cuenta/medio, idempotencia | `motorcycles.write` + `finance.movements.write` |

`GET motorcycles/:id` y `GET sales/:id` incluyen costos y rentabilidad. El portal mantiene su contrato privado y consulta pagos/cuotas reales; no expone cuentas internas.

## Migración y despliegue

`20261223000700_etapa7_integracion`: propósito/objetivo de pagos, vínculo compra–obligación y cheque–obligación, `MotorcycleCost` y `OperationReconciliation` con FKs e historial inalterable; unicidad de ingreso por pago y unicidad parcial de venta activa por unidad. No reescribe dinero histórico.

Respaldar la base operativa y comparar inventario/saldos antes/después. Aplicar con `npx prisma migrate deploy`, regenerar cliente y compilar. No usar `db push` ni reset en operación. Hay índices parciales y triggers de SQL versionados que deben conservarse en futuras migraciones.

## Verificación reproducible

Desde backend: `npm run test:browser` compila, recrea solo `sf_motos_intelligence_test` y ejecuta todas las suites de Etapas 2–7, más Chromium para Etapas 6/7. El navegador usa API de prueba 3002, frontend 3003 y `.next-e2e`, no servicios operativos. Desde frontend: `npm run build`.

La suite Etapa 7 comprueba ventas, financiación con/sin anticipo, cuotas, sobrepagos concurrentes, idempotencia, compras y rollback, proveedor, custodia/acreditación/rechazo, reversiones, reventa, costos, conciliación explícita, libro/saldos, permisos/CSRF/auditoría y portal. Navegador cubre venta, compra parcial, cobranza y costo desde formularios reales, y 360/390/1440 px.

## Límites explícitos

- La clasificación de históricos necesita evidencia y confirmación administrativa; el sistema no infiere cuentas ni costos ausentes.
- Una adquisición genera una obligación con un vencimiento. El desglose de una compra en múltiples vencimientos no tiene editor específico en este alcance.
- No hay endoso de cheques de clientes para cancelar obligaciones; se bloquea ese cambio para preservar deuda/cobro.
- Una venta con pagos activos exige revertirlos antes de anularla; no se automatizan devoluciones no autorizadas.
- La conciliación es inalterable; no hay editor de reclasificaciones posteriores.
- Etapa 8 no iniciada. Sin IA, WhatsApp, cambio de monedas ni intereses automáticos.

## Entrega local verificada — 24/12/2026

- **96 pruebas de integración PostgreSQL aprobadas**: 72 regresiones y 24 de Etapa 7. Base independiente `sf_motos_intelligence_test`.
- **10 flujos Chromium aprobados**: 6 de Etapa 6 y 4 de Etapa 7. Verificación de 360/390/1440 px, sin errores JS ni HTTP inesperados. Los probes 401 de sesión anónima se distinguen explícitamente de fallas reales.
- Compilaciones NestJS y Next.js de producción aprobadas; esquema Prisma válido.
- Migración aplicada a la base local, sin generar cuentas ni movimientos ni ejecutar conciliaciones administrativas por cuenta del usuario.
- Control exacto antes/después: **6 ventas, 6 pagos, 5 cuotas, 13 motos, 1 cheque y 5 clientes conservados**. Cero compras, obligaciones, cuentas y movimientos financieros previos.
- **5 cobros históricos confirmados sin libro** pendientes de revisión administrativa. No se les asignó cuenta ni se duplicó dinero.
- Los saldos registrados ARS/USD permanecen en cero porque aún no hay cuentas configuradas; esto **no certifica** que el efectivo real de la agencia sea cero. Requiere apertura física/bancaria conciliada.
- Respaldo PostgreSQL privado: `C:\Users\Agustin\AppData\Local\Temp\opencode\sf-motos-pre-etapa7-20261224-verified.dump`; catálogo validado con `pg_restore --list`. Snapshot de control sin datos personales: mismo directorio, `sf-motos-pre-etapa7-20261224-verified-state.json`.
- Scripts: `node scripts/financial-state.mjs snapshot archivo.json`, `verify archivo.json` y `backup archivo.dump`. Snapshot/verificación son de solo lectura; no guardan credenciales ni filas de clientes.
- Servicios locales: frontend `http://localhost:3000`, API `http://localhost:3001/api`. Ambos respondieron HTTP 200; salud identifica `etapa-7`.
